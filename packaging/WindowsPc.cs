// One request per helper. No service, executable shell or persistent admin token.
// We enter a job before starting any child. The job handle is not inheritable;
// closing the last handle ends the tree even if the Lab host exits unexpectedly.
using System;
using System.IO;
using System.IO.Pipes;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class WindowsPc
{
    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinWS, MaxWS;
        public uint Processes;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Limits {
        public BasicLimits Basic;
        public ulong R1,R2,R3,R4,R5,R6;
        public UIntPtr ProcessBytes, JobBytes, PeakProcess, PeakJob;
    }
    [DllImport("kernel32", SetLastError=true,CharSet=CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits info, int bytes);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32")] static extern bool GetNamedPipeClientProcessId(IntPtr handle, out uint pid);
    [DllImport("kernel32")] static extern bool GetNamedPipeServerProcessId(IntPtr handle, out uint pid);
    static void EnterJob()
    {
        IntPtr job=CreateJobObject(IntPtr.Zero,null);
        var limits=new Limits();
        // KILL_ON_JOB_CLOSE | JOB_MEMORY | ACTIVE_PROCESS | DIE_ON_UNHANDLED_EXCEPTION.
        limits.Basic.Flags=0x2000|0x200|0x8|0x400;
        limits.Basic.Processes=48;
        limits.JobBytes=new UIntPtr(1536UL*1024*1024);
        if(job==IntPtr.Zero || !SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(typeof(Limits))) ||
           !AssignProcessToJobObject(job,GetCurrentProcess()))
            throw new InvalidOperationException("JOB");
        // Intentionally retained by this single-use process until OS teardown.
    }

    sealed class Request
    {
        public string program {get;set;}
        public string digest {get;set;}
        public string[] args {get;set;}
        public string directory {get;set;}
        public Dictionary<string,string> files {get;set;}
        public string input {get;set;}
        public bool elevated {get;set;}
        public int timeout {get;set;}
    }
    static readonly UTF8Encoding utf8=new UTF8Encoding(false);
    static TextWriter output;
    static readonly object gate=new object();
    static JavaScriptSerializer Json(){return new JavaScriptSerializer{MaxJsonLength=8000000,RecursionLimit=50};}
    static void Send(object message)
    {
        lock(gate){
            try {output.WriteLine(Json().Serialize(message));output.Flush();}
            catch {Environment.Exit(123);}
        }
    }
    static string Sum(Stream stream)
    {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
    }
    static string Hash(string value){using(var s=new MemoryStream(utf8.GetBytes(value)))return Sum(s);}
    // Microsoft C runtime argv rules, also for empty arguments and trailing slashes.
    static string Argument(string value)
    {
        if(value==null||value.IndexOf('\0')>=0)throw new InvalidDataException();
        var result=new StringBuilder("\"");
        int n=0;
        foreach(char c in value) {
            if(c=='\\'){n++;continue;}
            if(c=='"') result.Append('\\',2*n+1);
            else result.Append('\\',n);
            n=0; result.Append(c);
        }
        result.Append('\\',2*n);
        return result.Append('"').ToString();
    }
    static Thread Start(ThreadStart work)
    {
        var t=new Thread(work);t.IsBackground=true;t.Start();return t;
    }
    static void Watch(TextReader input)
    {
        Start(delegate{try{input.ReadLine();}catch{}Environment.Exit(125);});
    }
    static Thread Pump(StreamReader source,string channel)
    {
        return Start(delegate{
            try {
                char[] chars=new char[8192];
                int n;
                while((n=source.Read(chars,0,chars.Length))>0)
                    Send(new{type=channel,text=new String(chars,0,n)});
            }catch{Environment.Exit(124);}
        });
    }
    static void SetEnvironment(ProcessStartInfo start)
    {
        var env=start.EnvironmentVariables;
        env.Clear();
        var system=Environment.GetFolderPath(Environment.SpecialFolder.System);
        var win=Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        var user=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        env["SystemRoot"]=win;env["windir"]=win;env["SystemDrive"]=Path.GetPathRoot(win).TrimEnd('\\');
        env["ComSpec"]=Path.Combine(system,"cmd.exe");
        env["PATH"]=system+";"+win+";"+Path.Combine(system,"Wbem")+";"+Path.Combine(system,@"WindowsPowerShell\v1.0");
        // Windows PowerShell classifies child commands using PATHEXT, even
        // when an absolute executable name is supplied. Inherit no user paths.
        env["PATHEXT"]=".COM;.EXE;.BAT;.CMD";
        env["OS"]="Windows_NT";
        env["USERPROFILE"]=user;
        env["ProgramData"]=Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        env["ProgramFiles"]=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        env["ProgramFiles(x86)"]=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        env["ProgramW6432"]=env["ProgramFiles"];
        env["APPDATA"]=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        env["LOCALAPPDATA"]=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        env["TEMP"]=env["TMP"]=Path.Combine(env["LOCALAPPDATA"],"Temp");
        env["POWERSHELL_TELEMETRY_OPTOUT"]="1";env["POWERSHELL_UPDATECHECK"]="Off";
        env["DOTNET_CLI_TELEMETRY_OPTOUT"]="1";env["NO_COLOR"]="1";
        // Never lower an inherited PowerShell process execution policy.
        var policy=Environment.GetEnvironmentVariable("PSExecutionPolicyPreference");
        if(!String.IsNullOrEmpty(policy)) env["PSExecutionPolicyPreference"]=policy;
    }
    static void Hold(string path,string expected,List<FileStream> held)
    {
        if(!Path.IsPathRooted(path)||Path.GetFullPath(path)!=path||(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new InvalidDataException("CHANGED");
        var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);
        held.Add(stream);
        if(Sum(stream)!=expected)throw new InvalidDataException("CHANGED");
    }
    static void Run(Request r)
    {
        if(r.timeout<100||r.timeout>1800000||r.args.Length>140||r.files.Count>40)throw new InvalidDataException();
        EnterJob();
        Start(delegate{Thread.Sleep(r.timeout+1000);Environment.Exit(122);});
        var held=new List<FileStream>();
        try {
            Hold(r.program,r.digest,held);
            foreach(var pair in r.files)Hold(pair.Key,pair.Value,held);
            var psi=new ProcessStartInfo {
                FileName=r.program, Arguments=String.Join(" ",Array.ConvertAll(r.args,Argument)), WorkingDirectory=r.directory,
                CreateNoWindow=true,UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true,
                RedirectStandardError=true,StandardOutputEncoding=utf8,StandardErrorEncoding=utf8
            };
            SetEnvironment(psi);
            using(var child=Process.Start(psi)){
                Send(new{type="started",pid=child.Id});
                var stdout=Pump(child.StandardOutput,"stdout");
                var stderr=Pump(child.StandardError,"stderr");
                Start(delegate{
                    try {
                        var bytes=utf8.GetBytes(r.input);
                        using(var sink=child.StandardInput.BaseStream){sink.Write(bytes,0,bytes.Length);}
                    }catch(IOException){}catch(ObjectDisposedException){}catch(InvalidOperationException){}
                });
                child.WaitForExit();
                if(!stdout.Join(1600)||!stderr.Join(1600))throw new IOException();
                Send(new{type="exit",code=child.ExitCode});
            }
        }finally{foreach(var file in held)file.Dispose();}
    }

    // Only the approved one-shot worker asks ShellExecute for runas. Pin the
    // requesting process, response process, logon SID and exact request bytes.
    static void Elevate(string line)
    {
        var user=WindowsIdentity.GetCurrent().User;
        var security=new PipeSecurity();
        security.SetAccessRuleProtection(true,false);
        security.AddAccessRule(new PipeAccessRule(user,PipeAccessRights.FullControl,AccessControlType.Allow));
        string name="LabPc-"+Guid.NewGuid().ToString("N");
        using(var pipe=new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,
            PipeOptions.Asynchronous,16384,16384,security)){
            var me=Process.GetCurrentProcess();
            var wait=pipe.BeginWaitForConnection(null,null);
            var psi=new ProcessStartInfo{
                FileName=me.MainModule.FileName,WorkingDirectory=Environment.SystemDirectory, UseShellExecute=true,Verb="runas",
                WindowStyle=ProcessWindowStyle.Hidden,Arguments="reviewed "+name+" "+me.Id+" "+user.Value+" "+Hash(line)
            };
            using(var worker=Process.Start(psi)){
                if(worker==null||!wait.AsyncWaitHandle.WaitOne(12000))throw new InvalidOperationException("UAC");
                pipe.EndWaitForConnection(wait);
                uint peer;
                if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle.DangerousGetHandle(),out peer)||peer!=worker.Id)
                    throw new InvalidOperationException("UAC");
                var response=new StreamReader(pipe,utf8);
                var tx=new StreamWriter(pipe,utf8){AutoFlush=true};
                tx.WriteLine(line);
                string msg;
                while((msg=response.ReadLine())!=null){output.WriteLine(msg);output.Flush();}
            }
        }
    }
    static bool IsAdmin(){return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);}
    static int Main(string[] args)
    {
        try {
            output=new StreamWriter(Console.OpenStandardOutput(),utf8){AutoFlush=true};
            if(args.Length==5&&args[0]=="reviewed"){
                if(!IsAdmin()||!System.Text.RegularExpressions.Regex.IsMatch(args[1],"^LabPc-[0-9a-f]{32}$")||
                    WindowsIdentity.GetCurrent().User.Value!=args[3])return 120;
                using(var pipe=new NamedPipeClientStream(".",args[1],PipeDirection.InOut,PipeOptions.None,TokenImpersonationLevel.Identification)){
                    pipe.Connect(9000);
                    uint parent;
                    if(!GetNamedPipeServerProcessId(pipe.SafePipeHandle.DangerousGetHandle(),out parent)||parent.ToString()!=args[2])return 120;
                    output=new StreamWriter(pipe,utf8){AutoFlush=true};
                    var reader=new StreamReader(pipe,utf8);
                    string data=reader.ReadLine();
                    if(data==null||Hash(data)!=args[4])return 120;
                    var req=Json().Deserialize<Request>(data);
                    if(!req.elevated)return 120;
                    // A second blocking read on a synchronous duplex handle can
                    // serialize with the result write. Keep one reader, then
                    // watch the verified parent process itself for early exit.
                    var owner=Process.GetProcessById((int)parent);
                    if(owner.Handle==IntPtr.Zero||owner.HasExited)return 120;
                    Start(delegate{try{owner.WaitForExit();}catch{}Environment.Exit(125);});
                    Run(req);
                }
                return 0;
            }
            if(args.Length!=0)return 120;
            var input=new StreamReader(Console.OpenStandardInput(),utf8);
            var line=input.ReadLine();
            if(line==null||line.Length>8000000)return 120;
            Watch(input);
            var request=Json().Deserialize<Request>(line);
            if(IsAdmin())throw new InvalidOperationException("HOST");
            if(request.elevated)Elevate(line);else Run(request);
            return 0;
        }catch(Win32Exception ex){Send(new{type="error",error="WIN32",code=ex.NativeErrorCode});}
        catch(Exception ex){Send(new{type="error",error=Array.IndexOf(new[]{"CHANGED","JOB","UAC","HOST"},ex.Message)>=0?ex.Message:"RUN"});}
        return 121;
    }
}
