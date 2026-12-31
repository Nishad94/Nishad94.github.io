import {stations,trace,bridge,findings,decisions} from "./case.js";
import {District,sites,canWalk} from "./district.js";
import {startGame,gameMilestone,endGame,reportMilestones} from "../assets/game-bridge.js";
import {nightShiftMilestones,nightShiftCrewFeatures} from "./milestones.js";

const $=id=>document.getElementById(id), panel=$("panel"), body=$("body");
const district=new District($("world")), held=new Set(), player={x:0,z:8,walk:0};
const found=new Set(), contacts=new Map();
let active=false, solved=false, near=null, route=[], last=0, crew={}, selects=[], travelGoal=null;
// Insights: one run per shift. Hooks sit on state transitions only (update() runs every frame).
const GAME="night-shift", reached=new Set(), feature=id=>gameMilestone(GAME,id);
let tracked=false, began=false, dispatching=false, reportOpen=false, followUp=false;
function progress(){try{reportMilestones(GAME,reached,nightShiftMilestones({shiftStarted:active,investigating:began,exhibits:found.size,handovers:contacts.size,reportOpen,solved,followUp},{exhibitsTotal:findings.length,handoversTotal:stations.length}))}catch{}}
function newRun(){if(tracked&&!solved)return false;tracked=true;reached.clear();began=dispatching=reportOpen=followUp=false;startGame(GAME,{mode:"case-001",resumed:false});return true}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function button(text,fn,cls="choice"){const b=el("button",text,cls);b.onclick=fn;body.append(b);return b}
function show(k,title){held.clear();route=[];travelGoal=null;$("kicker").textContent=k;$("heading").textContent=title;body.replaceChildren();if(!panel.open)panel.showModal();panel.scrollTop=0}
function close(){panel.close();held.clear()}
function para(t){body.append(el("p",t))}
function note(title,text){const n=el("div",undefined,"note");n.append(el("small",title),el("div",text));body.append(n)}
function select(label,opts,initial=""){const l=el("label",label),s=el("select");l.append(s);for(const [i,o] of opts.entries()){const item=el("option",o);item.value=String(i);s.append(item)}s.value=initial;body.append(l);return s}
function setup(){
 show("SHIFT ROSTER","Assemble your crew");
 para("You lead incident command. Add up to three specialists. A local human takes the controls for their interview. An unstaffed desk leaves its handover on file.");
 const inputs=stations.map(s=>select(s.role,["Scripted bot","Local human","Unstaffed"],"0"));
 button("Start shift",()=>{crew=Object.fromEntries(stations.map((s,i)=>[s.id,Number(inputs[i].value)]));start()},"primary");
}
function start(){
 // The run starts only once a shift is confirmed: dismissing the roster keeps the solved case's run ended.
 const again=tracked;if(newRun()&&again)feature("new-shift");
 for(const s of sites.filter(s=>s.kind==="person")){s.unstaffed=crew[s.id]===2;const st=stations.find(st=>st.id===s.id);s.name=s.unstaffed?st.role+" · desk handover":st.person+" · "+st.role}
 found.clear();contacts.clear();solved=false;player.x=0;player.z=8;player.walk=0;active=true;district.close=innerWidth<700;
 document.body.classList.remove("lobby");$("cover").hidden=true;$("hud").hidden=false;$("field").hidden=false;
 show("DISPATCH  /  02:14 UTC","Where is settlement P-047?");dispatching=true;
 para("A merchant’s payout is missing. Across the incident, $2M in settlements per minute awaits reconciliation. Trace one payment from origin to ledger, then return to the command bridge.");
 note("FIELD GUIDE","Start at any lit marker. Walk with WASD or the arrows, hold Shift to run, and press E to inspect. On touch, use the pad. You can also tap a marker or choose a destination in your notebook to walk there.");
 para("Your crew shares its findings. Take as long as you like. You can revisit every place.");
 progress();nightShiftCrewFeatures(crew).forEach(feature);
 button("Begin investigation",()=>{began=true;progress();close()},"primary");update();
}
function update(){
 $("count").textContent=found.size;
 $("mission").textContent=solved?"Resolved · debrief available at HQ":found.size===4?"Return to the command bridge":found.size+"/4 exhibits · "+contacts.size+"/3 handovers";
 $("action").disabled=!near;$("action").textContent=near?"E · "+near.name:"Approach a lit marker";
}
const probes={
 pay:["Check Payments service uptime","A healthy process can still miss one business event. What could you trace for this merchant?","Join settlement P-047 to its outbox and relay receipt"],
 log:["Read average broker CPU","The cluster average looks normal. It won’t tell you whether E47 exists in partition 7.","Fetch p7[881] and inspect the Finance group position"],
 db:["Check total ledger row count","Rows are arriving. A total can hide one missing posting. What would uniquely identify this settlement?","Look up E47 in postings, pending items and the transaction audit"],
 trace:["Inspect the newest worker heartbeat","Worker 20 is alive. You need to reconstruct what its predecessor did between fetch and restart.","Correlate E47, the offset commit, DB outcome and restart"]
};
function collect(s){
 if(found.has(s.id))return exhibit(s);
 show("INVESTIGATION",s.title);para("You have access to this station. Choose what to inspect.");
 const [broad,hint,target]=probes[s.id];
 const narrow=()=>button(target,()=>exhibit(s));
 if(s.id==="db"||s.id==="pay")narrow();
 button(broad,e=>{e.currentTarget.disabled=true;feature("broad-probe");note("Observation",hint)});
 if(s.id!=="db"&&s.id!=="pay")narrow();
}
function exhibit(s){
 show("FIELD EVIDENCE",s.title);body.append(el("pre",s.raw));note("What the source establishes",s.fact);
 found.add(s.id);progress();update();button("Back to district",close,"primary");
}
function interview(s){
 const mode=crew[s.id];show(s.role.toUpperCase(),mode===2?"Desk handover":s.person+"’s shift");
 if(mode===1){para("Pass the controls to the "+s.role+". Read your private handover, then choose a finding to brief the commander on.");
 button("Open my role brief",()=>{feature("local-human-brief");show("LOCAL PLAYER  /  "+s.role.toUpperCase(),"Brief the commander");para(s.reply);para(s.answer);
 button("Share the primary lead",()=>answer(s,s.reply));button("Share the caveat",()=>answer(s,s.answer))});return}
 if(mode===2){answer(s,s.reply+" "+s.answer);return}
 para("Choose a question for the "+s.role+".");
 button(s.question,()=>answer(s,s.reply));button(s.follow,()=>answer(s,s.answer));
}
function answer(s,txt){
 contacts.set(s.id,[...new Set([...(contacts.get(s.id)||[]),txt])]);progress();show(s.role.toUpperCase(),crew[s.id]===2?"Written handover":s.person+"’s briefing");para(txt);update();
 button("Inspect "+s.device,()=>{close();go(sites.find(v=>v.kind==="device"&&v.id===s.id))});
 button("Back to district",close);
}
function interact(s=near){if(!s||!active||panel.open)return;
 if(s.kind==="bridge")return report();if(s.id===trace.id)return collect(trace);
 const st=stations.find(b=>b.id===s.id);if(s.kind==="person")interview(st);else collect(st)
}
function report(){
 if(solved)return debrief();
 show("COMMAND BRIDGE","File the incident report");
 if(found.size<4||contacts.size<3){
 para("The incident commander needs a brief from each team and a record of the four exhibits to authorize a replay.");
 note("Still needed",[...stations.filter(s=>!contacts.has(s.id)).map(s=>s.role+" handover"),...findings.filter(s=>!found.has(s.id)).map(s=>s.title)].join(" · "));
 button("Open notebook",notebook);return}
 reportOpen=true;progress();
 para("Choose a diagnosis, the evidence supporting it, a recovery action, and a business-level check.");
 selects=decisions.map(d=>select(d.label,["Choose…",...d.choices],"0"));const feedback=el("div");feedback.setAttribute("aria-live","polite");body.append(feedback);
 button("Submit incident report",()=>{feedback.replaceChildren();
 const miss=decisions.findIndex((d,i)=>Number(selects[i].value)!==d.right+1);
 if(miss!==-1){feature("report-misdiagnosis");feedback.append(el("p",decisions[miss].label+" "+decisions[miss].feedback,"response"));selects[miss].focus();return}
 solved=true;progress();endGame(GAME,"complete");update();debrief()},"primary");
}
function debrief(){
 show("INCIDENT RESOLVED","The green dashboard");
 para("At 02:13:02 Finance advanced to offset 882. Its ledger write for E47 rolled back two seconds later. The replacement worker resumed exactly where the group told it to.");
 note("Why zero lag was true","The group had caught up to the log. Its offset could never prove the merchant had been paid.");
 note("Recovery","Pause consumption, repair the write/commit ordering, and replay the affected range. Use a unique event ID and atomically record deduplication with the ledger posting. Reconcile every affected settlement.");
 note("Interview follow-up","Imagine the database commit succeeded and the worker died just before committing its offset. What would the replacement see? Which invariant stops a second payout?");
 button("Reveal follow-up reasoning",e=>{e.currentTarget.disabled=true;followUp=true;progress();note("Reverse the failure window","The replacement reads E47 again. A uniqueness check in the same database transaction as the posting makes duplicate delivery a harmless retry.")});
 button("Return to district",close);button("Start a new shift",setup);
}
function notebook(){
 feature("notebook-opened");
 show("INCIDENT COMMAND","Field notebook");
 if(!found.size)para("No exhibits yet. Choose a destination below to walk there.");
 findings.filter(s=>found.has(s.id)).forEach(s=>note(s.title,s.raw));
 for(const [id,lines] of contacts)note(stations.find(s=>s.id===id).role,lines.join(" "));
 body.append(el("h3","District directory"));
 sites.forEach(s=>button(s.name,()=>{close();go(s)}));
}
function go(s){
 // Search the walkable grid so a tap never takes the player through a building.
 const sx=Math.round(player.x),sz=Math.round(player.z), key=(x,z)=>x+","+z;
 const queue=[[sx,sz]],prev=new Map([[key(sx,sz),null]]);
 for(let i=0;i<queue.length;i++){
 const [x,z]=queue[i];
 if(Math.hypot(x-s.x,z-s.z)<1.2){let k=key(x,z);const path=[];
 while(prev.get(k)!==null){path.push(k.split(",").map(Number));k=prev.get(k)}
 route=path.reverse();travelGoal=s;return}
 for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,nz=z+dz,k=key(nx,nz);
 if(!prev.has(k)&&canWalk(nx,nz)){prev.set(k,key(x,z));queue.push([nx,nz])}}
 }
}
function move(dx,dz){
 if(canWalk(player.x+dx,player.z))player.x+=dx;
 if(canWalk(player.x,player.z+dz))player.z+=dz;
 player.walk+=Math.hypot(dx,dz)*3.8;
}
function frame(ms){
 const dt=Math.min(.06,(ms-last)/1000);last=ms;
 if(active&&!panel.open){
 const x=Number(held.has("right"))-Number(held.has("left")),z=Number(held.has("down"))-Number(held.has("up"));
 if(x||z){route=[];travelGoal=null;const speed=(held.has("run")?10:6)*dt/Math.hypot(x,z);move((x*.86+z*.51)*speed,(-x*.51+z*.86)*speed)}
 else if(route.length){const [tx,tz]=route[0],dx=tx-player.x,dz=tz-player.z,len=Math.hypot(dx,dz),step=Math.min(8*dt,len);
 if(len<.03)route.shift();else move(dx/len*step,dz/len*step)}
 near=sites.reduce((a,s)=>Math.hypot(s.x-player.x,s.z-player.z)<(a?Math.hypot(a.x-player.x,a.z-player.z):2.55)?s:a,null);
 if(travelGoal&&!route.length){const target=travelGoal;travelGoal=null;if(Math.hypot(target.x-player.x,target.z-player.z)<2.55)interact(target)}
 update();
 }
 district.draw(player,active,near,found,ms/1000,dt);requestAnimationFrame(frame);
}
const keys={w:"up",arrowup:"up",s:"down",arrowdown:"down",a:"left",arrowleft:"left",d:"right",arrowright:"right",shift:"run"};
document.addEventListener("keydown",e=>{if(!active||panel.open||e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key.toLowerCase();
 if(keys[k]){held.add(keys[k]);e.preventDefault()}else if(!e.repeat&&k==="e")interact();else if(!e.repeat&&k==="n")notebook()});
document.addEventListener("keyup",e=>held.delete(keys[e.key.toLowerCase()]));window.addEventListener("blur",()=>held.clear());
for(const b of document.querySelectorAll("[data-dir]")){b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);held.add(b.dataset.dir)};b.onlostpointercapture=()=>held.delete(b.dataset.dir)}
$("world").onclick=e=>{if(!active||panel.open)return;const h=district.hit.find(v=>Math.abs(e.clientX-v.px)<Math.max(v.w/2,16)&&Math.abs(e.clientY-v.py)<20);if(h){go(h.s);feature("tap-to-walk")}};
$("setup").onclick=setup;$("action").onclick=()=>interact();$("book").onclick=notebook;$("camera").onclick=()=>{district.close=!district.close;feature("camera-toggled")};$("close").onclick=close;
// Dismissing the dispatch (×, Esc or Begin) starts the investigation, so later steps never skip it.
panel.addEventListener("close",()=>{if(!dispatching)return;dispatching=false;if(active&&!began){began=true;progress()}});
document.body.classList.add("lobby");requestAnimationFrame(frame);
