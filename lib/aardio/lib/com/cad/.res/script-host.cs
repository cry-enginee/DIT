// Small, synchronous AutoCAD C# script host. Not a sandbox or a REPL.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.Loader;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.EditorInput;
using Autodesk.AutoCAD.Runtime;

using AcApplication = Autodesk.AutoCAD.ApplicationServices.Core.Application;
using Exception = System.Exception;

namespace aardio.CadScript
{
    public sealed class Host : IExtensionApplication
    {
        private const string HostId = "HOST_TOKEN";
        private static readonly List<WeakReference> contexts = new();
        private static readonly Assembly[] cadAssemblies = new[] {
            typeof(Document).Assembly, typeof(Database).Assembly, typeof(Editor).Assembly
        }.Distinct().ToArray();
        private static readonly Type[] signature = {
            typeof(Document), typeof(Database), typeof(Editor), typeof(Transaction), typeof(JsonElement)
        };
        private static string[] references;
        private static int busy, observed;
        private static CompilerContext compilerContext;
        private static MethodInfo compileMethod;
        private static string compilerVersion;

        public void Initialize() { }
        public void Terminate() { }

        // AutoCAD ships its own Roslyn. Keep our compiler out of Default.
        private sealed class CompilerContext : AssemblyLoadContext
        {
            private readonly string directory;
            public CompilerContext(string dir) : base("aardio-compiler-" + HostId, isCollectible: false) { directory = dir; }
            protected override Assembly Load(AssemblyName name)
            {
                if (name.Name != "Microsoft.CodeAnalysis" && name.Name != "Microsoft.CodeAnalysis.CSharp") return null;
                return LoadFromAssemblyPath(Path.Combine(directory, name.Name + ".dll"));
            }
        }
        private static void EnsureCompiler()
        {
            if (compileMethod != null) return;
            string directory = Path.GetDirectoryName(typeof(Host).Assembly.Location);
            compilerContext = new CompilerContext(directory);
            var assembly = compilerContext.LoadFromAssemblyPath(Path.Combine(directory, "COMPILER_FILE_TOKEN"));
            var service = assembly.GetType("aardio.CadScript.CompilerService", throwOnError: true);
            var method = service.GetMethod("Compile", BindingFlags.Public | BindingFlags.Static);
            compilerVersion = (string)service.GetProperty("Version").GetValue(null);
            compileMethod = method;
        }

        [LispFunction("AA_CSHARP_HOST_HOST_TOKEN")]
        public static string Invoke(ResultBuffer input)
        {
            var reply = new Reply { hostId = HostId };
            if (Interlocked.CompareExchange(ref busy, 1, 0) != 0)
            { reply.error = "This script host is already executing; nested execution is not supported."; return JsonSerializer.Serialize(reply); }
            var total = Stopwatch.StartNew();
            try
            {
                var values = input?.AsArray();
                if (values == null || values.Length != 2 || values[0].Value is not string file || values[1].Value is not string hash)
                    throw new ArgumentException("Expected request file and SHA256.");
                var info = new FileInfo(file);
                if (!info.Exists || info.Length > 4 * 1024 * 1024) throw new ArgumentException("Missing request file or request exceeds 4 MiB.");
                byte[] bytes = File.ReadAllBytes(file);
                if (!string.Equals(Convert.ToHexString(SHA256.HashData(bytes)), hash, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("Request file changed after task creation; nothing executed.");
                using var json = JsonDocument.Parse(bytes);
                var request = json.RootElement;
                reply.requestId = request.GetProperty("id").GetString();
                string operation = request.GetProperty("operation").GetString();
                if (operation == "stats")
                {
                    bool collect = request.TryGetProperty("collect", out var flag) && flag.GetBoolean();
                    reply.data = Statistics(collect); reply.ok = true; reply.phase = "stats";
                }
                else if (operation == "run" || operation == "loadOnly")
                {
                    string source = request.GetProperty("source").GetString();
                    if (string.IsNullOrWhiteSpace(source)) throw new ArgumentException("C# source is empty.");
                    var args = request.TryGetProperty("args", out var value) ? value : JsonSerializer.SerializeToElement<object>(null);
                    CompileAndExecute(source, args, reply, operation == "loadOnly");
                }
                else throw new ArgumentException("Unknown script operation.");
            }
            catch (Exception ex) { SetError(reply, ex); }
            finally { Volatile.Write(ref busy, 0); }
            reply.totalMs = total.Elapsed.TotalMilliseconds;
            return JsonSerializer.Serialize(reply); // Only host-owned types / JsonElement reach this serializer.
        }

        private static string[] GetReferences()
        {
            if (references != null) return references;
            // AutoCAD's TPA also contains native DLL/EXE files. Never reference that entire list.
            string core = Path.GetDirectoryName(typeof(object).Assembly.Location);
            string desktop = Path.GetDirectoryName(typeof(System.Windows.Forms.Form).Assembly.Location);
            var paths = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")).Split(Path.PathSeparator)
                .Where(p => string.Equals(Path.GetDirectoryName(p), core, StringComparison.OrdinalIgnoreCase)
                         || string.Equals(Path.GetDirectoryName(p), desktop, StringComparison.OrdinalIgnoreCase))
                .Concat(cadAssemblies.Select(a => a.Location)).Distinct(StringComparer.OrdinalIgnoreCase);
            references = paths.ToArray();
            return references;
        }

        private sealed class ScriptContext : AssemblyLoadContext
        {
            public ScriptContext() : base(isCollectible: true) { }
            protected override Assembly Load(AssemblyName name)
            {
                foreach (var assembly in cadAssemblies)
                    if (AssemblyName.ReferenceMatchesDefinition(assembly.GetName(), name)) return assembly;
                return null; // Framework dependencies are shared with the default context.
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void CompileAndExecute(string source, JsonElement args, Reply reply, bool loadOnly)
        {
            reply.phase = "compiler";
            var timer = Stopwatch.StartNew();
            EnsureCompiler();
            reply.phase = "compile";
            var built = (object[])compileMethod.Invoke(null, new object[] { source, GetReferences() });
            reply.compileMs = timer.Elapsed.TotalMilliseconds;
            using (var diagnostics = JsonDocument.Parse((string)built[1])) reply.diagnostics = diagnostics.RootElement.Clone();
            if (built[0] is not byte[] image) { reply.error = "C# compilation failed."; return; }
            using var pe = new MemoryStream(image, writable: false);
            var context = new ScriptContext();
            contexts.RemoveAll(w => !w.IsAlive);
            contexts.Add(new WeakReference(context, trackResurrection: true));
            observed++;
            timer.Restart();
            try
            {
                reply.phase = "entry";
                var assembly = context.LoadFromStream(pe);
                if (loadOnly) { reply.ok = true; reply.phase = "loaded"; return; }
                var entry = assembly.GetType("Script", false)?.GetMethod("Execute", BindingFlags.Public | BindingFlags.Static, null, signature, null);
                if (entry == null || entry.ReturnType != typeof(object) || entry.ContainsGenericParameters
                    || entry.GetCustomAttribute<AsyncStateMachineAttribute>() != null)
                    throw new ArgumentException("Required synchronous entry: public static object Script.Execute(Document doc, Database db, Editor ed, Transaction tr, JsonElement args).");
                reply.phase = "context";
                var doc = AcApplication.DocumentManager.MdiActiveDocument;
                if (doc == null) throw new InvalidOperationException("No active document.");
                using (doc.LockDocument())
                using (var tr = doc.Database.TransactionManager.StartTransaction())
                {
                    reply.phase = "execute";
                    var value = entry.Invoke(null, new object[] { doc, doc.Database, doc.Editor, tr, args });
                    reply.executeMs = timer.Elapsed.TotalMilliseconds;
                    reply.phase = "result";
                    var encode = Stopwatch.StartNew();
                    // Encode inside the short-lived frame; never cache script types / instances / delegates.
                    using (var data = JsonDocument.Parse(ResultJson.Encode(value))) reply.data = data.RootElement.Clone();
                    reply.encodeMs = encode.Elapsed.TotalMilliseconds;
                    if (AcApplication.DocumentManager.MdiActiveDocument != doc)
                        throw new InvalidOperationException("Script changed the active document.");
                    reply.phase = "commit";
                    tr.Commit();
                    reply.committed = true;
                }
                reply.ok = true; reply.phase = "complete";
            }
            catch (Exception ex) { SetError(reply, ex); }
            finally { context.Unload(); reply.unloadRequested = true; }
        }

        private static void SetError(Reply reply, Exception ex)
        {
            if (ex is TargetInvocationException && ex.InnerException != null) ex = ex.InnerException;
            reply.ok = false;
            reply.errorType = ex.GetType().FullName;
            reply.error = ex.Message;
            var stack = ex.StackTrace;
            reply.stack = stack != null && stack.Length > 6000 ? stack.Substring(0, 6000) : stack;
        }

        private static JsonElement Statistics(bool collect)
        {
            EnsureCompiler();
            int aliveBefore = contexts.Count(w => w.IsAlive);
            if (collect) // Explicit diagnostics only; never part of ordinary execution.
                for (int i = 0; i < 5 && contexts.Any(w => w.IsAlive); i++)
                { GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); }
            int alive = contexts.Count(w => w.IsAlive);
            contexts.RemoveAll(w => !w.IsAlive);
            using var process = Process.GetCurrentProcess();
            return JsonSerializer.SerializeToElement(new {
                runtime = Environment.Version.ToString(), hostId = HostId, observed, aliveBefore, alive,
                managedBytes = GC.GetTotalMemory(false), privateBytes = process.PrivateMemorySize64,
                workingSetBytes = process.WorkingSet64, referenceCount = references?.Length ?? 0,
                compilerVersion,
                compilerAlc = compilerContext.Name,
                defaultCompilerVersion = AssemblyLoadContext.Default.Assemblies.FirstOrDefault(a => a.GetName().Name == "Microsoft.CodeAnalysis.CSharp")?.GetName().Version.ToString(),
                hostAlc = AssemblyLoadContext.GetLoadContext(typeof(Host).Assembly).Name,
                cadAlc = AssemblyLoadContext.GetLoadContext(typeof(Document).Assembly).Name,
                applicationContext = AcApplication.DocumentManager.IsApplicationContext
            });
        }

        private sealed class Reply
        {
            public string api { get; set; } = "aardio.cad.script";
            public int version { get; set; } = 1;
            public string hostId { get; set; }
            public string requestId { get; set; }
            public bool ok { get; set; }
            public string phase { get; set; } = "request";
            public JsonElement? data { get; set; }
            public string error { get; set; }
            public string errorType { get; set; }
            public string stack { get; set; }
            public JsonElement? diagnostics { get; set; }
            public bool committed { get; set; }
            public bool unloadRequested { get; set; }
            public double compileMs { get; set; }
            public double executeMs { get; set; }
            public double encodeMs { get; set; }
            public double totalMs { get; set; }
        }

    }

    // BEGIN RESULT JSON: kept independent from AutoCAD for headless tests.
    internal static class ResultJson
    {
        public static byte[] Encode(object value)
        {
            using var stream = new MemoryStream();
            using (var writer = new Utf8JsonWriter(stream))
            {
                int budget = 100000;
                Write(writer, value, 0, ref budget);
            }
            if (stream.Length > 2 * 1024 * 1024) throw new InvalidOperationException("Script result exceeds 2 MiB.");
            return stream.ToArray();
        }
        private static void Write(Utf8JsonWriter w, object value, int depth, ref int budget)
        {
            if (depth > 32 || --budget < 0) throw new InvalidOperationException("Script result is cyclic, too deep or too large.");
            switch (value)
            {
                case null: w.WriteNullValue(); return;
                case string v: w.WriteStringValue(v); return;
                case char v: w.WriteStringValue(v.ToString()); return;
                case bool v: w.WriteBooleanValue(v); return;
                case byte v: w.WriteNumberValue(v); return;
                case sbyte v: w.WriteNumberValue(v); return;
                case short v: w.WriteNumberValue(v); return;
                case ushort v: w.WriteNumberValue(v); return;
                case int v: w.WriteNumberValue(v); return;
                case uint v: w.WriteNumberValue(v); return;
                case long v: w.WriteNumberValue(v); return;
                case ulong v: w.WriteNumberValue(v); return;
                case float v: w.WriteNumberValue(v); return;
                case double v: w.WriteNumberValue(v); return;
                case decimal v: w.WriteNumberValue(v); return;
                case DateTime v: w.WriteStringValue(v); return;
                case DateTimeOffset v: w.WriteStringValue(v); return;
                case Guid v: w.WriteStringValue(v); return;
                case Enum v: w.WriteStringValue(v.ToString()); return;
                case JsonElement v: v.WriteTo(w); return;
                case Delegate or MemberInfo or Assembly or Task or IDisposable:
                    throw new InvalidOperationException("Return plain data, not live CAD objects, tasks, delegates or reflection objects.");
                case IDictionary map:
                    w.WriteStartObject();
                    foreach (DictionaryEntry entry in map)
                    {
                        if (entry.Key is not string key) throw new InvalidOperationException("Result dictionary keys must be strings.");
                        w.WritePropertyName(key); Write(w, entry.Value, depth + 1, ref budget);
                    }
                    w.WriteEndObject(); return;
                case IEnumerable list:
                    w.WriteStartArray();
                    foreach (var item in list) Write(w, item, depth + 1, ref budget);
                    w.WriteEndArray(); return;
            }
            // No serializer metadata cache may retain an anonymous/POCO type from a script ALC.
            var typ = value.GetType();
            var properties = typ.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.CanRead && p.GetIndexParameters().Length == 0).ToArray();
            var fields = typ.GetFields(BindingFlags.Public | BindingFlags.Instance);
            if (properties.Length + fields.Length == 0) throw new InvalidOperationException("Unsupported result type: " + typ.FullName);
            w.WriteStartObject();
            foreach (var p in properties) { w.WritePropertyName(p.Name); Write(w, p.GetValue(value), depth + 1, ref budget); }
            foreach (var f in fields) { w.WritePropertyName(f.Name); Write(w, f.GetValue(value), depth + 1, ref budget); }
            w.WriteEndObject();
        }
    }
    // END RESULT JSON
}
