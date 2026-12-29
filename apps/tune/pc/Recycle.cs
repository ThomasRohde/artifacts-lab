// IFileOperation requests one precise Shell item. Deny a permanent fallback.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace Tune {
  [ComImport,Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ShellItem {
    void BindToHandler(IntPtr a,ref Guid b,ref Guid c,out IntPtr d);
    void GetParent(out ShellItem p);
    void GetDisplayName(uint kind,[MarshalAs(UnmanagedType.LPWStr)]out string value);
    void GetAttributes(uint flags,out uint result);
    void Compare(ShellItem other,uint flags,out int order);
  }
  [ComImport,Guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface FileOperation {
    void Advise(IntPtr sink,out uint id);
    void Unadvise(uint id);
    void SetOperationFlags(uint flags);
    void SetProgressMessage(IntPtr msg);
    void SetProgressDialog(IntPtr value);
    void SetProperties(IntPtr value);
    void SetOwnerWindow(IntPtr parent);
    void ApplyPropertiesToItem(IntPtr item);
    void ApplyPropertiesToItems(IntPtr items);
    void RenameItem(IntPtr i,IntPtr n,IntPtr p);
    void RenameItems(IntPtr i,IntPtr n);
    void MoveItem(IntPtr i,IntPtr d,IntPtr n,IntPtr p);
    void MoveItems(IntPtr i,IntPtr d);
    void CopyItem(IntPtr i,IntPtr d,IntPtr n,IntPtr p);
    void CopyItems(IntPtr i,IntPtr d);
    void DeleteItem(ShellItem item, Progress sink);
    void DeleteItems(IntPtr items);
    void NewItem(IntPtr dir,uint attr,IntPtr name,IntPtr template,IntPtr p);
    void PerformOperations();
    void GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)]out bool value);
  }
  [ComVisible(true),Guid("04b0f1a7-9490-44bc-96e1-4296a31252e2"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface Progress {
    [PreserveSig]int StartOperations();
    [PreserveSig]int FinishOperations(int hr);
    [PreserveSig]int PreRenameItem(uint flags,IntPtr i,IntPtr n);
    [PreserveSig]int PostRenameItem(uint flags,IntPtr i,IntPtr n,int hr,IntPtr created);
    [PreserveSig]int PreMoveItem(uint flags,IntPtr i,IntPtr dir,IntPtr name);
    [PreserveSig]int PostMoveItem(uint flags,IntPtr i,IntPtr dir,IntPtr name,int hr,IntPtr created);
    [PreserveSig]int PreCopyItem(uint flags,IntPtr i,IntPtr dir,IntPtr name);
    [PreserveSig]int PostCopyItem(uint flags,IntPtr i,IntPtr dir,IntPtr name,int hr,IntPtr created);
    [PreserveSig]int PreDeleteItem(uint flags,ShellItem item);
    [PreserveSig]int PostDeleteItem(uint flags,ShellItem item,int hr,ShellItem created);
    [PreserveSig]int PreNewItem(uint flags,IntPtr dir,IntPtr name);
    [PreserveSig]int PostNewItem(uint flags,IntPtr dir,IntPtr name,IntPtr template,uint attrs,int hr,IntPtr created);
    [PreserveSig]int UpdateProgress(uint total,uint completed);
    [PreserveSig]int ResetTimer();
    [PreserveSig]int PauseTimer();
    [PreserveSig]int ResumeTimer();
  }
  [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
  public sealed class Disposal : Progress {
    const int Abort=unchecked((int)0x800704c7);

    readonly string target,identity;
    readonly bool manual;
    bool started,finished;
    string token;
    int result=Abort;
    uint observed;
    Disposal(string path,string fingerprint,bool fromMap){target=path;identity=fingerprint;manual=fromMap;}
    public int StartOperations(){return 0;}
    public int FinishOperations(int hr){return 0;}
    public int PreRenameItem(uint f,IntPtr i,IntPtr n){return Abort;}
    public int PostRenameItem(uint f,IntPtr i,IntPtr n,int h,IntPtr c){return 0;}
    public int PreMoveItem(uint f,IntPtr i,IntPtr d,IntPtr n){return Abort;}
    public int PostMoveItem(uint f,IntPtr i,IntPtr d,IntPtr n,int h,IntPtr c){return 0;}
    public int PreCopyItem(uint f,IntPtr i,IntPtr d,IntPtr n){return Abort;}
    public int PostCopyItem(uint f,IntPtr i,IntPtr d,IntPtr n,int h,IntPtr c){return 0;}
    static string PathOf(ShellItem i){string path;i.GetDisplayName(0x80058000,out path);return path;}
    public int PreDeleteItem(uint flags,ShellItem item){
      observed=flags;
      try{
        if(started||!String.Equals(PathOf(item),target,StringComparison.OrdinalIgnoreCase))return Abort;
        if((flags&0x80)==0)return Abort;
        if(manual?MapKey(target)!=identity:(!Fs.Plain(target)||Key(target)!=identity))return Abort;
        started=true;
        return 0;
      }catch{return Abort;}
    }
    public int PostDeleteItem(uint flags,ShellItem item,int hr,ShellItem created){
      finished=true;result=hr;
      if(created!=null)try{
        string recycled=PathOf(created);
        if(Key(recycled)==identity)token=Fs.Leaf(recycled);
      }catch{}
      return 0;
    }
    public int PreNewItem(uint f,IntPtr d,IntPtr n){return Abort;}
    public int PostNewItem(uint f,IntPtr d,IntPtr n,IntPtr t,uint a,int h,IntPtr c){return 0;}
    public int UpdateProgress(uint t,uint c){return 0;}
    public int ResetTimer(){return 0;}
    public int PauseTimer(){return 0;}
    public int ResumeTimer(){return 0;}
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,PreserveSig=false)]
    static extern void SHCreateItemFromParsingName(string path,IntPtr context,ref Guid guid,[MarshalAs(UnmanagedType.Interface)]out ShellItem item);
    static string MapKey(string path){
      var info=Fs.MapIdentity(path);
      return info.volume.ToString("X8")+info.Id.ToString("X16");
    }
    public static string Key(string path){
      var info=Fs.Identity(path,Fs.IsFolder(path),false);
      return info.volume.ToString("X8")+info.Id.ToString("X16");
    }
    public static long Free(string path){return Fs.Free(Fs.Normalize(path));}
    public static bool EmptyDestination(string path){
      var p=Fs.Normalize(path);
      bool managed;
      return p==path&&p.Length>3&&Fs.CanMeasure(Fs.Parent(p),out managed)&&Fs.Attr(p)==uint.MaxValue;
    }
    public static string Recycle(string path,string identity){
      return MoveToBin(path,identity,false);
    }
    public static string RecycleSelection(string path,string identity){
      return MoveToBin(path,identity,true);
    }
    static string MoveToBin(string path,string identity,bool fromMap){
      if(Fs.Normalize(path)!=path||path.Length<=3||(fromMap?MapKey(path)!=identity:(!Fs.Plain(path)||Key(path)!=identity)))
        throw new IOException("Target changed. Scan again.");
      if(new DriveInfo(path.Substring(0,3)).DriveType!=DriveType.Fixed)
        throw new IOException("No supported Recycle Bin on this volume.");
      var sink=new Disposal(path,identity,fromMap);
      var op=(FileOperation)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("3ad05575-8857-4850-9277-11b85bdb8e09")));
      var iid=typeof(ShellItem).GUID;
      ShellItem item;
      SHCreateItemFromParsingName(path,IntPtr.Zero,ref iid,out item);
      try{
        // Silent, no connected files, no error UI, stop on first failure.
        // On ordinary removals request recycle and retain Windows' final
        // warning when a permanent fallback is proposed. Never retry as delete.
        op.SetOperationFlags(0x00102414u|0x00084040u);
        op.DeleteItem(item,sink);
        op.PerformOperations();
        bool aborted;op.GetAnyOperationsAborted(out aborted);
        if(aborted||!sink.started||!sink.finished||sink.result<0||Fs.Attr(path)!=uint.MaxValue)
          throw new IOException("Windows did not confirm the requested action (0x"+sink.result.ToString("X")+", flags 0x"+sink.observed.ToString("X")+").");

        return sink.token??"";
      }finally{Marshal.FinalReleaseComObject(item);Marshal.FinalReleaseComObject(op);}
    }
  }
}
