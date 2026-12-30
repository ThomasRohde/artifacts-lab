// Guard tests run the same PowerShell orchestration against fixed route and
// proxy inputs. A stub replaces ALL radio, ICMP, DNS and HTTPS implementations.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopPc, nativeSource } from './pc-fixture.mjs'
test('Network consent and Work policy constrain actual operation names and destination choices', async (t) => {
  const app = nativeSource('apps/tune')
  const op = app.manifest.pc.operations.find((x) => x.id === 'network-check')
  assert.equal(op.alwaysReview, true)
  assert.equal(op.inputSchema.additionalProperties, false)
  assert.deepEqual(op.inputSchema.properties.service.enum, ['github', 'learn'])
  const f = desktopPc('Work')
  t.after(f.close)
  const v = f.view(f.install(app))
  await assert.rejects(
    v.request('pc.execute', { operation: 'network-check', parameters: { service: 'github' } }),
    (e) => ['DENIED', 'POLICY'].includes(e.code),
  )
  assert.equal(f.broker.approvals().length, 0)
})
test('PowerShell path gate · offline, split, unknown, virtual, proxy, changed route, Ethernet and IPv6 with zero test traffic', async (t) => {
  const modes = {
    offline: 'offline',
    split: 'tunnel',
    unknown: 'unknown',
    virtual: 'tunnel',
    proxy: 'proxy',
    changed: 'changed',
    multiple: 'multiple',
    ethernet: '',
    ipv6: '',
  }
  const s = nativeSource('apps/tune')
  const op = s.manifest.pc.operations.find((x) => x.id === 'network-check')
  op.inputSchema.properties.fixture = { type: 'string', enum: Object.keys(modes) }
  op.inputSchema.required.push('fixture')
  const before = s.native['read-path.ps1']
  s.native['read-path.ps1'] = before
    .replace('[Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()', '@()')
    .replace(
      /function Get-Source \{[^]*?function Get-LinkType/,
      `
function Get-Source {return 'AC'}
function Get-Load {return 20}
function Test-Proxy { if($LabInput.fixture -eq 'proxy'){return 'Configured'} return 'Direct' }
function Get-LinkType`,
    )
  s.native['network-check.ps1'] =
    `
$script:queries=0
function Get-NetRoute{
 $script:queries++
 $mode=$LabInput.fixture
 if($mode -eq 'unknown'){throw 'no permission'}
 if($mode -eq 'offline'){return}
 if($mode -ne 'ipv6'){
  [pscustomobject]@{DestinationPrefix='0.0.0.0/0';InterfaceIndex=5;InterfaceMetric=4;RouteMetric=30;NextHop=if($mode -eq 'changed' -and $script:queries -gt 1){'192.0.2.2'}else{'192.0.2.1'}}
 }
 if($mode -eq 'split'){[pscustomobject]@{DestinationPrefix='128.0.0.0/1';InterfaceIndex=4;NextHop='192.0.2.7'}}
 if($mode -in 'multiple','ipv6'){[pscustomobject]@{DestinationPrefix='::/0';InterfaceIndex=if($mode -eq 'multiple'){7}else{5};NextHop='2001:db8::1'}}
}
function Get-NetAdapter{
 [pscustomobject]@{InterfaceIndex=5;ifIndex=5;InterfaceGuid='00000000-0000-0000-0000-000000000033';NdisPhysicalMedium=14;MediaConnectionState=1;HardwareInterface=$true;Virtual=$LabInput.fixture -eq 'virtual';Name='PRIVATE'}
}
function Get-NetConnectionProfile { @{Name='NETWORK_SECRET'} }
function Get-DnsClientServerAddress { [pscustomobject]@{ServerAddresses=@('192.0.2.33')} }
` + s.native['network-check.ps1']
  s.native['PathCheck.cs'] = `
namespace Tune {
 public static class PathCheck {
  public static int[] Router(string address){return new int[]{1,2,3,4,5};}
  public static object Check(string key, bool v4,bool v6){return new {key=key,v4=v4,v6=v6};}
 }
}`
  const script = s.native['network-check.ps1'] + s.native['read-path.ps1'] + s.native['PathCheck.cs']
  assert.doesNotMatch(
    script,
    /WinHttp|WebRequest|GetHostAddresses|NetworkInterface\]::|Get-ItemProperty|System.Net|\.Send\(|:\/\//,
  )
  for (const name of [
    'Get-NetAdapter',
    'Get-NetRoute',
    'Get-NetConnectionProfile',
    'Get-DnsClientServerAddress',
  ])
    assert.ok(script.includes('function ' + name))
  const f = desktopPc()
  t.after(f.close)
  const view = f.view(f.install(s))
  await assert.rejects(
    f.run(view, 'network-check', { service: 'internal.example', fixture: 'ethernet' }),
  )
  await assert.rejects(
    f.run(view, 'network-check', { service: 'github', fixture: 'ethernet', url: 'example.org' }),
  )
  await assert.rejects(f.run(view, 'network-check', { service: 'github', fixture: 'ethernet' }, 'deny'))
  for (const [fixture, reason] of Object.entries(modes)) {
    const { data } = await f.run(view, 'network-check', { service: 'github', fixture })
    assert.equal(data.reason, reason, fixture)
    assert.doesNotMatch(JSON.stringify(data), /NETWORK_SECRET|PRIVATE|192\.0\.2|2001:db8/)
    if (reason) {
      assert.deepEqual(data.gateway, [])
      assert.equal(data.reference, null)
      assert.equal(data.target, null)
    } else {
      assert.equal(data.target.key, 'github')
      assert.equal(data.reference.key, 'reference')
      assert.equal(data.target.v6, fixture === 'ipv6')
      assert.equal(data.target.v4, fixture !== 'ipv6')
      assert.equal(data.kind, 'Ethernet')
      assert.equal(data.gateway.length, 5)
    }
  }
})
