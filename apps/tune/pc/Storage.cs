// Runs in this artifact's disposable PowerShell worker. No Lab-private interfaces.
// FILE_ID_BOTH_DIR_INFO is read in batches. No file contents are read on a scan.
using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

namespace Tune {
  internal static class Fs {
    public const uint DirectoryBit=16, Reparse=1024, Cold=0x441000, Special=0x0a00;
    [StructLayout(LayoutKind.Sequential)]
    public struct Info {
      public uint attr,createdLo,createdHi,accessLo,accessHi,writeLo,writeHi,volume,high,low,links,idHigh,idLow;
      public long Id {get{return ((long)idHigh<<32)|idLow;}}
      public long Size {get{return ((long)high<<32)|low;}}
      public long Write {get{return ((long)writeHi<<32)|writeLo;}}
    }
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr sa,uint mode,uint attrs,IntPtr template);
    [DllImport("kernel32",SetLastError=true)]
    public static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info info);
    [DllImport("kernel32",SetLastError=true)]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int kind,IntPtr data,uint size);
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern uint GetFileAttributesW(string name);
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern uint GetCompressedFileSizeW(string name,out uint high);
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool GetDiskFreeSpaceExW(string path,out ulong free,out ulong total,out ulong available);
    public static long Free(string path){
      ulong free,total,actual;
      if(!GetDiskFreeSpaceExW(path.Substring(0,3),out free,out total,out actual))return -1;
      return (long)actual;
    }
    public static string Native(string path){return @"\\?\"+path;}
    public static uint Attr(string path){return GetFileAttributesW(Native(path));}
    public static bool IsFolder(string path){uint a=Attr(path);return a!=uint.MaxValue&&(a&(Reparse|Cold|DirectoryBit))==DirectoryBit;}
    public static bool IsFile(string path){uint a=Attr(path);return a!=uint.MaxValue&&(a&(Reparse|Cold|DirectoryBit))==0;}
    public static string Parent(string path){int n=path.LastIndexOf('\\');return n<=2?path.Substring(0,3):path.Substring(0,n);}
    public static string Leaf(string path){return path.Length<=3?path:path.Substring(path.LastIndexOf('\\')+1);}
    public static string Join(string path,string leaf){return path.EndsWith("\\")?path+leaf:path+"\\"+leaf;}
    public static bool Within(string path,string parent){
      return path.Equals(parent,StringComparison.OrdinalIgnoreCase)||path.StartsWith(Join(parent,""),StringComparison.OrdinalIgnoreCase);
    }
    public static string Normalize(string path){
      if(String.IsNullOrEmpty(path)||path.Length>32000||!Regex.IsMatch(path,@"^[A-Za-z]:\\")||path.IndexOf(':',2)>=0)
        throw new IOException("Choose a local Windows path starting with a drive letter.");
      var tail=path.Length>3?path.Substring(3).TrimEnd('\\'):"";
      if(tail.Length>0)foreach(string part in tail.Split('\\')){
        if(String.IsNullOrWhiteSpace(part)||part.EndsWith(".")||part.EndsWith(" ")||part.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
          throw new IOException("Select the original Windows path without wildcards or relative segments.");
      }
      var drive=new DriveInfo(path.Substring(0,3));
      if(drive.DriveType!=DriveType.Fixed&&drive.DriveType!=DriveType.Removable)
        throw new IOException("Choose a connected local or removable drive.");
      return drive.Name+tail;
    }
    // Check every component of a supplied path. Opening the leaf with
    // OPEN_REPARSE_POINT alone would still follow an intermediate junction.
    public static bool Plain(string path) {
      string p=path;
      while(true){
        var a=Attr(p);
        if(a==uint.MaxValue||(a&(Cold|Reparse))!=0)return false;
        if(p.Length<=3)return true;
        p=Parent(p);
      }
    }
    [DllImport("cldapi.dll")] static extern uint CfGetPlaceholderStateFromAttributeTag(uint attributes,uint tag);
    // Inspect an existing, locally available Cloud Files entry by metadata only.
    // Unknown tags, name surrogates, missing parts and recall flags always fail
    // closed. Never grant a cleanup operation this read-only exception.
    public static bool Resident(string path) {
      using(var h=Open(path,false,false)){
        if(h.IsInvalid)return false;
        var ptr=Marshal.AllocHGlobal(8);
        try{
          if(!GetFileInformationByHandleEx(h,9,ptr,8))return false;
          uint attrs=unchecked((uint)Marshal.ReadInt32(ptr)),tag=unchecked((uint)Marshal.ReadInt32(ptr,4));
          if((attrs&(Reparse|Cold))!=Reparse||(tag&0x20000000)!=0)return false;
          uint state=CfGetPlaceholderStateFromAttributeTag(attrs,tag);
          return state!=uint.MaxValue&&(state&3)!=0&&(state&0x30)==0;
        }catch(DllNotFoundException){return false;}catch(EntryPointNotFoundException){return false;}
        finally{Marshal.FreeHGlobal(ptr);}
      }
    }
    public static bool CanMeasure(string path,out bool managed) {
      managed=false;
      for(int start=3;;){
        int next=path.IndexOf('\\',start);
        var part=next<0?path:path.Substring(0,next);
        uint a=Attr(part);
        if(a==uint.MaxValue||(a&Cold)!=0)return false;
        if((a&Reparse)!=0){
          if(!Resident(part))return false;
          managed=true;
        }
        if(next<0)return true;
        start=next+1;
      }
    }
    public static SafeFileHandle Open(string path,bool directory,bool strict){
      // BACKUP_SEMANTICS for directories, OPEN_REPARSE_POINT and OPEN_NO_RECALL.
      return CreateFileW(Native(path),directory?1u:(strict?0x80000000u:0),strict?1u:7u,IntPtr.Zero,3,0x02300000,IntPtr.Zero);
    }
    public static Info Identity(string path,bool directory,bool strict){
      Info i;
      using(var h=Open(path,directory,strict)){
        if(h.IsInvalid||!GetFileInformationByHandle(h,out i)||(i.attr&(Cold|Reparse))!=0||((i.attr&DirectoryBit)!=0)!=directory)
          throw new IOException("The item is locked, redirected, or no longer available.");
      }
      return i;
    }
    [DllImport("kernel32",SetLastError=true)]
    static extern bool SetFileInformationByHandle(SafeFileHandle h,int kind,ref int value,uint length);
    // Use only an already validated entry, never enumerate fresh children for
    // permanent deletion. A new child makes the final empty-folder check fail.
    public static void RemoveVerified(string path,Info expected){
      bool folder=(expected.attr&DirectoryBit)!=0;
      if(!Plain(path))throw new IOException("An approved item was replaced or redirected.");
      using(var h=CreateFileW(Native(path),0x10080,1u,IntPtr.Zero,3,0x02300000,IntPtr.Zero)){
        Info i;
        if(h.IsInvalid||!GetFileInformationByHandle(h,out i)||i.volume!=expected.volume||i.Id!=expected.Id||
          (i.attr&(Cold|Reparse|1|4))!=0||((i.attr&DirectoryBit)!=0)!=folder||
          (!folder&&(i.links!=1||i.Size!=expected.Size||i.Write!=expected.Write)))
          throw new IOException("An approved item changed, is in use, or Windows denied access.");
        int disposition=1;
        if(!SetFileInformationByHandle(h,4,ref disposition,4))throw new IOException("Windows declined removal. The folder may have new contents.");
      }
      if(Attr(path)!=uint.MaxValue)throw new IOException("An item is still in use or pending deletion.");
    }
    // An ordinary object or a confirmed locally resident Cloud Files entry.
    // Never open a junction, symlink, placeholder or unavailable ancestor.
    public static Info MapIdentity(string path){
      bool managed;
      if(!CanMeasure(path,out managed))throw new IOException("The path is redirected or offline.");
      uint attr=Attr(path);
      Info info;
      using(var h=Open(path,(attr&DirectoryBit)!=0,false)){
        if(h.IsInvalid||!GetFileInformationByHandle(h,out info)||(info.attr&Cold)!=0||
          ((info.attr&Reparse)!=0&&!Resident(path))||info.Id==0||info.Id==-1)
          throw new IOException("Windows could not verify the selected item.");
      }
      return info;
    }
    public static long Stored(string path){
      uint high,low=GetCompressedFileSizeW(Native(path),out high);
      if(low==uint.MaxValue&&Marshal.GetLastWin32Error()!=0)return -1;
      return ((long)high<<32)|low;
    }
    public struct Entry {
      public string name;
      public uint attr;
      public long length,bytes,id,write,change;
    }
    public static IEnumerable<Entry> Entries(SafeFileHandle directory){
      const int capacity=64*1024;
      IntPtr start=Marshal.AllocHGlobal(capacity);
      try {
        bool first=true;
        while(true){
          if(!GetFileInformationByHandleEx(directory,first?11:10,start,capacity)){
            int err=Marshal.GetLastWin32Error();
            if(err==18||(err==2&&first))yield break;
            throw new IOException("Directory data unavailable (Windows "+err+").");
          }
          first=false;
          int offset=0;
          while(true) {
            var ptr=IntPtr.Add(start,offset);
            int next=Marshal.ReadInt32(ptr),len=Marshal.ReadInt32(ptr,60);
            if(len<0||len>capacity-104-offset||len%2!=0||next<0||next>capacity-104-offset)
              throw new IOException("Invalid directory record.");
            string name=Marshal.PtrToStringUni(IntPtr.Add(ptr,104),len/2);
            if(name!="."&&name!="..")yield return new Entry(){
              name=name,attr=unchecked((uint)Marshal.ReadInt32(ptr,56)),length=Marshal.ReadInt64(ptr,40),
              bytes=Marshal.ReadInt64(ptr,48),write=Marshal.ReadInt64(ptr,24),change=Marshal.ReadInt64(ptr,32),
              id=Marshal.ReadInt64(ptr,96)
            };
            if(next==0)break;
            offset+=next;
          }
        }
      }finally{Marshal.FreeHGlobal(start);}
    }
  }

  public class Item {
    public string path,category,key,stamp;
    public int risks;
    public long logical,local,cloud,changed;
    public int files,dirs,shared,unknown,skipped;
    public bool folder;
    public void Add(Item b) {
      risks|=b.risks;
      logical+=b.logical;local+=b.local;cloud+=b.cloud;files+=b.files;dirs+=b.dirs;shared+=b.shared;
      skipped+=b.skipped;unknown+=b.unknown;changed=Math.Max(changed,b.changed);
    }
  }
  public class Opportunity : Item {
    public string projectPath,group,reason,evidence,rebuild,action,risk,activity,signature,original;
    public bool eligible,recycleOnly,npm;
    public long estimate;
  }
  public class Scan {
    public string[] roots;
    public long elapsed,at,logical,local,cloud,managedLocal;
    public int managedFiles,managedFolders;
    public int files,dirs,shared,unknown,skipped,overlaps,offline,redirected,privateAreas,denied,omitted;
    public bool partial;
    public List<string> exclusions=new List<string>();
    public List<Item> folders=new List<Item>(),largest=new List<Item>();
    public List<Opportunity> opportunities=new List<Opportunity>();
  }
  internal class Largest<T> where T:Item {
    readonly int count;
    List<T> rows=new List<T>();
    long min=-1;
    public Largest(int max){count=max;}
    public bool Accepts(long size){return size>=min;}
    public void Add(T item){
      if(item.local<min||item.path.Length>1200)return;
      rows.Add(item);
      if(rows.Count>=count*2){rows=Read();min=rows.Last().local;}
    }
    public List<T> Read(){return rows.OrderByDescending(x=>x.local).ThenByDescending(x=>x.logical).Take(count).ToList();}
  }
  internal sealed class Signature: IDisposable {
    readonly SHA256 hash=SHA256.Create();
    readonly BinaryWriter body;
    readonly CryptoStream stream;
    public Signature(string path,Fs.Info root){
      stream=new CryptoStream(Stream.Null,hash,CryptoStreamMode.Write);
      body=new BinaryWriter(stream,Encoding.Unicode);
      body.Write(path); body.Write(root.volume); body.Write(root.Id); body.Write(root.Write); body.Write(root.Size);
    }
    public void Add(Fs.Entry file,int depth){
      body.Write(depth);body.Write(file.name);body.Write(file.id);body.Write(file.attr);
      // NTFS can cache an older directory write time in the parent index.
      // Use the opened directory's metadata below, never the stale index time.
      if((file.attr&Fs.DirectoryBit)==0){
        body.Write(file.length);body.Write(file.bytes);body.Write(file.change);body.Write(file.write);
      }
    }
    public void Child(string stamp){body.Write(stamp??"");}
    public void Links(uint count){body.Write(count);}
    public void Directory(Fs.Info d){body.Write(d.volume);body.Write(d.Id);body.Write(d.Write);}
    public string Close(){body.Flush();stream.FlushFinalBlock();return BitConverter.ToString(hash.Hash).Replace("-","");}
    public void Dispose(){body.Dispose();hash.Dispose();}
  }

  public sealed class Storage {
    readonly Scan s=new Scan();
    readonly HashSet<string> roots=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly List<string> running=new List<string>();
    readonly HashSet<string> projects=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly Stopwatch clock=Stopwatch.StartNew();
    // Stripe file IDs by low bits so a large drive never has to resize one
    // enormous hash table. Bound total unique IDs, across all mounted volumes.
    readonly Dictionary<uint,HashSet<long>[]> byVolume=new Dictionary<uint,HashSet<long>[]>();
    readonly Largest<Item> directories=new Largest<Item>(1050),large=new Largest<Item>(320);
    readonly Largest<Opportunity> groups=new Largest<Opportunity>(270),movable=new Largest<Opportunity>(90);
    readonly HashSet<string> sensitive=new HashSet<string>(new[]{".ssh",".aws",".gnupg",".azure","credentials","vault","protect","system volume information","$recycle.bin"},StringComparer.OrdinalIgnoreCase);
    long updated=-1000;
    int seen,steps;
    bool quiet,strict,mapCheck;
    readonly HashSet<string> activeImages=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    // Map actions are separate from suggested cleanup. These flags describe
    // risk to the user and never grant permission or label a path disposable.
    const int ProjectRisk=1,PrivateRisk=2,RedirectRisk=4,ActiveRisk=8,PersonalRisk=16,SystemRisk=32;
    static string Key(uint volume,long id){return id==0||id==-1?null:volume.ToString("X8")+id.ToString("X16");}
    static string FileStamp(long size,long write){return size.ToString("X16")+write.ToString("X16");}
    int FileRisks(string path,string name,uint attr){
      int flags=0;
      if(activeImages.Contains(path))flags|=ActiveRisk;
      if(source.IsMatch(name)||ProjectEntry(name))flags|=ProjectRisk;
      if(credential.IsMatch(name))flags|=PrivateRisk;
      if((attr&(Fs.Reparse|Fs.Cold))!=0)flags|=RedirectRisk;
      if((attr&4)!=0)flags|=SystemRisk;
      if(personal.IsMatch(name)||protectedFile.IsMatch(name)||media.IsMatch(name)||archives.IsMatch(name))flags|=PersonalRisk;
      return flags;
    }
    string blocked,kind;
    int compilerLinks;
    long retained;
    public bool RecycleOnly {get; private set;}
    readonly List<KeyValuePair<string,Fs.Info>> reviewed=new List<KeyValuePair<string,Fs.Info>>();
    void Remember(string path,Fs.Info info){
      if(reviewed.Count>=200000)throw new IOException("Select a smaller build for a single verified removal.");
      reviewed.Add(new KeyValuePair<string,Fs.Info>(path,info));
    }
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8000000,RecursionLimit=30};
    static readonly Regex installers=new Regex(@"\.(exe|msi|msix|msixbundle|appx|appxbundle|cab|iso)$",RegexOptions.IgnoreCase);
    static readonly Regex archives=new Regex(@"\.(zip|7z|tgz|rar|tar|gz|bz2|xz)$",RegexOptions.IgnoreCase);
    static readonly Regex media=new Regex(@"\.(mp4|mov|webm|wav|flac|mxf|avi|mkv|aiff|exr)$",RegexOptions.IgnoreCase);
    static readonly Regex source=new Regex(@"\.(ts|tsx|cs|py|ps1|c|h|cpp|rs|go|java|sln|vb|js|jsx|sh|mjs)$",RegexOptions.IgnoreCase);
    static readonly Regex duplicate=new Regex(@"^(.+) \(\d{1,4}\)(\.[^.]+)$",RegexOptions.IgnoreCase);
    static readonly Regex credential=new Regex(@"(^\.env($|\.)|\.pfx$|\.key$|\.pem$|^id_rsa|\.kdbx$|\.ppk$|^\.npmrc$|^\.git$|^\.svn$|^\.hg$)",RegexOptions.IgnoreCase);
    static readonly Regex protectedFile=new Regex(@"\.(docx?|xlsx?|pptx?|psd|ai|blend|pdf|sln|csproj|rs|cpp|tsx|py|cs|go|sqlite|sqlite3|db|vhdx|bak|kdbx|lnk|url)$",RegexOptions.IgnoreCase);
    static readonly Regex compilerFile=new Regex(@"^(?:dep-graph\.bin|query-cache\.bin|work-products\.bin|thin-lto-past-keys\.bin|[a-z0-9_-]+\.(?:lock|o|obj|rmeta))$",RegexOptions.IgnoreCase);
    static readonly Regex testCacheFile=new Regex(@"^(?:CACHEDIR\.TAG|\.gitignore|README\.md|lastfailed|stepwise|nodeids)$",RegexOptions.IgnoreCase);
    static readonly Regex personal=new Regex(@"\.(?:aac|aax|epub|m4b|mp3|wav|flac|mp4|mov|mkv|odt|ods|odp|pst|ost|eml|xcf|kra|prproj|aep|indd|pages|numbers|rtf|one|safetensors|pkl|parquet|sql|dmp|dump|sqlite-wal|db-wal|vmdk|zip|7z|rar|tar)$",RegexOptions.IgnoreCase);
    static long Epoch(long ticks){return Math.Max(0,ticks/10000-11644473600000L);}
    static string Category(string name){
      if(installers.IsMatch(name))return "Installers";
      if(archives.IsMatch(name))return "Archives";
      if(media.IsMatch(name))return "Media";
      if(source.IsMatch(name))return "Code";
      return "Other";
    }
    static string FolderKind(string name,string parent){
      switch(name.ToLowerInvariant()){
        case "node_modules":return "Dependencies";
        case "target":case "build":case "out":case "dist":case ".next":case ".nuxt":case "obj":case "coverage":case "win-unpacked":return "Build output";
        case ".venv":case "venv":case "virtualenv":case ".tox":case ".conda":return "Environments";
        case "npm-cache":case ".npm":case "_cacache":case "node-gyp":case "cache":case ".cache":case ".gradle":case ".vite":case "code cache":case "gpucache":case "__pycache__":case "shadercache":case ".parcel-cache":return "Caches";
        case "frames":case "renders":case "render":case "intermediate":case "intermediates":case "proxies":case "previews":case "media cache":return "Render files";
        case "release":case "releases":case "artifacts":case "packages":case "packaging":return "Packages";
        case "temp":case "tmp":case "temporary files":return "Temporary files";
        case "worktrees":case ".worktrees":case "checkouts":return "Checkouts";
        case "test-results":case ".test":case "playwright-report":case ".playwright-cli":case "profiles-test":case "coverage-reports":return "Test outputs";
        case "output":case "outputs":case "generated":case "export":case "exports":return "Generated output";
        case "incremental":return "Compiler cache";
        case ".pytest_cache":case ".ruff_cache":case ".mypy_cache":return "Python caches";
        case ".preview":case "proxy":case "frame-cache":case "render-cache":return "Render files";
      }
      if(name.EndsWith(".frames",StringComparison.OrdinalIgnoreCase))return "Render files";
      if(name.StartsWith("ArtifactsLab-test-",StringComparison.OrdinalIgnoreCase)||name.StartsWith("playwright_chromiumdev_profile-",StringComparison.OrdinalIgnoreCase))return "Test profiles";
      if(parent.EndsWith(@"\Versions",StringComparison.OrdinalIgnoreCase)&&Char.IsDigit(name[0]))return "App versions";
      return null;
    }
    [DllImport("kernel32")] static extern IntPtr OpenProcess(uint rights,bool inherit,int id);
    [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr handle,uint flags,StringBuilder name,ref int length);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);
    public Storage(){
      var file=new StringBuilder(2048);
      foreach(var p in Process.GetProcesses()){
        using(p){
          var h=OpenProcess(0x1000,false,p.Id);
          if(h==IntPtr.Zero)continue;
          try{
            int size=file.Capacity;
            file.Clear();
            if(QueryFullProcessImageNameW(h,0,file,ref size)){running.Add(file.ToString());activeImages.Add(file.ToString());}
          }finally{CloseHandle(h);}
        }
      }
    }
    static bool Marker(string path,params string[] files){return files.Any(f=>Fs.IsFile(Fs.Join(path,f)));}
    static bool ProjectEntry(string name){
      return name==".git"||name=="package.json"||name=="Cargo.toml"||name=="pyproject.toml"||name=="go.mod"||name=="CMakeLists.txt"||name.EndsWith(".sln",StringComparison.OrdinalIgnoreCase);
    }
    static bool Critical(string path){
      var home=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
      if(Fs.Within(home,path)||path.Length<=5)return true;
      foreach(var basePath in new[]{Environment.SpecialFolder.Windows,Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.CommonApplicationData}){
        var folder=Environment.GetFolderPath(basePath);
        if(folder.Length>3&&Fs.Within(path,folder))return true;
      }
      return Regex.IsMatch(path,@"\\(?:AppData\\(?:Local\\(?!Temp(?:\\|$))[^\\]+|LocalLow|Roaming)|WindowsApps|\.git|\.ssh|\.aws|\.vscode|\.vscode-insiders|\.codex|\.claude|\.copilot|OneDrive[^\\]*|\$Recycle\.Bin)(\\|$)",RegexOptions.IgnoreCase);
    }
    static bool Possible(string name){
      switch(name.ToLowerInvariant()){case "node_modules":case "dist":case ".next":case ".vite":case "incremental":case ".pytest_cache":case "_cacache":return true;}
      return false;
    }
    static string Reason(string category){
      switch(category){
        case "Dependencies":return "Installed dependencies can dominate a checkout.";
        case "Build output":return "A build directory may contain generated files or a unique deliverable.";
        case "Compiler cache":return "An incremental compiler cache can be rebuilt at the cost of a slower first build.";
        case "Python caches":return "Test and type analysis caches can include local state.";
        case "Generated output":return "Check the original project and a retained final export before removing any generated material.";
        case "Caches":return "A cache can often be rebuilt. Use its owner’s cleanup controls when possible.";
        case "Environments":return "Check for a lockfile and any locally installed packages before rebuilding.";
        case "Test profiles":case "Test outputs":return "Test runs can leave browser profiles, traces and results behind.";
        case "App versions":return "A version directory can be a rollback copy or a live installation.";
        case "Render files":return "Intermediate renders may be replaceable if the final edit and originals survive.";
        case "Packages":return "Packaged builds can contain signed, unique deliverables.";
        case "Checkouts":return "Review every branch, worktree and uncommitted file before retiring a checkout.";
        case "Installers":return "Check for a retained signed installer or a supported download.";
        case "Archives":return "An archive may be your only backup.";
        case "Media":return "Large media may be original footage or a finished export.";
        case "Possible duplicates":return "The original name and length match. Both copies need a byte comparison.";
        default:return "Temporary files can still be in use.";
      }
    }
    void Assess(Opportunity o,string guard){
      string path=o.path, category=o.category, name=Fs.Leaf(path).ToLowerInvariant(),parent=Fs.Parent(path);
      string parentName=Fs.Leaf(parent);
      o.group=(category=="App versions"?Fs.Leaf(Fs.Parent(parent)):parentName);
      o.reason=Reason(category);o.evidence="No independent replacement verified";o.risk="Review";
      o.action="Keep until you have verified a retained copy.";o.rebuild="Unconfirmed";
      bool active=running.Any(p=>Fs.Within(p,path));
      o.activity=active?"Running program found":"No matching executable seen. Other use is possible.";
      if(!o.folder&&o.original!=null){
        o.evidence="Same length as "+Fs.Leaf(o.original);
        o.rebuild="Original required";
        o.action="Compare both copies before recycling.";
        o.eligible=true;
      }
      if(o.folder&&name=="_cacache"&&NpmRoot(path)&&o.signature!=null&&guard==null&&
        o.shared==0&&o.skipped==0&&o.unknown==0&&o.cloud==0&&o.local>0&&path.Length<216&&!active){
        o.npm=true;o.evidence="npm content store and index found";
        o.action="Use npm to verify and compact it offline. Savings depend on what the index still references.";
        o.rebuild="Valid entries remain. Missing packages can require downloading again.";
      }
      if(o.folder&&Possible(name)&&!Critical(path)){
        bool node=Marker(parent,"package.json")&&Marker(parent,"package-lock.json","pnpm-lock.yaml","yarn.lock","bun.lock");
        bool sourcePresent=Fs.IsFolder(Fs.Join(parent,"src"))||Fs.IsFolder(Fs.Join(parent,"app"));
        bool dep=name=="node_modules"&&node&&(sourcePresent||Marker(parent,"index.js","index.ts","main.js"))&&Marker(path,".package-lock.json",".modules.yaml");
        bool bundle=name=="dist"&&node&&sourcePresent&&Marker(path,"index.html")&&Fs.IsFolder(Fs.Join(path,"assets"));
        bool next=name==".next"&&node&&sourcePresent&&Marker(path,"BUILD_ID")&&Fs.IsFolder(Fs.Join(path,"static"));
        string target=Fs.Parent(parent),workspace=Fs.Parent(target);
        bool rust=name=="incremental"&&Fs.Leaf(target).Equals("target",StringComparison.OrdinalIgnoreCase)&&
          Marker(parent,".cargo-lock")&&Marker(workspace,"Cargo.toml")&&Marker(workspace,"Cargo.lock")&&
          (Fs.IsFolder(Fs.Join(workspace,"src"))||Fs.IsFolder(Fs.Join(workspace,"crates")));
        bool tests=name==".pytest_cache"&&Marker(path,"CACHEDIR.TAG")&&Marker(path,".gitignore")&&
          Fs.IsFolder(Fs.Join(path,"v"))&&Marker(parent,"pyproject.toml","pytest.ini","requirements.txt");
        if(rust&&compilerLinks>0)o.recycleOnly=true;
        if(rust&&running.Any(p=>Regex.IsMatch(p,@"\\(rustc|cargo)\.exe$",RegexOptions.IgnoreCase))){
          guard="A Rust build may still be running. Scan when it has finished.";
        }
        bool vite=name==".vite"&&node&&Marker(path,"_metadata.json");
        if(dep||bundle||next||rust||vite||tests){
          o.eligible=true;
          o.rebuild=dep?"Reinstall from lockfile":tests?"Run pytest again":rust?"Rebuild with Cargo":"Rebuild with the project toolchain";
          o.evidence=dep?"Dependency index and parent lockfile":tests?"Python project with a tagged pytest cache":rust?"Cargo workspace, lockfile, build marker and incremental cache files":"Source project, lockfile and build markers";
          o.action="Check that the project is idle, then review the exact folder.";
        }
      }
      if(category=="Render files"){
        if(Fs.IsFolder(Fs.Join(parent,"src")))o.evidence="Nearby source folder. No final export verified.";
        if(name.EndsWith(".frames")){
          var stem=path.Substring(0,path.Length-7);
          string export=new[]{".mp4",".mkv",".mov",".webm"}.Select(ext=>stem+ext).FirstOrDefault(Fs.IsFile);
          if(export!=null){
            try{
              var retained=Fs.Identity(export,false,false);
              o.evidence="Matching "+Fs.Leaf(export)+(Epoch(retained.Write)>=o.changed?" was updated after the frames.":" predates some changes.")+" Playback and original inputs are unverified.";
              o.rebuild="Only if the project, settings and inputs are retained";
            }catch(IOException){}
          }
        }
      }
      if(category=="App versions"){
        string location=Fs.Parent(parent);
        var live=running.FirstOrDefault(p=>Fs.Within(p,parent));
        if(live!=null&&!active)o.evidence="Another version is running. Rollback needs are unknown.";
        o.group=Fs.Leaf(location);
      }
      if(category=="Generated output"&&Fs.IsFolder(Fs.Join(parent,"src")))o.evidence="Source directory present. Unique results may be stored here.";
      if(category=="Environments"&&Marker(parent,"requirements.txt","poetry.lock","uv.lock"))o.evidence="Dependency list present. Local changes unknown.";
      if(category=="App versions")o.action="Use the owning app’s uninstall or rollback controls.";
      if(category=="Packages"||category=="Test profiles"||category=="Checkouts")o.risk="Protected";
      if(o.npm){o.risk="Verify with npm";groups.Add(o);movable.Add(o);return;}
      if(active||(o.shared>0&&(!o.recycleOnly||o.shared>compilerLinks))||o.cloud>0||o.unknown>0||o.skipped>0||Critical(path)||!String.IsNullOrEmpty(guard)||String.IsNullOrEmpty(o.signature)||o.local<=0||path.Length>235){
        o.eligible=false;o.risk="Protected";
        o.action=active?"Close the running application first.":guard??(o.shared>0?"Hard links share this allocation.":o.skipped+o.unknown>0?"Incomplete measurement. Keep this item.":path.Length>235?"Review manually. This path exceeds the safe Shell limit.":category=="Render files"?"Check the final export and retain your project inputs.":category=="Checkouts"?"Use your version control tool to check unpublished changes.":category=="App versions"?"Use the app’s installer to manage versions.":"Keep this item. Safe removal is unconfirmed.");
      }
      if(o.eligible){
        o.estimate=o.local-(o.recycleOnly?retained:0);
        o.risk=o.recycleOnly?"Recycle only":"Check first";
        if(o.recycleOnly){
          o.evidence+=". Shared compiler metadata is excluded from potential savings";
          o.action="Recycle only when this project is idle. Outside links remain in place.";
          if(o.estimate<=0){o.eligible=false;o.estimate=0;o.risk="Protected";}
        }
      }
      groups.Add(o);if(o.eligible)movable.Add(o);
    }

    const int MaxReported=40;
    void Note(string path,string reason,Item item){
      s.skipped++;item.skipped++;
      if(s.exclusions.Count<MaxReported)s.exclusions.Add(reason+" · "+Short(path));
    }
    static string Short(string path){return path.Length<=480?path:"…"+path.Substring(path.Length-479);}
    void Progress(string path,bool force=false){
      if(!force&&clock.ElapsedMilliseconds-updated<Math.Max(400,clock.ElapsedMilliseconds/2000))return;
      if(quiet){
        if((!strict&&!mapCheck)||clock.ElapsedMilliseconds-updated<900)return;
        updated=clock.ElapsedMilliseconds;
        Console.WriteLine("::lab::"+json.Serialize(new{type="progress",text="Rechecking "+s.files.ToString("N0")+" files · "+Short(path)}));
        return;
      }
      updated=clock.ElapsedMilliseconds;
      var top=directories.Read().Where(f=>f.path.Length<=480).Take(5).Select(f=>new{path=f.path,local=f.local}).ToArray();
      var data=new{files=s.files,dirs=s.dirs,logical=s.logical,local=s.local,elapsed=updated,skipped=s.skipped,shared=s.shared,unknown=s.unknown,cloud=s.cloud,folders=top};
      Console.WriteLine("::lab::"+json.Serialize(new{type="progress",text=Short(path),data=data}));
    }
    long Allocation(string path,Fs.Entry e,uint volume,Item row){
      if(e.length<0||e.bytes<0){row.unknown++;s.unknown++;return 0;}
      bool identity=e.id!=0&&e.id!=-1;
      if(identity){
        HashSet<long>[] stripes;
        if(!byVolume.TryGetValue(volume,out stripes))byVolume.Add(volume,stripes=new HashSet<long>[256]);
        int slot=(int)(e.id&255);
        var ids=stripes[slot]??(stripes[slot]=new HashSet<long>());
        if(seen>=12000000){s.unknown++;row.unknown++;return 0;}
        if(!ids.Add(e.id)){s.shared++;row.shared++;return 0;}
        seen++;
      }else if(e.length>0){
        // No stable file ID. Do not promise reclaimable space on this volume.
        s.unknown++;row.unknown++;
      }
      if((e.attr&Fs.Special)!=0&&(e.attr&Fs.Reparse)==0){
        long n=Fs.Stored(path);
        if(n<0){s.unknown++;row.unknown++;return 0;}
        return n;
      }
      return e.bytes;
    }
    void File(Item row,string path,Fs.Entry e,uint volume,Signature active,bool managed){
      long length=Math.Max(0,e.length),write=Epoch(e.write);
      // Avoid building a record for every tiny file in a large scan.
      int flags=0;
      if(!quiet||mapCheck){
        if(!mapCheck&&e.bytes>=65536||activeImages.Contains(path)||(row.risks&19)!=19)
          flags=FileRisks(path,e.name,e.attr);
        row.risks|=flags;
      }
      s.files++;s.logical+=length;row.files++;row.logical+=length;
      row.changed=Math.Max(row.changed,write);
      if((e.attr&Fs.Cold)!=0){
        row.cloud+=length;s.cloud+=length;s.offline++;
        Note(path,"Cloud content left offline",row);
        return;
      }
      if((e.attr&Fs.Reparse)!=0){
        if(strict||!Fs.Resident(path)){s.redirected++;Note(path,"Link or unconfirmed cloud file",row);return;}
        managed=true;
      }
      long size=Allocation(path,e,volume,row);
      row.local+=size;s.local+=size;
      if(managed){
        s.managedFiles++;s.managedLocal+=size;
        if(active!=null)blocked="Contains cloud-managed data.";
      }
      if(active!=null){
        if(blocked==null&&(protectedFile.IsMatch(e.name)||credential.IsMatch(e.name)||personal.IsMatch(e.name)||
          (kind=="incremental"&&!compilerFile.IsMatch(e.name))||
          (kind==".pytest_cache"&&!testCacheFile.IsMatch(e.name))||
          (kind=="dist"&&Regex.IsMatch(e.name,@"\.(?:ts|tsv|csv|md|mdx|yaml|toml|log|ini|py|rb|sh|ps1)$",RegexOptions.IgnoreCase))||(e.attr&0x4004)!=0))
          blocked="Contains protected, encrypted or user-authored files.";
        // Cargo can link derived metadata into a second build directory. Never
        // claim these bytes or allow permanent removal of this selection.
        bool compilerMetadata=kind=="incremental"&&e.name=="metadata.rmeta";
        if(strict||compilerMetadata){
          if(strict&&(s.files%32==0))Progress(Fs.Parent(path));
          var test=Fs.Identity(path,false,strict);
          if((test.links!=1&&!compilerMetadata)||test.Id!=e.id||test.Size!=e.length||test.Write!=e.write||test.volume!=volume)
            throw new IOException("An item is linked, busy or changed. Scan again.");
          if(compilerMetadata){
            active.Links(test.links);
            if(test.links>1){compilerLinks++;retained+=size;}
          }
          if(strict)Remember(path,test);
        }
      }
      if(quiet)return;
      if(size<65536&&!large.Accepts(size))return;
      var cat=Category(e.name);
      var entry=new Item{path=path,local=size,logical=length,changed=write,files=1,category=cat,
        key=Key(volume,e.id),stamp=FileStamp(length,e.write),risks=(size<65536?FileRisks(path,e.name,e.attr):flags)|(managed?RedirectRisk:0)};
      large.Add(entry);
      if(size<65536)return;
      if(managed||active!=null||!(cat=="Installers"||cat=="Archives"||cat=="Media"))return;
      string original=null;
      var match=duplicate.Match(e.name);
      if(match.Success&&cat!="Media"&&size>0){
        string other=Fs.Join(Fs.Parent(path),match.Groups[1].Value+match.Groups[2].Value);
        if(Fs.IsFile(other)){
          try{
            var info=Fs.Identity(other,false,false);
            if(info.Size==length&&info.Id!=e.id&&info.links==1)original=other;
          }catch(IOException){}
        }
      }
      if(size<8388608&&original==null)return;
      var o=new Opportunity{path=path,files=1,logical=length,local=size,changed=write,key=entry.key,stamp=entry.stamp,risks=entry.risks,original=original,category=original!=null?"Possible duplicates":cat};
      if(original!=null)try{
        var found=Fs.Identity(path,false,false);
        if(found.links>1)o.shared=1;
        o.signature=Pair(path,found,original,Fs.Identity(original,false,false));
      }catch(IOException){}
      Assess(o,null);
    }
    static string Pair(string file,Fs.Info a,string other,Fs.Info b){
      using(var h=new Signature(file,a))using(var j=new Signature(other,b))
        return h.Close()+j.Close();
    }
    Item Walk(string path,int depth,Signature active,int relative,bool managed=false){
      string name=Fs.Leaf(path),parent=Fs.Parent(path);
      string category=FolderKind(name,parent);
      bool potential=!mapCheck&&!managed&&active==null&&category!=null&&Possible(name);
      bool collect=!mapCheck&&!managed&&active==null&&category!=null;
      var row=collect?new Opportunity():new Item();
      row.path=path;row.folder=true;row.category=category??"Folder";
      if(depth>=180||path.Length>31900){Note(path,"Depth or Windows path limit",row);return row;}
      if(name==".git"||name==".hg"||name==".svn")row.risks|=ProjectRisk;
      if(managed)row.risks|=RedirectRisk;
      if(sensitive.Contains(name)){row.risks|=PrivateRisk;s.privateAreas++;Note(path,"Private or system store excluded",row);return row;}
      if(active!=null&&credential.IsMatch(name))blocked="Contains private data or a nested checkout.";
      Signature own=null,seal=null;
      try{
        using(var h=Fs.Open(path,true,false)){
          Fs.Info data;
          if(h.IsInvalid||!Fs.GetFileInformationByHandle(h,out data)||(data.attr&(Fs.Cold|Fs.DirectoryBit))!=Fs.DirectoryBit||
              ((data.attr&Fs.Reparse)!=0&&(!managed||strict)))
            throw new IOException("Folder is unavailable or redirected.");
          row.dirs++;s.dirs++;row.changed=Epoch(data.Write);
          if(!quiet||mapCheck){
            row.key=Key(data.volume,data.Id);
            seal=new Signature(path,data);
            if((data.attr&4)!=0)row.risks|=SystemRisk;
          }
          if(managed)s.managedFolders++;
          if(potential){
            blocked=null;kind=name.ToLowerInvariant();compilerLinks=0;retained=0;
            active=own=new Signature(path,data);
            relative=0;
          }
          if(active!=null)active.Directory(data);

          Progress(path);
          foreach(var e in Fs.Entries(h)){
            if(++steps%2048==0)Progress(path);
            if(!quiet&&active==null&&category==null&&depth<12&&projects.Count<50000&&ProjectEntry(e.name)){
              row.category="Project";
              projects.Add(path);
            }
            if(active!=null)active.Add(e,relative);
            if(seal!=null)seal.Add(e,0);
            if((e.attr&(Fs.Cold|Fs.Reparse))!=0)row.risks|=RedirectRisk;
            string child=Fs.Join(path,e.name);
            if((e.attr&Fs.DirectoryBit)!=0){
              bool managedChild=managed;
              bool tag=(e.attr&Fs.Reparse)!=0,cold=(e.attr&Fs.Cold)!=0;
              if(cold||(tag&&(strict||!Fs.Resident(child)))){
                bool cloud=(e.attr&Fs.Cold)!=0;
                if(cloud)s.offline++;else s.redirected++;
                Note(child,cloud?"Offline folder":"Junction, link or managed folder",row);
              }else {
                if(tag)managedChild=true;
                if(managedChild&&active!=null)blocked="Contains cloud-managed data.";
                var childRow=Walk(child,depth+1,active,relative+1,managedChild);
                row.Add(childRow);
                if(seal!=null)seal.Child(childRow.stamp);
              }
            }else File(row,child,e,data.volume,active,managed);
          }
          if(seal!=null)row.stamp=seal.Close();
          if(strict)Remember(path,data);
          if(own!=null)((Opportunity)row).signature=own.Close();
        }
      }catch(IOException ex){
        if(strict)throw;
        s.denied++;Note(path,ex.Message,row);
      }finally{if(own!=null)own.Dispose();if(seal!=null)seal.Dispose();}
      if(!quiet&&(row.logical>0||row.local>0||depth==0||depth==1))directories.Add(new Item{
        path=row.path,category=row.category,key=row.key,stamp=row.stamp,risks=row.risks,logical=row.logical,local=row.local,cloud=row.cloud,shared=row.shared,skipped=row.skipped,unknown=row.unknown,files=row.files,dirs=row.dirs,folder=true,changed=row.changed
      });
      if(collect&&(quiet||row.local>=65536))Assess((Opportunity)row,potential?blocked:null);
      return row;
    }
    // Re-open just the selected item. We compare the stored object identity
    // and current metadata, including a digest of every measured descendant.
    // No suggested-cleanup heuristics, Git commands or reads of file contents.
    public Item ReadSelection(string path) {
      if(Fs.Normalize(path)!=path||path.Length<=3||Fs.Leaf(path).Length==0)
        throw new IOException("Choose one file or folder, not a drive.");
      bool managed;
      if(!Fs.CanMeasure(path,out managed))
        throw new IOException("The item moved, is offline or points elsewhere. Nothing was recycled.");
      if(Fs.Within(path,Fs.Join(path.Substring(0,3),"$Recycle.Bin")))
        throw new IOException("This item is already in the Windows Recycle Bin.");
      uint attr=Fs.Attr(path);
      if(attr==uint.MaxValue)throw new IOException("The item is no longer available.");
      quiet=true;mapCheck=true;
      Item row;
      if((attr&Fs.DirectoryBit)!=0){
        row=Walk(path,0,null,0,managed);
      }else{
        var data=Fs.MapIdentity(path);
        long bytes=Fs.Stored(path);
        row=new Item{path=path,files=1,logical=data.Size,local=Math.Max(0,bytes),changed=Epoch(data.Write),
          category=Category(Fs.Leaf(path)),key=Key(data.volume,data.Id),stamp=FileStamp(data.Size,data.Write),
          risks=FileRisks(path,Fs.Leaf(path),data.attr)|(managed?RedirectRisk:0),shared=data.links>1?1:0};
      }
      if(String.IsNullOrEmpty(row.key)||String.IsNullOrEmpty(row.stamp))
        throw new IOException("Windows could not verify the selected item. Nothing was recycled.");
      return row;
    }
    public string Measure(string[] paths) {
      if(paths==null||paths.Length<1||paths.Length>24)throw new IOException("Select between one and 24 folders.");
      foreach(string p in paths.Select(Fs.Normalize).OrderBy(p=>p.Length)){
        if(roots.Any(root=>Fs.Within(p,root))){s.overlaps++;continue;}
        roots.Add(p);
      }
      s.roots=roots.ToArray();
      s.at=Epoch(DateTime.UtcNow.ToFileTimeUtc());
      foreach(var root in roots){
        Progress(root,true);
        bool managed;
        if(!Fs.CanMeasure(root,out managed)){
          Note(root,"Missing, redirected or cloud-managed root",new Item());s.denied++;continue;
        }
        Walk(root,0,null,0,managed);
      }
      s.folders=directories.Read();s.largest=large.Read();
      // Prefer a concrete, independently reviewable group to a broad
      // "packages" or "checkouts" ancestor. Never count either path twice.
      var all=groups.Read().Concat(movable.Read()).Distinct()
        .OrderByDescending(o=>o.eligible||o.npm)
        .ThenByDescending(o=>o.category=="Dependencies"||o.category=="App versions"||o.category=="Render files"||o.category=="Compiler cache")
        .ThenByDescending(o=>o.path.Length);
      foreach(var o in all){
        for(string p=Fs.Parent(o.path);p.Length>3;p=Fs.Parent(p)){
          if(projects.Contains(p)){o.projectPath=p;o.group=Fs.Leaf(p);break;}
        }
        if(!s.opportunities.Any(p=>Fs.Within(o.path,p.path)||Fs.Within(p.path,o.path)))s.opportunities.Add(o);
      }
      s.opportunities=s.opportunities.OrderByDescending(o=>o.local).ToList();
      s.partial=s.skipped>0||s.unknown>0;
      s.elapsed=clock.ElapsedMilliseconds;
      s.omitted=Math.Max(0,s.dirs-s.folders.Count);
      Progress(roots.Last(),true);
      string answer=json.Serialize(s);
      // A large number of very long paths must not exhaust the SDK response.
      while(answer.Length>2200000&&s.folders.Count>48){
        int count=s.folders.Count/3;s.omitted+=count;
        s.folders.RemoveRange(s.folders.Count-count,count);
        answer=json.Serialize(s);
      }
      return answer;
    }

    public static bool Plain(string path){return Fs.Plain(Fs.Normalize(path));}
    public static long Free(string path){return Fs.Free(Fs.Normalize(path));}
    static bool NpmRoot(string path){
      if(!String.Equals(Fs.Leaf(path),"_cacache",StringComparison.OrdinalIgnoreCase)||
        !String.Equals(Fs.Leaf(Fs.Parent(path)),"npm-cache",StringComparison.OrdinalIgnoreCase))return false;
      string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      string standard=Fs.Join(Fs.Join(local,"npm-cache"),"_cacache");
      if(Critical(path)&&!String.Equals(path,standard,StringComparison.OrdinalIgnoreCase))return false;
      return Fs.IsFolder(Fs.Join(path,"content-v2"))&&Fs.IsFolder(Fs.Join(path,"index-v5"))&&Fs.Plain(path);
    }

    // The supported npm verifier can discard corrupt and orphaned cache entries.
    // Reject personal files, active temp files and unfamiliar cache layouts.
    public void CheckCache(string path,string signature,long size){
      strict=true;quiet=true;
      if(Fs.Normalize(path)!=path||!NpmRoot(path)||size<=0||path.Length>=216||signature==null)
        throw new IOException("Select the original local npm cache.");
      var snapshot=Walk(path,0,null,0) as Opportunity;
      if(snapshot==null||!snapshot.npm||snapshot.local!=size||signature!=snapshot.signature)
        throw new IOException("The cache is busy, changed, or contains unexpected data. Scan it again.");
      foreach(var entry in reviewed){
        if(entry.Key==path)continue;
        string rel=entry.Key.Substring(path.Length+1).Replace('\\','/');
        bool folder=(entry.Value.attr&Fs.DirectoryBit)!=0;
        if(!Regex.IsMatch(rel,folder?
          @"^(?:tmp|index-v5(?:/[0-9a-f]{2}){0,2}|content-v2(?:/sha(?:1|256|384|512)(?:/[0-9a-f]{2}){0,2})?)$":
          @"^(?:_lastverified|CACHEDIR\.TAG|index-v5/[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{60}|content-v2/sha(?:1|256|384|512)/[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{36,124})$"))
          throw new IOException("Active temporary files or unfamiliar cache layout. Nothing changed.");
      }
    }
    public string Verify(string path,string expected,string original,long measured,bool checkContents){
      strict=true;quiet=true;
      path=Fs.Normalize(path);
      if(!Fs.Plain(path)||Critical(path)||!String.Equals(new DriveInfo(path.Substring(0,3)).DriveFormat,"NTFS",StringComparison.OrdinalIgnoreCase))
        throw new IOException("Choose a local NTFS item outside protected or cloud locations.");
      if(path.Length>235||String.IsNullOrEmpty(expected)||measured<=0||running.Any(p=>Fs.Within(p,path)))
        throw new IOException("Review the path, size and active programs. Scan again.");
      if(Fs.IsFolder(path)){
        if(!Possible(Fs.Leaf(path)))throw new IOException("This folder requires manual review.");
        var o=Walk(path,0,null,0) as Opportunity;
        if(o==null||!o.eligible)throw new IOException(o==null?"Unknown folder.":o.action);
        if(o.estimate!=measured)throw new IOException("Allocation changed. Scan again.");
        RecycleOnly=o.recycleOnly;
        if(o.signature!=expected)throw new IOException("The file list, timestamps or project identity changed. Scan again.");
        return o.evidence;
      }
      var m=duplicate.Match(Fs.Leaf(path));
      if(!m.Success||String.IsNullOrEmpty(original)||!(archives.IsMatch(path)||installers.IsMatch(path))||
        original!=Fs.Join(Fs.Parent(path),m.Groups[1].Value+m.Groups[2].Value)||!Fs.Plain(original))
        throw new IOException("Only matching numbered archives or installers can be compared.");
      var a=Fs.Identity(path,false,true);var b=Fs.Identity(original,false,true);
      if(a.links!=1||b.links!=1||a.volume!=b.volume||a.Id==b.Id||a.Size!=b.Size||Pair(path,a,original,b)!=expected)
        throw new IOException("The original or the proposed duplicate changed.");
      if(!checkContents)throw new IOException("Approve the local byte comparison first.");
      using(var first=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read))
      using(var second=new FileStream(original,FileMode.Open,FileAccess.Read,FileShare.Read))
      using(var h=SHA256.Create()){
        if(!h.ComputeHash(first).SequenceEqual(h.ComputeHash(second)))
          throw new IOException("Contents differ. Both files were kept.");
      }
      Remember(path,a);
      return "Contents match. Original verified and retained";
    }
    public void DeleteReviewed(string path,string expected,string original,long measured){
      if(strict)throw new IOException("Use a new review for each target.");
      Verify(path,expected,original,measured,true);
      if(RecycleOnly)throw new IOException("Use the Recycle Bin for linked compiler metadata.");
      if(reviewed.Count==0||reviewed.Last().Key!=path)throw new IOException("Invalid review.");
      int done=0;
      try{
        foreach(var pair in reviewed){
          if(!Fs.Within(pair.Key,path))throw new IOException("Outside the reviewed target.");
          Fs.RemoveVerified(pair.Key,pair.Value);done++;
        }
      }catch(IOException e){
        throw new IOException(done+" items processed before stopping. "+e.Message+" Rescan this location.");
      }
    }
  }
}
