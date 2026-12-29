import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample,fixture,tool} from './gateway-support'
import {surface} from '../src/contracts/surface'
import {EventStore} from '../src/gateway/store'
import {DatabaseSync} from 'node:sqlite'
import {Router} from '../src/gateway/router'

test('Gateway rejects undeclared, open-ended, ambiguous and impure contracts',()=>{
 for(const item of [{handler:'run'},{name:'..'},{version:-1},{kind:'query'},{inputSchema:{type:'object',additionalProperties:true}},{handler:'append',sql:'no'},{source:'unknown'},{notify:[{topic:'snapshot'}]}]){
 assert.throws(()=>surface.parse({...sample,capabilities:sample.capabilities.map((c,i)=>!i?{...c,...item}:c)}))
 }
 assert.throws(()=>surface.parse({...sample,capabilities:[...sample.capabilities,sample.capabilities[0]]}))
})
test('authorized discovery follows stable IDs, changing the surface withdraws access and removed apps disappear',async t=>{
 const f=fixture();t.after(f.close)
 const r=f.client('cli',['summary']),router=f.router
 await assert.rejects(router.call(r,{op:'apps'}))
 router.register(r)
 assert.deepEqual(router.list(r)[0].capabilities.map(c=>c.name),['summary'])
 await assert.rejects(router.call(r,{op:'emit',app:f.app,name:'activity',input:tool}))
 const twin=f.install()
 r.grants.push(router.grant(twin,'summary'))
 await assert.rejects(router.call(r,{op:'query',app:'observatory',name:'summary'}),/Several/)
 f.install('New title',sample,f.app)
 assert.equal((await router.call(r,{op:'query',app:f.app,name:'summary'})).count,0)
 f.install('New title',{...sample,retentionDays:50},f.app)
 await assert.rejects(router.call(r,{op:'query',app:f.app,name:'summary'}))
 f.db.archive(twin,true)
 assert.equal(router.list(r).length,0)
})
test('one committed receipt, bounded replay, atomic failure, retention and scoped subscriptions',async t=>{
 const f=fixture();t.after(f.close)
 const r=f.client('cli',['summary','activity','changed','save','notes','events']),router=f.router
 router.register(r)
 const q={op:'emit',app:f.app,name:'activity',input:tool,meta:{id:'test1'}}
 assert.equal((await router.call(r,q)).duplicate,false)
 assert.equal((await router.call(r,q)).duplicate,true)
 await assert.rejects(router.call(r,{...q,input:{...tool,agent:'Build'}}))
 await assert.rejects(router.call(r,{...q,profile:'Work'}))
 await assert.rejects(router.call(r,{...q,input:{...tool,private:'forbidden'}}))
 await assert.rejects(router.call(r,{...q,input:{...tool,agent:'x'.repeat(540000)}}))
 await assert.rejects(router.call(r,{op:'batch',name:'activity',app:f.app,batch:[{input:tool},{input:{}}]}))
 assert.equal((await router.call(r,{op:'query',name:'summary',app:f.app})).count,1)
 const page=await router.call(r,{op:'subscribe',app:f.app,name:'changed'})
 assert.equal(page.items.length,1)
 assert.equal((await router.call(r,{op:'subscribe',app:f.app,name:'changed',cursor:page.cursor})).items.length,0)
 assert.equal(page.items[0].cause,'test1')
 assert.equal(page.items[0].data.source,'activity')
 const act={op:'invoke',name:'save',app:f.app,input:{label:'a',note:'one'},meta:{id:'one'}}
 await router.call(r,act)
 await router.call(r,{...act,input:{label:'a',note:'two'},meta:{id:'two'}})
 assert.equal((await router.call(r,act)).duplicate,true)
 assert.equal((await router.call(r,{op:'query',name:'notes',app:f.app})).items[0].data.note,'two')
 router.store.trim(f.app,2,2)
 assert.equal(router.store.size(f.app).rows,2)
 router.store.trim(f.app,2,2,Date.now()+3*86400000)
 assert.equal(router.store.size(f.app).rows,0)
 assert.equal(f.db.all('activity').filter(x=>x.title==='activity').length,0)
})
test('a concurrent revocation, expired approval or aborted review cannot authorize a write',async t=>{
 const f=fixture();t.after(f.close)
 const r=f.client();r.grants[1].mode='ask'
 const router=f.router
 router.register(r)
 router.review=async()=>{router.revoke(r.id);return 'always'}
 const q={op:'emit',app:f.app,name:'activity',input:tool}
 await assert.rejects(router.call(r,q))
 const next=f.client();next.grants[1].mode='ask';router.register(next)
 const ctrl=new AbortController()
 router.review=async()=>{ctrl.abort();return 'once'}
 await assert.rejects(router.call(next,q,ctrl.signal))
 next.expires=Date.now()-1
 await assert.rejects(router.call(next,q))
 assert.equal(router.store.size(f.app).rows,0)
})
test('simultaneous Work and Personal clients have disjoint service, policy, history and preview stores',async t=>{
 const a=fixture(),b=fixture('Work',JSON.stringify({background:true,gateway:{clients:['cli'],capabilities:['activity','summary'],collection:true}})),off=fixture('Work')
 t.after(a.close);t.after(b.close);t.after(off.close)
 const ra=a.client(),rb=b.client()
 a.router.register(ra);b.router.register(rb)
 assert.throws(()=>off.router.register(off.client()))
 assert.throws(()=>b.router.register(b.client('mcp')))
 assert.throws(()=>b.router.register(b.client('http')))
 assert.throws(()=>b.router.register(b.client('cli',['save'])))
 const write={op:'emit',app:a.app,name:'activity',input:tool}
 await a.router.call(ra,write)
 await assert.rejects(b.router.call(ra,write))
 await assert.rejects(b.router.call(rb,write))
 await assert.rejects(a.router.call(rb,{op:'apps'}))
 await b.router.call(rb,{...write,app:b.app,input:{...tool,tool:'Work tool'}})
 const preview=new Router(a.db,new EventStore(new DatabaseSync(':memory:')))
 preview.services.set(a.app,a.router.service(a.app))
 assert.equal(preview.owner(a.app,{op:'query',name:'summary'}).count,0)
 preview.store.db.close()
 assert.equal(a.router.owner(a.app,{op:'query',name:'events'}).items[0].data.tool,'Shell')
 assert.equal(b.router.owner(b.app,{op:'query',name:'events'}).items[0].data.tool,'Work tool')
 assert.equal(b.router.days(b.router.service(b.app)),7)
})

import {GatewayActivity} from '../src/gateway/activity'
test('delivery stays compact, interrupted hooks and queue pressure are actionable and recover without nagging',t=>{
 const f=fixture();t.after(f.close)
 const m=f.router.metrics(f.app)
 const one={enabled:true,installed:true,status:'Receiving',queued:0,dead:0,full:false}
 const activity=new GatewayActivity(f.router,()=>[one])
 const issues=()=>f.db.activity.current()
 m.delivered=1000;activity.update()
 m.delivered=1421;activity.update()
 assert.equal(issues().length,0)
 const rows=f.db.db.prepare("select * from timeline where stream='background'").all()
 assert.equal(rows.length,1)
 assert.match(String(rows[0].item),/1,421 delivered/)
 one.installed=false;activity.update()
 const issue=issues()[0]
 assert.equal(issue.appId,f.app)
 assert.equal(issue.action,'Review Gateway')
 assert.match(issue.title,/hooks need repair/)
 f.db.activity.change(issue.id,'dismissed')
 const resumed=new GatewayActivity(f.router,()=>[one])
 resumed.update()
 assert.equal(issues().length,0)
 one.installed=true;one.queued=215;resumed.update()
 assert.match(issues()[0].title,/delivery queue/)
 one.queued=0;resumed.update()
 assert.equal(issues().length,0)
 one.installed=false;resumed.update()
 assert.equal(issues().length,1)
 f.router.settings.enabled=false;resumed.update()
 assert.equal(issues().length,0)
})
