// H7-ANIM-01 · Office life director. VISUAL ONLY: it reads office.rows (backend state) and moves
// characters. It never creates tasks, jobs, logs, results or costs, and never calls the host.
// Backend state always wins: any non-free state cancels leisure/demo activity for that person.
const FREE_STATES=new Set(['IDLE','OFFLINE','COMPLETED','CANCELLED']);
const WORK_ANIM={WRITING:'type',REVISING:'type',TRAINING:'type',TOOL_EXECUTION:'slowType',DESIGNING:'mouse',
 RESEARCHING:'readScreen',ANALYZING:'readScreen',READING_BRIEF:'readScreen',REVIEWING:'readScreen',PLANNING:'write',
 TASK_ASSIGNED:'attention',WAITING_FOR_APPROVAL:'wait',BLOCKED:'blocked',FAILED:'sad',CANCELLING:'attention',COLLABORATING:'talkSeated'};
const REST_ANIMS=['relax','lookAround','phone','think','relax','type'];
let rand=Math.random;
function seedRandom(seed){let s=seed>>>0;rand=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
function makeAgent(i){
 const h=deskSeat(i);
 return {id:i,x:h.x,z:h.z,yaw:0,speed:0,dist:0,route:null,sit:1,seatH:h.h,seat:h,home:h,seatKey:'desk',plan:[],
  anim:'relax',animT:0,look:null,talking:false,nod:0,nodStart:0,bubble:'',activity:null,next:3+i*2.3,
  blinkAt:1+i*.7,blinkStart:-9,earAt:2+i,earStart:-9,wait:0,state:'IDLE',group:null,lastActivity:'',manual:false};
}
const walkers=seats.map((_,i)=>makeAgent(i));
const RES=new Map();
const director={time:0,lastStart:{},meeting:null,groups:new Set(),log:[]};
function reserve(a,id){if(RES.has(id)&&RES.get(id)!==a.id)return false;RES.set(id,a.id);return true}
function releaseAll(a){for(const [k,v] of [...RES])if(v===a.id)RES.delete(k)}
function atHome(a){return a.seat===a.home&&a.sit>=1&&!a.plan.length}
// ---------- Plan building ----------
function leaveSteps(a){
 if(a.sit<=0)return [];
 const s=[{type:'stand'}];
 if(a.seat?.near)s.push({type:'go',to:a.seat.near,direct:true});
 return s;
}
function seatSteps(seat){
 if(seat.stand)return [{type:'go',to:[seat.x,seat.z]},{type:'face',yaw:seat.yaw}];
 const near=nearestClear(seat.near[0],seat.near[1])||seat.near;
 return [{type:'go',to:near},{type:'go',to:seat.step,direct:true},{type:'face',yaw:seat.yaw},{type:'sit',seat}];
}
function homeSteps(a){
 if(a.seat===a.home&&a.sit>=1)return [];
 if(a.seat===a.home&&a.sit>0)return [{type:'sit',seat:a.home}];
 return [...leaveSteps(a),...seatSteps(a.home)];
}
function finish(a,t){if(a.group){const g=a.group;g.members=g.members.filter(m=>m!==a)}a.activity=null;a.group=null;a.bubble='';a.look=null;a.talking=false;releaseAll(a);a.next=t+4+rand()*11}
// Cancel whatever the character is doing and walk back to the desk on a valid path.
function cancelAgent(a,t,goHome=true){
 if(a.group){const g=a.group;g.members=g.members.filter(m=>m!==a);if(g.members.length<2)g.done=true;a.group=null}
 const M=director.meeting;
 if(M&&M.members.has(a.id)){M.members.delete(a.id);if(M.presenter===a.id)M.presenter=null}
 for(const b of walkers)if(b.host===a&&b!==a){b.host=null}
 releaseAll(a);a.talking=false;a.look=null;a.bubble='';a.route=null;a.host=null;
 // Finish any half-done sit/stand by standing up from where we are.
 a.plan=goHome?homeSteps(a):[];
 if(a.sit>0&&a.sit<1&&goHome&&a.seat!==a.home)a.plan=[{type:'stand'},...seatSteps(a.home)];
 a.activity=goHome?'returning':null;
}
// ---------- Step execution ----------
function runPlan(a,dt,t){
 const s=a.plan[0];
 if(!s){a.speed=0;return}
 if(s.t0==null)s.t0=t;
 switch(s.type){
  case 'go':{
   if(!s.ready){
    s.ready=true;s.start=[a.x,a.z];
    const r=s.direct?[[a.x,a.z],s.to]:findPath(a.x,a.z,s.to[0],s.to[1]);
    if(!r){s.failed=(s.failed||0)+1;s.ready=false;a.speed=0;if(s.failed>3)abandon(a,t);return}
    a.route=r.slice(1).map(p=>p.slice());if(!a.route.length)a.route=[s.to.slice()];
   }
   const res=stepAgent(a,dt,walkers);
   if(res==='arrived'){a.route=null;a.plan.shift();if(!(a.plan[0]?.type==='go'))a.speed=0;return}
   if(res==='blocked'){
    const b=a.blocker,goal=a.route?.[a.route.length-1]||s.to;
    // Close enough to a social spot: stop here instead of pushing into people.
    if(!s.direct&&s.soft!==false&&a.wait>.8&&Math.hypot(goal[0]-a.x,goal[1]-a.z)<(s.soft||.5)){a.route=null;a.plan.shift();a.speed=0;return}
    // Head-on in a narrow aisle: the lower-priority one steps aside and lets the other pass.
    const stuck=b&&(b.blocker===a?(a.id>b.id&&a.wait>.5)||a.wait>6:a.wait>3.2);
    if(stuck&&!s.sidestep&&t-(a.lastSidestep||-9)>4){
     const spot=sidestep(a,b);
     if(spot){a.lastSidestep=t;a.plan.unshift({type:'go',to:spot,sidestep:true,soft:false},{type:'wait',dur:1.2+rand()*.6});s.ready=false;a.route=null;a.wait=0;return}
    }
    if(!s.direct&&!s.sidestep&&a.wait>.9+a.id*.1&&t-(s.replan||0)>1.4){
     s.replan=t;const r=findPath(a.x,a.z,s.to[0],s.to[1],agentCells(a,walkers));
     if(r&&r.length>1)a.route=r.slice(1);
    }
    if(s.sidestep&&a.wait>2){a.plan.shift();a.route=null;a.wait=0}
    else if(a.wait>16&&a.activity!=='returning'){abandon(a,t)}
   }
   return;
  }
  case 'face':{
   a.speed=0;if(s.toward)s.yaw=Math.atan2(s.toward[0]-a.x,s.toward[1]-a.z);a.yaw=rotateTo(a.yaw,s.yaw,dt*4.5);
   if(Math.abs(angleDiff(a.yaw,s.yaw))<.03){a.yaw=s.yaw;a.plan.shift()}
   return;
  }
  case 'sit':{
   const seat=s.seat;a.speed=0;
   if(!s.from&&walkers.some(o=>o!==a&&Math.hypot(o.x-seat.x,o.z-seat.z)<AGENT_GAP)){a.wait=(a.wait||0)+dt;return}
   if(!s.from){s.from=[a.x,a.z];s.p=Math.max(0,a.sit);a.seat=seat;a.seatH=seat.h;a.seatKey=seat.id}
   s.p=Math.min(1,s.p+dt/.95);a.sit=s.p;
   const f=ease(Math.min(1,s.p/.8));
   a.x=s.from[0]+(seat.x-s.from[0])*f;a.z=s.from[1]+(seat.z-s.from[1])*f;
   a.yaw=rotateTo(a.yaw,seat.yaw,dt*4);
   if(s.p>=1){a.sit=1;a.x=seat.x;a.z=seat.z;a.yaw=seat.yaw;a.plan.shift()}
   return;
  }
  case 'stand':{
   a.speed=0;
   if(!s.from){
    let to=a.seat?.step||[a.x,a.z];
    // Do not stand up into someone next to the chair; wait, then stand up in place.
    const crowded=p=>walkers.some(o=>o!==a&&Math.hypot(o.x-p[0],o.z-p[1])<AGENT_GAP+.06);
    if(crowded(to)){a.wait=(a.wait||0)+dt;if(a.wait<3)return;to=[a.x,a.z]}
    a.wait=0;s.from=[a.x,a.z];s.to=to;s.p=1-a.sit}
   s.p=Math.min(1,s.p+dt/.85);a.sit=1-s.p;
   const f=ease(Math.max(0,(s.p-.2)/.8));
   a.x=s.from[0]+(s.to[0]-s.from[0])*f;a.z=s.from[1]+(s.to[1]-s.from[1])*f;
   if(s.p>=1){a.sit=0;a.plan.shift()}
   return;
  }
  case 'wait':{a.speed=0;if(s.anim)setAnim(a,s.anim,t);if(s.bubble!=null)a.bubble=s.bubble;if(s.look)a.look=s.look;if(t-s.t0>=s.dur){a.plan.shift();if(s.bubble)a.bubble=''}return}
  case 'act':{
   a.speed=0;
   if(!s.on){s.on=true;setAnim(a,s.anim,t);a.bubble=s.bubble||'';if(s.look)a.look=s.look}
   if(s.until?s.until(a,t):t-s.t0>=s.dur){a.plan.shift();if(!s.keep){a.look=null;a.bubble=''}}
   return;
  }
  case 'call':{a.plan.shift();s.fn(a,t);return}
 }
}
function sidestep(a,b){
 const ahead=[[b.x,b.z],...(b.route||[]).slice(0,3)];
 let best=null,bd=1e9;
 for(const r of [.55,.8,1.1,1.4])for(let k=0;k<16;k++){
  const ang=k*pi/8,x=a.x+r*sin(ang),z=a.z+r*cos(ang);
  if(!walkable(x,z)||!lineClear(a.x,a.z,x,z))continue;
  let clearOfPath=true;
  for(let q=0;q+1<ahead.length&&clearOfPath;q++){
   const [x0,z0]=ahead[q],[x1,z1]=ahead[q+1],dx=x1-x0,dz=z1-z0,L=dx*dx+dz*dz||1;
   const f=Math.max(0,Math.min(1,((x-x0)*dx+(z-z0)*dz)/L));
   if(Math.hypot(x-x0-f*dx,z-z0-f*dz)<.62)clearOfPath=false;
  }
  if(Math.hypot(x-b.x,z-b.z)<.62)clearOfPath=false;
  if(walkers.some(o=>o!==a&&o!==b&&Math.hypot(o.x-x,o.z-z)<.6))clearOfPath=false;
  if(clearOfPath&&r<bd){bd=r;best=[x,z]}
 }
 return best;
}
function setAnim(a,name,t){if(a.anim!==name){a.anim=name;a.animT=t}}
function abandon(a,t){
 const was=a.activity;cancelAgent(a,t,true);
 director.log.push({t,id:a.id,abandon:was});
 a.plan.push({type:'call',fn:(b,tt)=>finish(b,tt)});
}
// ---------- Leisure activities ----------
const AWAY=new Set(['water','library','sofa','chat','wander','visit','stretch']);
const ACTS=[['rest',2.6],['stretch',1],['water',1.3],['library',1.1],['sofa',1.1],['chat',1.1],['wander',.7],['visit',.8]];
function idleAtDesk(b){return b.activity==null&&!b.plan.length&&atHome(b)&&FREE_STATES.has(b.state)&&!b.manual}
function pickActivity(a,t){
 const away=walkers.filter(b=>AWAY.has(b.activity)).length;
 const options=ACTS.map(([name,w])=>{
  if(AWAY.has(name)&&away>=4)w=0;
  if(name===a.lastActivity)w*=.3;
  if(t-(director.lastStart[name]??-99)<7)w*=.25;
  if((name==='chat'||name==='visit')&&!walkers.some(b=>b!==a&&idleAtDesk(b)))w=0;
  return [name,w];
 });
 let r=rand()*options.reduce((s,[,w])=>s+w,0);
 for(const [name,w] of options){if((r-=w)<=0)return name}
 return 'rest';
}
function startActivity(a,t,name){
 const done={type:'call',fn:(b,tt)=>finish(b,tt)};
 const pick=list=>{const free=list.filter(s=>!RES.has(s.id));return free.length?free[Math.floor(rand()*free.length)]:null};
 let plan=null;
 if(name==='rest'){
  const anim=REST_ANIMS[Math.floor(rand()*REST_ANIMS.length)];
  plan=[{type:'act',anim,dur:6+rand()*9,bubble:anim==='phone'?'📱':''},done];
 }else if(name==='stretch'){
  plan=[...leaveSteps(a),{type:'act',anim:'stretch',dur:3.6},{type:'act',anim:'idle',dur:1+rand()},...seatSteps(a.home),done];
 }else if(name==='water'){
  const spot=pick(SPOTS.water);if(!spot||!reserve(a,spot.id))return startActivity(a,t,'rest');
  plan=[...leaveSteps(a),...seatSteps(spot),{type:'act',anim:'drink',dur:5.5+rand()*4,bubble:'☕'},{type:'call',fn:b=>releaseAll(b)},...seatSteps(a.home),done];
 }else if(name==='library'){
  const spot=pick([...SPOTS.libSeat,...SPOTS.shelf]);if(!spot||!reserve(a,spot.id))return startActivity(a,t,'rest');
  plan=[...leaveSteps(a),...seatSteps(spot),{type:'act',anim:spot.stand?'browse':'read',dur:spot.stand?9+rand()*5:12+rand()*14,bubble:'📖'},
   ...(spot.stand?[]:[{type:'stand'},{type:'go',to:spot.near,direct:true}]),{type:'call',fn:b=>releaseAll(b)},...seatSteps(a.home),done];
 }else if(name==='sofa'){
  const spot=pick([...SPOTS.sofa,...SPOTS.lounge]);if(!spot||!reserve(a,spot.id))return startActivity(a,t,'rest');
  plan=[...leaveSteps(a),...seatSteps(spot),{type:'act',anim:rand()<.7?'phone':'relax',dur:12+rand()*12,bubble:'📱'},
   {type:'stand'},{type:'go',to:spot.near,direct:true},{type:'call',fn:b=>releaseAll(b)},...seatSteps(a.home),done];
 }else if(name==='wander'){
  const spot=pick(SPOTS.wander);if(!spot||!reserve(a,spot.id))return startActivity(a,t,'rest');
  plan=[...leaveSteps(a),{type:'go',to:[spot.x,spot.z]},{type:'act',anim:'lookAround',dur:3+rand()*3},{type:'call',fn:b=>releaseAll(b)},...seatSteps(a.home),done];
 }else if(name==='chat'){
  if(!startChat(a,t))return startActivity(a,t,'rest');
  return;
 }else if(name==='visit'){
  if(!startVisit(a,t))return startActivity(a,t,'rest');
  return;
 }
 a.activity=name;a.lastActivity=name;director.lastStart[name]=t;a.plan=plan;
}
function talkGroup(members,t,extra={}){
 const g={members,created:t,start:null,end:null,speaker:null,switchAt:0,done:false,...extra};
 director.groups.add(g);for(const m of members)m.group=g;
 return g;
}
function startChat(a,t){
 const open=SPOTS.chat.filter(s=>!RES.has(s.id)),spot=open[Math.floor(rand()*open.length)];
 if(!spot)return false;
 const others=walkers.filter(b=>b!==a&&idleAtDesk(b)).sort((p,q)=>Math.hypot(p.x-a.x,p.z-a.z)-Math.hypot(q.x-a.x,q.z-a.z));
 if(!others.length)return false;
 const members=[a,...others.slice(0,rand()<.45&&others.length>1?2:1)];
 reserve(a,spot.id);
 const g=talkGroup(members,t,{kind:'chat',spot});
 const base=rand()*2*pi;
 members.forEach((m,k)=>{
  const ang=base+k*2*pi/members.length,px=spot.x+.52*sin(ang),pz=spot.z+.52*cos(ang);
  const at=nearestClear(px,pz)||[px,pz];
  m.activity='chat';m.lastActivity='chat';
  m.plan=[{type:'wait',dur:k*.6+rand()*.5,bubble:''},...leaveSteps(m),{type:'go',to:at,soft:1.05},{type:'face',toward:[spot.x,spot.z]},
   {type:'act',anim:'chat',until:()=>g.done,bubble:'💬',keep:false},{type:'call',fn:b=>{b.talking=false}},...seatSteps(m.home),{type:'call',fn:(b,tt)=>finish(b,tt)}];
 });
 director.lastStart.chat=t;
 return true;
}
function startVisit(a,t){
 const hosts=walkers.filter(b=>b!==a&&idleAtDesk(b));
 if(!hosts.length)return false;
 const h=hosts[Math.floor(rand()*hosts.length)];
 if(!reserve(a,'visit'+h.id))return false;
 const at=nearestClear(h.home.x+.58,h.home.z+.05)||[h.home.x+.58,h.home.z+.05];
 const g=talkGroup([a,h],t,{kind:'visit'});
 a.activity='visit';a.lastActivity='visit';director.lastStart.visit=t;
 a.plan=[...leaveSteps(a),{type:'go',to:at,soft:.7},{type:'face',toward:[h.home.x,h.home.z]},
  {type:'act',anim:'chat',until:()=>g.done,bubble:'💬'},{type:'call',fn:b=>{b.talking=false}},...seatSteps(a.home),{type:'call',fn:(b,tt)=>finish(b,tt)}];
 h.activity='hosted';h.host=a;
 h.plan=[{type:'act',anim:'talkSeated',until:()=>g.done,bubble:'💬'},{type:'call',fn:(b,tt)=>finish(b,tt)}];
 return true;
}
// Turn-taking for chats, visits and meetings.
function groupTick(g,t){
 const here=g.members.filter(m=>m.plan[0]?.type==='act'&&(m.plan[0].anim==='chat'||m.plan[0].anim==='talkSeated'||m.plan[0].anim==='meeting'||m.plan[0].anim==='present'));
 if(g.start==null){
  if(here.length===g.members.length&&here.length>=2){g.start=t;g.end=t+(g.length||10+rand()*9)}
  else if(t-g.created>60)g.done=true;
  for(const m of here)m.look=centerOf(g);
  return;
 }
 if(g.end!=null&&t>g.end&&!g.open)g.done=true;
 if(t>=g.switchAt||!g.members.includes(g.speaker)){
  const pool=g.members;
  g.speaker=g.prefer!=null&&rand()<.6?walkers[g.prefer]:pool[Math.floor(rand()*pool.length)];
  if(g.speaker&&!pool.includes(g.speaker))g.speaker=pool[0];
  g.switchAt=t+2.4+rand()*3.2;
  g.speakerLook=pool.filter(m=>m!==g.speaker);
 }
 for(const m of g.members){
  m.talking=m===g.speaker&&!g.done;
  if(m===g.speaker){const o=g.speakerLook[Math.floor((t/2.3)%Math.max(1,g.speakerLook.length))];if(o)m.look=o.head||[o.x,1,o.z]}
  else if(g.speaker){m.look=g.speaker.head||[g.speaker.x,1,g.speaker.z];if(m.nod<=0&&rand()<.006){m.nod=.8;m.nodStart=t}}
 }
}
function centerOf(g){const n=g.members.length||1;return [g.members.reduce((s,m)=>s+m.x,0)/n,1.0,g.members.reduce((s,m)=>s+m.z,0)/n]}
// ---------- Meetings ----------
// demo=true: "Gọi họp (demo)" button, labelled DEMO / MÔ PHỎNG. demo=false: real COLLABORATING session.
const DOOR=[-5.06,1.85];
function meetingOrder(){
 // Farthest from the door first, so early arrivals never block later ones in the aisles.
 return [...SPOTS.meet].sort((p,q)=>Math.hypot(q.x-DOOR[0],q.z-DOOR[1])-Math.hypot(p.x-DOOR[0],p.z-DOOR[1]));
}
function startMeeting(t,demo=true,ids=null){
 if(director.meeting)return false;
 const pool=(ids?ids.map(i=>walkers[i]):walkers.filter(b=>FREE_STATES.has(b.state)&&!b.manual));
 if(pool.length<2)return false;
 for(const a of pool)cancelAgent(a,t,false);
 const presenter=demo?(pool.some(a=>a.id===0)?0:Math.min(...pool.map(a=>a.id))):null;
 const order=pool.slice().sort((p,q)=>Math.hypot(p.x-DOOR[0],p.z-DOOR[1])-Math.hypot(q.x-DOOR[0],q.z-DOOR[1]));
 const chairs=meetingOrder().filter(s=>!RES.has(s.id));
 const M={demo,members:new Map(),presenter,phase:'gather',started:t,group:null};
 director.meeting=M;
 let k=0;
 for(const a of order){
  const seat=a.id===presenter?SPOTS.presenter:chairs.shift();
  if(!seat)continue;
  reserve(a,seat.id);M.members.set(a.id,seat);
  a.activity='meeting';a.group=null;
  const until=()=>M.phase==='ending';
  a.plan=[{type:'wait',dur:.4+k*.75+rand()*.45,bubble:demo?'!':'',anim:'attention',look:null},...leaveSteps(a),...seatSteps(seat),
   {type:'act',anim:a.id===presenter?'present':'meeting',until,bubble:'',keep:true}];
  k++;
 }
 M.group={members:[...M.members.keys()].map(i=>walkers[i]),created:t,start:null,end:null,open:true,prefer:presenter,switchAt:0,done:false,length:1e9};
 return true;
}
function endMeeting(t){
 const M=director.meeting;if(!M||M.phase==='ending')return;
 M.phase='ending';M.endedAt=t;
 const list=[...M.members.entries()].map(([id,seat])=>({a:walkers[id],seat})).sort((p,q)=>(p.a.id===M.presenter)-(q.a.id===M.presenter)||Math.hypot(p.seat.x-DOOR[0],p.seat.z-DOOR[1])-Math.hypot(q.seat.x-DOOR[0],q.seat.z-DOOR[1]));
 list.forEach(({a},k)=>{
  a.talking=false;a.look=null;
  a.plan=[{type:'wait',dur:.3+k*.85+rand()*.3,anim:a.sit>.5?'relax':'idle'},...homeSteps(a),{type:'call',fn:(b,tt)=>{finish(b,tt);M.members.delete(b.id)}}];
 });
}
function meetingTick(t){
 const M=director.meeting;if(!M)return;
 if(M.phase==='ending'){if(!M.members.size)director.meeting=null;return}
 const g=M.group;g.members=[...M.members.keys()].map(i=>walkers[i]);
 if(M.presenter!=null&&!M.members.has(M.presenter))M.presenter=null;
 g.prefer=M.presenter;
 if(g.members.length<(M.demo?1:2)){endMeeting(t);return}
 if(M.phase==='gather'&&g.members.every(m=>m.plan.length===1&&m.plan[0].type==='act')){M.phase='live';g.start=t}
 if(M.phase==='live')groupTick(g,t);
 else for(const m of g.members)if(m.plan.length===1)m.look=[-6.95,1.2,1.6];
}
// ---------- Frame ----------
function directOffice(dt,rows,t){
 director.time=t;
 // Real collaboration from the backend → meeting room (labelled as real work, not demo).
 const sessions={};
 rows.forEach((r,i)=>{if(r.state==='COLLABORATING'&&r.session)(sessions[r.session]??=[]).push(i)});
 const real=Object.values(sessions).find(v=>v.length>=2);
 let M=director.meeting;
 if(real&&M?.demo)endMeeting(t);
 if(M&&!M.demo&&M.phase!=='ending'&&(!real||[...M.members.keys()].some(i=>!real.includes(i))))endMeeting(t);
 walkers.forEach((a,i)=>{
  if(a.manual)return;
  a.state=rows[i]?.state||'OFFLINE';
  const free=FREE_STATES.has(a.state);
  M=director.meeting;
  const inReal=M&&!M.demo&&M.phase!=='ending'&&M.members.has(a.id);
  if(!free){
   if(inReal||a.activity==='work')return;
   if(a.activity==='returning'&&!(M&&M.members.has(a.id)))return;
   cancelAgent(a,t,true);
  }else if(a.activity==='work')finish(a,t);
 });
 if(real&&!director.meeting&&real.every(i=>!walkers[i].manual))startMeeting(t,false,real);
 meetingTick(t);
 for(const g of [...director.groups]){
  if(!g.done)groupTick(g,t);
  if(g.done){for(const m of g.members)m.talking=false;
   if(g.members.every(m=>m.group!==g||m.plan[0]?.type!=='act'))director.groups.delete(g)}
 }
 for(const a of walkers){
  if(a.manual)continue;
  if(a.activity==null&&FREE_STATES.has(a.state)&&atHome(a)&&t>=a.next&&!a.host)startActivity(a,t,pickActivity(a,t));
  runPlan(a,dt,t);
  if(!a.plan.length){
   a.speed=0;
   if(a.activity==='returning')a.activity=FREE_STATES.has(a.state)?null:'work';
   if(a.seat===a.home&&a.sit>=1){
    const w=WORK_ANIM[a.state];
    setAnim(a,w||'relax',t);
    if(w){a.bubble='';a.look=null}
   }else if(a.sit<=0)setAnim(a,'idle',t);
  }
 }
}
function demoMeetingActive(){return !!director.meeting&&director.meeting.demo&&director.meeting.phase!=='ending'}
function toggleDemoMeeting(){
 const t=director.time;
 if(demoMeetingActive()){endMeeting(t);return 'ended'}
 if(director.meeting)return 'busy';
 return startMeeting(t,true)?'started':'few';
}
function resetOffice(){
 RES.clear();director.meeting=null;director.groups.clear();
 walkers.forEach((a,i)=>Object.assign(a,makeAgent(i),{pose:a.pose,next:director.time+3+i*2.3}));
}
if(typeof module!=='undefined')module.exports={walkers,directOffice,toggleDemoMeeting,demoMeetingActive,RES,director};
