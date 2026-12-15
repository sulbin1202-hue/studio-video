const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {resolveState,normalize,channel}=vm.runInNewContext(fs.readFileSync(__dirname+'/events.js','utf8')+'\n;({resolveState,normalize,channel})',{structuredClone});
const state=(status,type,extra={})=>resolveState({online:true,role:1,job:{status,type},...extra});
const phases={research:'RESEARCHING',brief:'READING_BRIEF',planning:'PLANNING',design:'DESIGNING',analysis:'ANALYZING','kich-ban':'WRITING',sua:'REVISING',doc:'ANALYZING',hop:'PLANNING',review:'REVIEWING',render:'TOOL_EXECUTION'};
for(const [key,val] of Object.entries(phases))assert.equal(state('RUNNING',key),val);
for(const [status,out] of Object.entries({PENDING:'TASK_ASSIGNED',COMMITTED:'COMPLETED',FAILED:'FAILED',STALE:'FAILED',UNKNOWN_OUTCOME:'BLOCKED',CANCELLED:'CANCELLED',CANCELLING:'CANCELLING',VALIDATING:'REVIEWING'}))assert.equal(state(status),out);
assert.equal(state('RUNNING','employee',{exam:true}),'TRAINING');
assert.equal(state('RUNNING','employee',{task:{status:'CANCELLED'}}),'TOOL_EXECUTION');
assert.equal(state('RUNNING','employee',{members:[1,2],session:'yes'}),'COLLABORATING');
assert.equal(state('RUNNING','employee',{members:[1],session:'yes'}),'TOOL_EXECUTION');
assert.equal(normalize({}).rows[0].state,'OFFLINE');
assert.equal(normalize({online:true}).rows[0].state,'IDLE');
assert.equal(normalize({online:true,tasks:[{role:1,status:'READY_FOR_REVIEW'}]}).rows[0].state,'WAITING_FOR_APPROVAL');
let calls=0;const c=channel('A',()=>calls++);
for(const n of [1,1,0,4,2])c.receive({projectId:'A',sequence:n});
c.receive({projectId:'B',sequence:5});c.close();c.receive({projectId:'A',sequence:6});assert.equal(calls,2);
const tourMode=false;
const code=['scene.js','navigation.js','animation.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n');
vm.runInNewContext(code+`
const on=Array.from({length:8},(_,i)=>({role:i+1,state:i===0||i===4?'COLLABORATING':'IDLE',session:'s'}));
const off=on.map(x=>({...x,state:'IDLE'}));
let ticks=0;
function run(n,r){while(n--){
 navigate((++ticks)*50,r);
 assert(walkers.every(w=>Number.isFinite(w.x+w.z)));
 for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)assert(Math.hypot(walkers[i].x-walkers[j].x,walkers[i].z-walkers[j].z)>.46);
}}
assert(!safeStep(0,seats[0][2],.53));assert(!safeStep(0,7,4.82));assert(!safeStep(1,walkers[0].x,walkers[0].z));
run(1200,on);assert(walkers[0].stand===1&&walkers[4].stand===1&&moving===-1);
run(1400,off);assert(walkers.every(w=>w.stand===0&&!w.path));
for(let i=0;i<8;i+=2){
 const team=off.map((r,k)=>({...r,state:k===i||k===i+1?'COLLABORATING':'IDLE'}));
 run(1400,team);assert(walkers[i].stand===1&&walkers[i+1].stand===1&&moving===-1);
 run(1400,off);assert(walkers.every(w=>w.stand===0&&!w.path));
}
run(120,on);run(500,off);assert(walkers.every(w=>!w.path));`,{assert});
console.log('PASS state mapping, late events, cancellation, routing, separation and return');
