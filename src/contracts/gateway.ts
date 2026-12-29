import {define as cap, type Options} from './definition'
import {obj,empty,int,s,one,many,record,bool,nothing} from './schema'
const name=s(48,1),app=s(100,1)
const local:Options={generic:true,offline:true,simulation:true,fixture:{},implementations:['Local Gateway'],scope:'This application’s service'}
const send=obj({name,'input?':record,'id?':s(100,1),'version?':int(1,9999),'correlation?':s(100,1)})
export const gatewayContracts=[
 cap('gateway.query','Read app service','Run a named query in this app’s own service.',obj({name,'input?':record,'version?':int(1,9999)}),record,{name:'summary',input:{}},local),
 cap('gateway.action','Run a local action','Write through this app’s declared service. Reuse an ID only when retrying the same request.',send,record,{name:'addNote',input:{text:'First note'}},{...local,effect:'local'}),
 cap('gateway.emit','Record an event','Submit one event to this application’s own incoming stream.',send,record,{name:'test.finished',input:{passed:true}},{...local,effect:'local'}),
 cap('gateway.publish','Publish a change','Send a declared outgoing event to approved subscribers.',send,record,{name:'updated',input:{count:1}},{...local,effect:'local'}),
 cap('gateway.inspect','Check integrations','View collection state, retention and repository health for this app.',empty,record,{},local),
 cap('gateway.history','Read a private stream','Page through this app’s records, newest first. Filter by time, repository, session or tool.',obj({name,'input?':record}),record,{name:'test.finished',input:{limit:50}},local),
 cap('gateway.configure','Manage collection','Open a trusted Lab review to connect, test, pause or remove this app’s repository, manage retention, export or erase records.',obj({command:one('connect','test','pause','resume','repair','remove','exclude','retention','clear','export'),'name?':name,'agent?':one('Codex','Claude Code','Copilot','Antigravity'),'repository?':app,'days?':int(1,365),'tools?':many(s(90),40),'session?':s(64),'sequence?':int(1),'before?':int(1),'files?':bool,'deleteHistory?':bool}),record,{command:'connect',name:'development.event'},{...local,effect:'local',restricted:true,fixture:{simulated:true}}),
 cap('gateway.discover','Find programmable apps','Discover shared capabilities available for a separate access request.',empty,many(obj({id:app,name:s(80),capabilities:many(obj({name,kind:s(16),version:int(1),title:s(100)}),48)}),100),{},{policy:'sharing',restricted:true,simulation:true,fixture:[]}),
 cap('gateway.consume','Use another app','Request an approved query, resource or outgoing event stream from an installed application.',obj({provider:app,name,version:int(1,9999),op:one('query','resource','subscribe'),'input?':record,'cursor?':int()}),record,{provider:'example',op:'query',name:'summary',version:1},{...local,policy:'sharing',access:'review',fixture:{items:[],cursor:0,simulated:true}}),
 cap('gateway.unfollow','Stop following an app','Remove a live subscription from this window. Saved access stays in Connections.',obj({provider:app,name}),nothing,{provider:'example',name:'updated'},{...local,generic:false,effect:'local',fixture:null}),
 cap('gateway.invoke','Send to another app','Run a particular action or send an event with explicit permission.',obj({provider:app,name,version:int(1,9999),op:one('invoke','emit'),input:record,'id?':app}),record,{provider:'example',op:'emit',name:'test.finished',version:1,input:{passed:true}},{...local,access:'review',policy:'sharing',effect:'external'}),
 cap('gateway.resetPreview','Clear test events','Reset the isolated integration sandbox.',empty,nothing,{},{effect:'local',simulation:true,fixture:null})
]
