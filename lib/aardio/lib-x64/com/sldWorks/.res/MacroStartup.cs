?>
    //自动引用 SolidWorks 的程序集
    static <?=owner.className?>(){ 
        AppDomain currentDomain = AppDomain.CurrentDomain;
        currentDomain.AssemblyResolve += new ResolveEventHandler(delegate (object sender, ResolveEventArgs args)
        {
            AssemblyName assemblyName = new AssemblyName(args.Name);
            string root = @"<?=owner.path?>";
            string assemblyPath = Path.Combine(root, assemblyName.Name + ".dll");
            if (!File.Exists(assemblyPath))
                assemblyPath = Path.Combine(Path.Combine(root, @"api\redist"), assemblyName.Name + ".dll");
            // 不拦截不属于此安装目录的程序集，让其他解析器继续处理。
            return File.Exists(assemblyPath) ? Assembly.LoadFrom(assemblyPath) : null;
        }); 
    }

    public static object JsonParse(string jsonString)
    {
        System.Web.Script.Serialization.JavaScriptSerializer serializer = new System.Web.Script.Serialization.JavaScriptSerializer();
        return serializer.DeserializeObject(jsonString);
    }

    //SldWorks.Application 对象
    public SldWorks swApp;

    //入口函数
    public String Execute (String strDebug)
    {
        String result = "";
        
        //如果是调试模式，不能使用 try catch
        if (strDebug != "")
        { 

            if (this.swApp == null)
            {
                throw new System.NullReferenceException("SolidWorksMacro.swApp == null");
            }

            this.Main();

            this.swApp = null;
        }
        else
        { 
            try
            {
                if (this.swApp == null)
                {
                    throw new System.NullReferenceException("SolidWorksMacro.swApp == null");
                }

                this.Main();
            }
            catch (Exception ex)
            {
                StringBuilder sb = new StringBuilder();

                while (ex != null)
                {
                    sb.AppendLine(String.Format("{0}: {1} (0x{2:X8})", ex.GetType().ToString(), ex.Message, ex.HResult));
                    sb.AppendLine(String.Format("Source = {0}", ex.Source ?? "<empty>"));
                    sb.AppendLine(String.Format("Stack trace = {0}", ex.StackTrace ?? "<empty>"));

                    if (ex.InnerException != null)
                    {
                        sb.AppendLine();
                        sb.AppendLine("Inner exception:");
                    }

                    // Walk the exception chain.
                    ex = ex.InnerException;
                }
            
                //返回错误信息
                result = sb.ToString();

                System.Diagnostics.Debug.WriteLine(result);
            }
            finally
            {
                this.swApp = null;
            }
        }

        return(result);
    }