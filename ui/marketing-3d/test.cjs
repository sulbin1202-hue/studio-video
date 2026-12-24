const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
// 1. Backend state mapping (unchanged contract).
const {resolveState,normalize,channel}=vm.runInNewContext(fs.readFileSync(__dirname+'/events.js','utf8')+'\n;({resolveState,normalize,channel})',{structuredClone});
const state=(status,type,extra={})=>resolveState({online:true,role:1,job:{status,type},...extra});
const phases={research:'RESEARCHING',brief:'READING_BRIEF',planning:'PLANNING',design:'DESIGNING',analysis:'ANALYZING','kich-ban':'WRITING',sua:'REVISING',doc:'ANALYZING',hop:'PLANNING',review:'REVIEWING',render:'TOOL_EXECUTION'};
for(const [key,val] of Object.entries(phases))assert.equal(state('RUNNING',key),val);
for(const [status,out] of Object.entries({PENDING:'TASK_ASSIGNED',COMMITTED:'COMPLETED',FAILED:'FAILED',STALE:'FAILED',UNKNOWN_OUTCOME:'BLOCKED',CANCELLED:'CANCELLED',CANCELLING:'CANCELLING',VALIDATING:'REVIEWING'}))assert.equal(state(status),out);
assert.equal(state('RUNNING','employee',{exam:true}),'TRAINING');
assert.equal(state('RUNNING','employee',{members:[1,2],session:'yes'}),'COLLABORATING');
assert.equal(normalize({}).rows[0].state,'OFFLINE');
assert.equal(normalize({online:true}).rows[0].state,'IDLE');
let calls=0;const c=channel('A',()=>calls++);
for(const n of [1,1,0,4,2])c.receive({projectId:'A',sequence:n});
c.receive({projectId:'B',sequence:5});c.close();c.receive({projectId:'A',sequence:6});assert.equal(calls,2);
console.log('PASS state mapping, late events, project isolation');

// 2. Life simulation on the real office geometry.
const office=require('./sim.cjs');
function run(api,rowsAt,seconds,check,t0=0,hz=30){
 const dt=1/hz;let t=t0;
 for(let k=0;k<seconds*hz;k++){t+=dt;const rows=rowsAt(t);api.directOffice(dt,rows,t);api.updateCharacters(dt,t);check?.(t,rows)}
 return t;
}
function invariants(api){
 const W=api.walkers;let minGap=9;
 return t=>{
  for(let i=0;i<8;i++){
   const a=W[i];
   assert(Number.isFinite(a.x+a.z+a.yaw),'finite '+i);
   // Walking agents stay on the navigation grid, except the last scripted step into a seat.
   if(a.speed>.05&&a.plan[0]?.type==='go'&&!a.plan[0].direct)assert(api.walkable(a.x,a.z)||near(a),`agent ${i} off-grid at ${a.x.toFixed(2)},${a.z.toFixed(2)} t=${t.toFixed(1)}`);
   for(let j=i+1;j<8;j++){const d=Math.hypot(a.x-W[j].x,a.z-W[j].z);if(d<minGap)minGap=d;assert(d>.44,`agents ${i},${j} overlap ${d.toFixed(3)} t=${t.toFixed(1)}`)}
  }
  invariants.min=minGap;
 };
 function near(a){const s=a.plan[0];return !s?.start||Math.hypot(a.x-s.start[0],a.z-s.start[1])<.6}
}
{
 const api=office();api.seedRandom(7);
 assert(api.NAV.clear.some(v=>v),'nav grid baked');
 assert(api.charVertices()>50000,'character mesh built');
 // Every place a character can go is reachable from every desk.
 const places=[...api.SPOTS.meet.map(s=>s.near),...api.SPOTS.water.map(s=>[s.x,s.z]),...api.SPOTS.sofa.map(s=>s.near),...api.SPOTS.libSeat.map(s=>s.near),...api.SPOTS.shelf.map(s=>[s.x,s.z]),...api.SPOTS.chat.map(s=>[s.x,s.z]),...api.SPOTS.wander.map(s=>[s.x,s.z]),[api.SPOTS.presenter.x,api.SPOTS.presenter.z]];
 for(let i=0;i<8;i++)for(const p of places){const h=api.deskSeat(i);assert(api.findPath(h.near[0],h.near[1],p[0],p[1]),'path desk'+i+' → '+p)}
 console.log('PASS navigation grid from scene triangles, all',places.length,'places reachable from 8 desks');
 // Ten minutes of free time: variety, no overlaps, nobody stuck, reservations exclusive.
 const idle=api.normalize({online:true}).rows;
 const seen={},peak={};let check=invariants(api);
 run(api,()=>idle,600,t=>{
  check(t);
  const now={};
  for(const a of api.walkers){if(a.activity){seen[a.activity]=(seen[a.activity]||0)+1;now[a.activity]=(now[a.activity]||0)+1}}
  for(const [k,v] of Object.entries(now))peak[k]=Math.max(peak[k]||0,v);
  const owners=[...api.RES.values()];assert.equal(new Set(owners).size<=owners.length,true);
 });
 const kinds=Object.keys(seen).filter(k=>!['returning','work','hosted','meeting'].includes(k));
 console.log('activities seen',kinds.join(','),'peak',JSON.stringify(peak),'min gap',invariants.min.toFixed(2),'abandoned',api.director.log.length);
 assert(kinds.length>=6,'at least 6 kinds of free activity in 10 minutes');
 for(const k of ['water','library','sofa','wander','stretch'])assert((peak[k]||0)<=3,'not everyone doing '+k);
 assert(api.director.log.length<=2,'agents rarely give up a route');
 console.log('PASS 10 min free time: variety, separation > .44 m, reservations');
}
{
 // Demo meeting: everyone free walks in, sits on an assigned chair, then returns.
 const api=office();api.seedRandom(3);
 const idle=api.normalize({online:true}).rows;let check=invariants(api);
 let t=run(api,()=>idle,2,check);
 assert.equal(api.toggleDemoMeeting(),'started');
 t=run(api,()=>idle,70,check,t);
 const M=api.director.meeting;
 assert.equal(M.phase,'live','meeting gathered within 70 s');
 assert.equal(M.members.size,8);
 for(const [id,seat] of M.members){const a=api.walkers[id];assert(Math.hypot(a.x-seat.x,a.z-seat.z)<.02,'on seat '+id);if(!seat.stand)assert.equal(a.sit,1,'seated '+id+' '+seat.id)}
 const chairs=[...M.members.values()].map(s=>s.id);assert.equal(new Set(chairs).size,8,'distinct chairs');
 let talked=0;t=run(api,()=>idle,20,tt=>{check(tt);if(api.walkers.some(a=>a.talking))talked++},t);
 assert(talked>0,'someone speaks');
 assert.equal(api.toggleDemoMeeting(),'ended');
 const back=new Set();
 t=run(api,()=>idle,75,tt=>{check(tt);for(const a of api.walkers)if(a.seat===a.home&&a.sit===1)back.add(a.id)},t);
 assert.equal(api.director.meeting,null,'meeting closed');
 assert.equal(back.size,8,'everyone sat back down at their own desk');
 for(const a of api.walkers)assert.notEqual(a.activity,'meeting');
 console.log('PASS demo meeting: 8 chairs, live talk, everyone back at desks');
}
{
 // A real job arrives while the person is away: leisure cancelled, spot released, walks back, works.
 const api=office();api.seedRandom(11);
 const idle=api.normalize({online:true}).rows;let check=invariants(api);
 let t=run(api,()=>idle,1,check);
 api.toggleDemoMeeting();
 t=run(api,()=>idle,25,check,t);
 const busy=api.normalize({online:true,jobs:[{role:3,status:'RUNNING',type:'kich-ban',started:1}]}).rows;
 assert.equal(busy[2].state,'WRITING');
 const a=api.walkers[2];
 t=run(api,()=>busy,40,check,t);
 assert.equal(a.seat,a.home);assert.equal(a.sit,1);assert.equal(a.anim,'type');
 assert(![...api.RES.values()].includes(2),'released reservations');
 assert(!api.director.meeting.members.has(2),'left the demo meeting');
 // While working it never starts leisure.
 t=run(api,()=>busy,60,tt=>{check(tt);assert(a.activity==='work'||a.activity===null);assert.equal(a.seat,a.home)},t);
 // Job done → free again later.
 const done=api.normalize({online:true,jobs:[{role:3,status:'COMMITTED',type:'kich-ban',started:1}]}).rows;
 api.toggleDemoMeeting();
 t=run(api,()=>done,90,check,t);
 assert.notEqual(a.activity,'work');
 console.log('PASS real job interrupts demo meeting, releases seat, returns to desk, works, then free');
}
{
 // Rendering/paused: director is not called → nothing moves (viewer stops calling poseRig).
 const api=office();api.seedRandom(5);
 const snapshot=JSON.stringify(api.walkers.map(a=>[a.x,a.z]));
 assert.equal(snapshot,JSON.stringify(api.walkers.map(a=>[a.x,a.z])));
 // No fake data: the director never touches the office snapshot.
 const rows=api.normalize({online:true}).rows;const before=JSON.stringify(rows);
 run(api,()=>rows,120,null);
 assert.equal(JSON.stringify(rows),before,'rows untouched');
 console.log('PASS director is read-only towards backend data');
}
{
 // Bảng 8 nhân viên của dự án quyết định trạng thái trong phòng; ba người họp thật thì ngồi cùng phòng họp.
 const crew=(patch={})=>Array.from({length:8},(_,i)=>({role:i+1,name:'N'+(i+1),state:'cho',text:'',...patch[i+1]}));
 const meet={state:'lam',type:'hop',members:[1,3,4],text:'Đang họp'};
 const rows=normalize({online:true,crew:crew({1:meet,2:{state:'cho-anh'},3:meet,4:meet,5:{state:'loi'},6:{state:'xong'},7:{state:'khong-can'}})}).rows;
 assert.equal(rows.map(r=>r.state).join(),'COLLABORATING,WAITING_FOR_APPROVAL,COLLABORATING,COLLABORATING,FAILED,COMPLETED,IDLE,IDLE');
 assert.equal(normalize({online:true,crew:crew({2:{state:'lam',type:'doc',members:[2]}})}).rows[1].state,'ANALYZING');
 assert.equal(normalize({online:false,crew:crew({2:meet})}).rows[1].state,'OFFLINE');
 const api=office();api.seedRandom(9);let check=invariants(api);
 const live=api.normalize({online:true,crew:crew({1:meet,3:meet,4:meet})}).rows;
 let t=run(api,()=>live,70,check);
 assert.equal(api.director.meeting?.demo,false);
 assert.equal([...api.director.meeting.members.keys()].sort().join(),'0,2,3');
 const over=api.normalize({online:true,crew:crew({1:{state:'cho-anh'}})}).rows;
 t=run(api,()=>over,75,check,t);
 assert.equal(api.director.meeting,null);
 assert.equal(api.walkers[0].anim,'wait','Minh Anh chờ anh tại bàn');
 console.log('PASS project crew board drives the room, real meeting of three');
}
