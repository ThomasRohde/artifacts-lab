// CI diagnostics for Windows speech. In-memory output, synthetic text, no audio playback.
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
const original = readFileSync('src/core/speech.ts','utf8').split('const program = `')[1].split('`')[0]
const input = Buffer.from('Notes, one plus one. <break/>').toString('base64')
const env = {SystemRoot:process.env.SystemRoot, TEMP:process.env.TEMP, TMP:process.env.TMP}
const bin = join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
const paths = keys=>Object.fromEntries(keys.split(' ').map(k=>[k,process.env[k]]))
const user = paths('USERPROFILE APPDATA LOCALAPPDATA HOMEDRIVE HOMEPATH')
const system = paths('windir PATH ProgramData ProgramFiles CommonProgramFiles SystemDrive ComSpec')
const markers = ['[void]','$s=[System.Speech','$text=', '$s.SetOutputToWaveStream', '$s.Speak','$s.SetOutputToNull','[Console]::Out.Write','$s.Dispose()', '$buffer.Dispose()']
const instrument = s => s.split('\n').map(line=>{
 const i = markers.findIndex(prefix=>line.trimStart().startsWith(prefix))
 return i<0?line:`[Console]::Error.WriteLine('S${i}')\n`+line
}).join('\n')
function probe(label, {extra={},cmd=original,cwd,mode=[],raw=false,limit=22000}={}){
 return new Promise(resolve=>{
  const started=Date.now(),traces=[],ms=()=>Date.now()-started
  let size=0,prefix='',log=''
  const child=spawn(bin,['-NoLogo','-NoProfile','-NonInteractive',...mode,'-Command',raw?cmd:instrument(cmd)],{
    windowsHide:true,env:{...env,...extra},cwd,timeout:limit,stdio:['pipe','pipe',raw?'ignore':'pipe']})
  child.stdin.on('error',()=>{})
  child.stderr?.on('data',data=>{
    log+=data.toString()
    for(const chunk of data.toString().match(/S[0-8]/g)??[])traces.push(chunk+':'+ms())
  })
  child.stdout.on('data',data=>{size+=data.length; if(!prefix)prefix=data.toString('ascii',0,4)})
  child.on('close',(code,signal)=>{
    const ok=code===0&&size>12000&&prefix==='UklG'
    console.log('SPEECH',label,ms(),code,signal,size,'markers',traces.join(' '),'errors',log.length,'pass',ok)
    resolve(ok)
  })
  child.stdin.end(input)
 })
}
console.log('Stages',markers.join(', '))
const cold = await probe('coldStart',{raw:true,limit:20000})
const traced = await probe('trace',{limit:20000})
const repeat = await probe('repeat',{raw:true,limit:20000})
if(!cold||!traced||!repeat)process.exitCode=1
