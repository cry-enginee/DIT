// This compiler service is loaded into a private, noncollectible ALC by script-host.cs.
// Its public boundary contains only framework types, never Roslyn or AutoCAD objects.
using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

namespace aardio.CadScript
{
    public static class CompilerService
    {
        private static MetadataReference[] references;
        public static string Version => typeof(CSharpCompilation).Assembly.GetName().Version.ToString();

        public static object[] Compile(string source, string[] paths)
        {
            references ??= paths.Select(p => MetadataReference.CreateFromFile(p)).ToArray();
            var compilation = CSharpCompilation.Create("AA_Script_" + Guid.NewGuid().ToString("N"),
                new[] { CSharpSyntaxTree.ParseText(source, path: "Script.cs", encoding: Encoding.UTF8) },
                references, new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary,
                    optimizationLevel: OptimizationLevel.Release, allowUnsafe: false));
            using var pe = new MemoryStream();
            var emitted = compilation.Emit(pe);
            var diagnostics = emitted.Diagnostics.Where(d => d.Severity >= DiagnosticSeverity.Warning).Take(30)
                .Select(d => { var span = d.Location.GetLineSpan(); return new {
                    id = d.Id, severity = d.Severity.ToString(), message = d.GetMessage(CultureInfo.InvariantCulture),
                    line = d.Location.IsInSource ? span.StartLinePosition.Line + 1 : 0,
                    column = d.Location.IsInSource ? span.StartLinePosition.Character + 1 : 0
                }; }).ToArray();
            return new object[] { emitted.Success ? pe.ToArray() : null, JsonSerializer.Serialize(diagnostics) };
        }
    }
}
