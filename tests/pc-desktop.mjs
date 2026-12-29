import { openFixture, importFixture } from './apps.mjs'
import { control } from './flagship.mjs'
import { until } from './electron.mjs'
import { archive } from '../src/core/build.ts'
import { mkdirSync, writeFileSync, statSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const d = await openFixture('pc-desktop')
const folder = join(d.root, 'builds Æ € 🐦')
const name = 'Folder meter'
const app = control(d, name)
try {
  for (let i = 0; i < 36; i++) {
    const path = join(folder, 'work ' + (i % 4), 'target', 'out')
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'file-' + i + '.custom'), Buffer.alloc(40000 + i, i))
  }
  const bytes = readdirSync(folder, { recursive: true })
    .map((k) => statSync(join(folder, k)))
    .filter((s) => s.isFile())
    .reduce((a, s) => a + s.size, 0)
  const source = {
    manifest: {
      name,
      sdkVersion: 2,
      description: 'Measure a selected directory.',
      capabilities: { required: ['pc.execute'] },
      pc: {
        operations: [
          {
            id: 'measure',
            purpose: 'Measure nested files in the selected folder',
            access: 'read',
            runtime: 'powershell',
            file: 'measure.ps1',
          },
        ],
      },
      checks: ['h1', 'button'],
    },
    css: 'body{padding:24px}',
    native: {
      'measure.ps1': `$total=0L
$files=0
foreach ($item in (Get-ChildItem -LiteralPath $LabInput.path -File -Recurse -Force)) {
 $files++
 $total += $item.Length
 if (($files % 10) -eq 0) { Write-LabProgress 0 "Counting" $files }
}
Write-LabResult @{bytes=$total;files=$files}`,
    },
    tsx: `function App(){
 const [state,show]=useState('Ready')
 const [progress,tick]=useState(0)
 const active=useRef<AbortController|null>(null)
 async function scan(child:boolean){
  show('Scanning');tick(0)
  const c=active.current=new AbortController()
  try{
   const r=await lab.pc.execute('measure',{path:child?${JSON.stringify(join(folder, 'work 0'))}:${JSON.stringify(folder)}},{signal:c.signal,onProgress:e=>{if(e.type==='progress')tick(t=>t+1)}})
   const result=r.data as {files:number;bytes:number}
   show(r.simulated?'Preview':result.files+' files, '+result.bytes+' bytes')
  }catch(e){show((e as LabError).code||String(e))}
 }
 return <div><h1>Folder meter</h1><button onClick={()=>scan(false)}>Measure</button><button onClick={()=>scan(true)}>Different folder</button><button onClick={()=>active.current?.abort()}>Stop</button><p>{state}</p><p>{progress} updates</p></div>
}`,
  }
  const file = join(d.root, 'meter.artifact.json')
  writeFileSync(file, archive(source))
  const id = await importFixture(d, name, true, file)
  await d.show(name, false)
  await app.wait('Ready')
  await app.press('Measure')
  const req = await app.review('pc.execute', 'deny')
  assert.ok(req.pc.sources['measure.ps1'].includes('Get-ChildItem'))
  assert.equal(JSON.parse(req.pc.parameters).path, folder)
  await app.wait('DENIED')
  await app.press('Measure')
  await app.review('pc.execute')
  await app.wait('36 files, ' + bytes + ' bytes')
  await app.wait('3 updates')
  assert.equal((await d.state()).grants.filter((g) => g.appId === id && g.pc).length, 1)
  await app.press('Measure')
  await until(async () => (await d.state()).pcAudit.filter((x) => x.outcome === 'Completed').length >= 2)
  await app.press('Different folder')
  const next = await app.review('pc.execute', 'once')
  assert.notEqual(req.action, next.action)
  await app.wait('9 files')
  await d.call('pcAccess', { id, enabled: false })
  assert.ok(!(await d.state()).grants.some((g) => g.appId === id && g.pc))
  await app.press('Measure')
  await app.wait('DENIED')
  assert.equal((await d.state()).approvals.length, 0)
  await d.call('pcAccess', { id, enabled: true })
  await app.press('Measure')
  await app.review('pc.execute')
  await app.wait('36 files, ' + bytes + ' bytes')
  await d.call('revoke', (await d.state()).grants.find((g) => g.appId === id && g.pc).id)
  await app.press('Measure')
  await app.review('pc.execute', 'deny')
  await app.wait('DENIED')
  console.log(
    'PASS Windows installed artifact. Recursive PowerShell, files 36, bytes ' +
      bytes +
      ', 3 streamed updates, denial, exact scope, new target review and revocation.',
  )
} catch (e) {
  console.error(
    'Observed',
    await app.run('document.body.innerText').catch(() => undefined),
    (await d.state()).pcAudit?.map((a) => a.outcome),
  )
  throw e
} finally {
  await d.app.close()
}
