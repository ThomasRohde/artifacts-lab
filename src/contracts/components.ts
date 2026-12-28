// Trusted, build-time examples. Compiled once for the gallery and type-checked with the same SDK as apps.
export type Component = {
  name: string
  group: string
  purpose: string
  sample: string
  topics: string
  setup?: string
}
const list: Component[] = []
function section(group: string) {
  return (name: string, purpose: string, sample: string, topics = '', setup?: string) =>
    list.push({ name, group, purpose, sample, topics: group + ' ' + name + ' ' + topics, setup })
}
const layout = section('Layout')
layout(
  'LabPage',
  'Responsive application page',
  '<LabPage title="Reading list" subtitle="Ideas worth coming back to"><p>Four articles saved for later.</p></LabPage>',
  'page home utility',
)
layout(
  'Panel',
  'Group related content and actions',
  '<UI.Panel title="Project notes"><p>Agree on a cover and collect the latest illustrations.</p></UI.Panel>',
  'card dashboard',
)
layout(
  'Sidebar',
  'Persistent navigation beside the workspace',
  '<UI.Sidebar title="Notebook" items={["Today","Bookmarks","Archive"]}/>',
  'navigation rail',
)
layout(
  'Toolbar',
  'Wrap controls on narrow screens',
  '<UI.Toolbar label="View options"><UI.Search/><UI.Filter items={["All notes","Pinned"]}/></UI.Toolbar>',
  'tools actions',
)
layout(
  'Navigation',
  'Horizontal section links',
  '<UI.Navigation items={["Home","Reports","Settings"]}/>',
  'links menu',
)
layout(
  'Tabs',
  'Switch sections with the arrow keys',
  '<UI.Tabs items={["Day","Week"]} panels={{Day:"Today’s plan",Week:"Five upcoming meetings"}}/>',
  'navigation',
)
layout(
  'Split',
  'Resize with the pointer or arrow keys',
  '<UI.Split initial={38} first={<UI.Sidebar items={["Inbox","Saved"]}/>}><UI.Panel title="Inbox">Drag the divider to adjust the reading pane.</UI.Panel></UI.Split>',
  'split view pane resizable',
)
layout(
  'CommandPalette',
  'Search and run commands',
  '<><UI.CommandPalette shortcut={false} actions={[{id:"today",label:"Jump to today",onSelect:()=>set("Today")},{id:"all",label:"Show all notes",onSelect:()=>set("All notes")}]}/><p>{view}</p></>',
  'search commands keyboard',
  'const [view,set]=useState("Choose a command")',
)
const data = section('Data')
data(
  'DataGrid',
  'Search, sort and edit a paged table',
  '<UI.DataGrid rows={rows} label="Projects" pageSize={3} columns={[{key:"project",label:"Project",editable:true},{key:"tasks",label:"Tasks",align:"right"}]} onEdit={(row,field,value)=>set(rows.map(r=>r===row?{...r,[field]:value}:r))}/>',
  'table records filter spreadsheet editable',
  'const [rows,set]=useState([{project:"Atlas",tasks:18},{project:"Field notes",tasks:7},{project:"Studio",tasks:24},{project:"Weekly review",tasks:6}])',
)
data(
  'Table',
  'Simple table with sortable headings',
  '<UI.Table rows={[{Item:"Ticket",Price:74},{Item:"Lunch",Price:18}]} label="Expenses"/>',
  'data list',
)
data(
  'Tree',
  'Browse hierarchical records',
  '<UI.Tree items={[{id:"trip",label:"Travel",children:[{id:"a",label:"Tickets"},{id:"b",label:"Itinerary"}]}]}/>',
  'folders hierarchy',
)
data(
  'Search',
  'Clearable search field',
  '<><UI.Search value={query} onChange={set}/><p>{["Willow","Rose","Heather"].filter(n=>n.toLowerCase().includes(query.toLowerCase())).join(", ")}</p></>',
  'query',
  'const [query,set]=useState("")',
)
data(
  'Filter',
  'Restrict a view to one option',
  '<UI.Filter label="Status" items={["All records","Open","Closed"]}/>',
  'select dropdown',
)
data(
  'Pagination',
  'One-based page controls',
  '<UI.Pagination page={page} total={84} size={12} onChange={set}/>',
  'page records',
  'const [page,set]=useState(1)',
)
data(
  'Form',
  'Validate and edit a record',
  '<><UI.Form fields={[{label:"Project",key:"name",required:true},{label:"Deadline",key:"due",type:"date"}]} initial={{name:"Atlas"}} onSave={row=>set(JSON.stringify(row))}/><small>{saved}</small></>',
  'edit forms record input',
  'const [saved,set]=useState("")',
)
data(
  'DateTime',
  'Native date or time picker',
  '<UI.DateTime label="Reminder" type="datetime-local"/>',
  'calendar schedule',
)
const visual = section('Visualization')
visual(
  'Chart',
  'Line, area, bar or sparkline with accessible values',
  '<UI.Chart kind="area" label="Orders" points={[{label:"Mon",value:36},{label:"Tue",value:41},{label:"Wed",value:30},{label:"Thu",value:49},{label:"Fri",value:60}]}/>',
  'graph chart trends history dashboard usage spending plot',
)
visual(
  'Gauge',
  'Percent ring',
  '<UI.Gauge value={67} label="Remaining"/>',
  'ring progress percent usage quota dashboard',
)
visual(
  'Metric',
  'Summary value and optional note',
  '<UI.Metric title="Sessions" value={71} note="Last 30 days"/>',
  'dashboard number quota score metric statistics analytics',
)
visual(
  'Heatmap',
  'Activity by date, with gaps for missing data',
  '<UI.Heatmap points={Array.from({length:140},(_,i)=>({label:"Day "+(i+1),value:i%13?i*11%19:null}))}/>',
  'usage activity calendar days',
)
visual(
  'Timeline',
  'A sequence of events with times and details',
  '<UI.Timeline items={[{title:"Editorial review",at:"09:30",detail:"Discuss the initial sketches"},{title:"Client call",at:"11:00"}]}/>',
  'schedule activity history',
)
const ai = section('Intelligence')
ai(
  'Conversation',
  'Render user messages and streaming Markdown',
  '<UI.Conversation messages={[{role:"User",text:"What is due today?"},{role:"Assistant",text:"Send the **revised draft** by 16:00."}]}/>',
  'chat assistant',
)
ai(
  'Composer',
  'Enter to send, Shift+Enter for a line break',
  '<><UI.Composer placeholder="Write a local draft…" onSend={v=>set(v)}/><small>{draft}</small></>',
  'prompt message chat input',
  'const [draft,set]=useState("")',
)
ai(
  'Attachments',
  'List and remove selected files',
  '<UI.Attachments names={files} onRemove={i=>set(files.filter((_,k)=>k!==i))}/>',
  'file upload images',
  'const [files,set]=useState(["Proposal.pdf","Plan.xlsx"])',
)
ai(
  'RoutePicker',
  'Choose an explicit model and billing route',
  '<UI.RoutePicker routes={[{id:"example",agent:"Assistant",provider:"Example",model:"Standard",identity:"Personal",billing:"Included"}]}/>',
  'models runtime ai account billing',
)
ai(
  'TaskActivity',
  'Show task steps and allow cancellation',
  '<UI.TaskActivity state={stopped?"Cancelled":"Preparing"} steps={[{title:"Collect sources",state:"Complete"},{title:"Read notes",state:stopped?"Stopped":"In progress"}]} progress={stopped?undefined:60} onCancel={stopped?undefined:()=>set(true)}/>',
  'agent progress cancel',
  'const [stopped,set]=useState(false)',
)
ai(
  'Result',
  'Inspect nested records and arrays',
  '<UI.Result value={{supplier:"Acorn Press",currency:"DKK",total:480,invoice:{terms:"Net 30",reference:"AP-438"}}}/>',
  'structured output json',
)
const links = section('Connections')
links(
  'ConnectButton',
  'Select a Lab account and recover from failure',
  '<UI.ConnectButton label="Connect calendar" capability="calendar.events.read" onReady={account=>set(account.name)}/>',
  'connect account service',
  'const [,set]=useState("")',
)
links(
  'AccountPicker',
  'Choose an available account',
  '<UI.AccountPicker accounts={[{id:"one",name:"Team calendar",account:"Example"},{id:"two",name:"Old calendar",connected:false,issue:"Sign-in expired"}]}/>',
  'login connect',
)
links(
  'Availability',
  'Explain availability and the next step',
  '<UI.Availability name="Calendar" available={false} recovery="Choose an account or import a calendar."/>',
  'connection policy recovery',
)
links(
  'PermissionRequest',
  'Explain a sensitive operation before requesting it',
  '<UI.PermissionRequest action="Review" detail={detail} onRequest={()=>set("Ready for host review")}/>',
  'permission approval request',
  'const [detail,set]=useState("Read the selected file")',
)
const docs = section('Documents')
docs(
  'Markdown',
  'Render GFM without active HTML or remote images',
  '<UI.Markdown text={"## Field notes\\n\\n**Next steps**\\n\\n- Review the draft\\n- Share the findings"}/>',
  'document chat streaming text',
)
docs(
  'Code',
  'Highlighted code or editable text',
  '<><UI.Code value={code} rows={4} onChange={set}/><UI.Code value={code} language="typescript"/></>',
  'code editor viewer',
  'const [code,set]=useState("const total = 16 + 4")',
)
docs(
  'DocumentPreview',
  'Preview text, Markdown, tables or a PDF page image',
  '<UI.DocumentPreview name="Notes.md" format="md" text={"**Workshop**\\n\\nA conversation about accessible design."}/>',
  'documents media file pdf page',
)
docs(
  'Image',
  'Local images with zoom and fit',
  '<UI.Image alt="Blue sky over the water" src={canvas.toDataURL()}/>',
  'image photo media',
  'const canvas=document.createElement("canvas");const ctx=canvas.getContext("2d")!;ctx.fillStyle="#a5dff2";ctx.fillRect(0,0,300,150);ctx.fillStyle="#ffbf3b";ctx.beginPath();ctx.arc(218,60,29,0,Math.PI*2);ctx.fill();ctx.fillStyle="#315aa7";ctx.fillRect(0,82,300,68)',
)
docs(
  'Audio',
  'Native controls for local recordings',
  '<UI.Audio src={clip} label="Test tone"/>',
  'audio media wav',
  'const bytes=new Uint8Array(4044);const head=atob("UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAAA=");for(let n=0;n<44;n++)bytes[n]=head.charCodeAt(n);for(let n=0;n<4000;n++)bytes[n+44]=128+18*Math.sin(n*.3456)*Math.sin(n*Math.PI/4000);const clip="data:audio/wav;base64,"+btoa(String.fromCharCode(...bytes))',
)
const auto = section('Automation')
auto(
  'ScheduleEditor',
  'Set a trigger and missed-run handling',
  '<UI.ScheduleEditor value={{type:"daily",at:"07:30",weekdays:true}} types={["daily","interval","manual"]}/>',
  'schedule trigger background',
)
auto(
  'StepEditor',
  'Add, review and reorder workflow steps',
  '<UI.StepEditor operations={["settings.get","data.set","notifications.show"]} steps={[{id:"step1",capability:"settings.get",input:{key:"mode"}}]}/>',
  'workflow automation builder',
)
auto(
  'RunHistory',
  'Inspect workflow results',
  '<UI.RunHistory runs={[{id:"a",trigger:"Daily",at:Date.now(),state:"Completed"},{id:"b",trigger:"Manual",at:Date.now()-86400000,state:"Interrupted"}]}/>',
  'status history',
)
const general = section('Interaction')
general(
  'Dialog',
  'Native modal with focus management',
  '<><button onClick={()=>set(true)}>Details</button><UI.Dialog title="Details" open={open} onClose={()=>set(false)}>Press Escape to close.</UI.Dialog></>',
  'dialog popup',
  'const [open,set]=useState(false)',
)
general(
  'ContextMenu',
  'Open by click, keyboard or right-click',
  '<><UI.ContextMenu items={[{id:"pin",label:"Pin to top",onSelect:()=>set("Pinned")},{id:"unpin",label:"Unpin",onSelect:()=>set("Unpinned")}]}/><small>{status}</small></>',
  'menu actions',
  'const [status,set]=useState("")',
)
general(
  'Notice',
  'In-app notification with optional action',
  '<UI.Notice title="Review needed" detail="Check the destination before sending." kind="warning"/>',
  'notification alert',
)
general(
  'Toast',
  'Temporary message with undo',
  '<><button onClick={()=>set(true)}>Archive note</button>{hidden&&<UI.Toast message="Note archived" onUndo={()=>set(false)} onClose={()=>set(false)}/>}</>',
  'undo toast',
  'const [hidden,set]=useState(false)',
)
general(
  'Loading',
  'Progress or waiting indicator',
  '<UI.Loading label="Reading…" value={54}/>',
  'progress loading',
)
general(
  'Empty',
  'Helpful empty state',
  '<UI.Empty title="No documents" detail="Choose a file to start reading."/>',
  'empty state',
)
general(
  'ErrorState',
  'Display the error and recovery guidance',
  '<UI.ErrorState error={{message:"Calendar unavailable",recovery:"Check your sign-in."}}/>',
  'error retry recovery',
)
general(
  'Confirm',
  'Ask before a consequential action',
  '<><UI.Confirm label="Remove" title="Remove this note?" detail="This affects the current collection." destructive onConfirm={()=>set("Removed")}/><small>{status}</small></>',
  'confirmation delete',
  'const [status,set]=useState("")',
)
export const components = list
export const componentSource = (c: Component) =>
  'function App(){\n' + (c.setup ? '  ' + c.setup + '\n' : '') + '  return ' + c.sample + '\n}'
