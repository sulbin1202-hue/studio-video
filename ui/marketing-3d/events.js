// Read-only contract. No IPC or renderer access in the mapper.
function resolveState(row){
 const j=row.job,task=row.task;
 if(!row.online)return 'OFFLINE';
 if(['FAILED','STALE'].includes(j?.status))return 'FAILED';
 if(j?.status==='UNKNOWN_OUTCOME')return 'BLOCKED';
 if(j?.status==='CANCELLED')return 'CANCELLED';
 if(j?.status==='CANCELLING')return 'CANCELLING';
 if(j?.status==='VALIDATING')return 'REVIEWING';
 if(j?.status==='RUNNING'){
  if(row.exam===true&&j.type==='employee')return 'TRAINING';
  if(row.session&&row.members?.length>1&&row.members.includes(row.role))return 'COLLABORATING';
  return phase(j.type);
 }
  if(j?.status==='PENDING')return 'TASK_ASSIGNED';
 if(task?.status==='READY_FOR_REVIEW')return 'WAITING_FOR_APPROVAL';
 if(task?.status==='CANCELLED')return 'CANCELLED';
 if(task?.status==='PAUSED')return 'BLOCKED';
 if(task?.status==='PENDING')return 'TASK_ASSIGNED';
 if(j?.status==='COMMITTED')return 'COMPLETED';
 return 'IDLE';
}
function phase(t){
 const map={research:'RESEARCHING',brief:'READING_BRIEF',planning:'PLANNING',design:'DESIGNING',analysis:'ANALYZING','kich-ban':'WRITING',sua:'REVISING',doc:'ANALYZING',hop:'PLANNING',review:'REVIEWING'};
 return Object.hasOwn(map,t)?map[t]:'TOOL_EXECUTION';
}
function normalize(input){
 const {jobs=[],tasks=[],events=[]}=input;
 const rows=Array.from({length:8},(_,i)=>{
  const role=i+1,byRole=x=>x.role===role;
  const ordered=jobs.filter(byRole).sort((a,b)=>b.started-a.started);
  const job=ordered.find(j=>['PENDING','RUNNING','VALIDATING','CANCELLING'].includes(j.status))||ordered[0];
  const list=tasks.filter(byRole).sort((a,b)=>b.updated-a.updated);
  const task=list.find(t=>['READY_FOR_REVIEW','PENDING','PAUSED'].includes(t.status))||list.find(t=>t.id===job?.taskId)||list[0];
  const row={role,online:input.online===true,job,task,list,history:events.filter(byRole),exam:job?.examWeek!=null,session:job?.session,members:job?.members};
  row.state=resolveState(row);return row;
 });
 return {...input,rows};
}
function channel(projectId,update){
 let sequence=-1,open=true;
 return {
  receive(s){
   if(!open||!projectId||s?.projectId!==projectId||!Number.isSafeInteger(s.sequence)||s.sequence<=sequence)return false;
   for(const key of ['jobs','tasks','events']){
    if(s[key]!==undefined&&(!Array.isArray(s[key])||s[key].some(v=>!v||typeof v!=='object'||(v.projectId!=null&&v.projectId!==projectId))))return false;
   }
   const clean=normalize(structuredClone(s));sequence=s.sequence;update(clean);return true;
  },
  close(){open=false}
 };
}
if(typeof module!=='undefined')module.exports={resolveState,normalize,channel,phase};
