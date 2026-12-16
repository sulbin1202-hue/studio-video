function displayText(value){
 return String(value??'').normalize('NFD').replace(/([A-Za-z\u0300-\u036f])[ \u00a0]+(?=[\u0300-\u036f])/gu,'$1')
  .replace(/([aeou])([\u0300\u0301\u0303\u0309\u0323])([\u0302\u0306\u031b])/gi,'$1$3$2').normalize('NFC');
}
let office=normalize({online:false}),selectedRole=0,bridge=null,send=null,motion=true;
const stateNames={OFFLINE:'Chưa kết nối',IDLE:'Đang nghỉ',FAILED:'Lỗi',CANCELLING:'Đang chờ hủy',CANCELLED:'Đã hủy',COMPLETED:'Đã lưu kết quả',TRAINING:'Đang làm bài',TOOL_EXECUTION:'Đang xử lý',DESIGNING:'Thiết kế',READING_BRIEF:'Đọc brief',COLLABORATING:'Phối hợp',PLANNING:'Lập kế hoạch',BLOCKED:'Đang giữ',REVIEWING:'Đang kiểm tra',WAITING_FOR_APPROVAL:'Chờ duyệt',REVISING:'Chỉnh sửa',RESEARCHING:'Nghiên cứu',ANALYZING:'Phân tích',TASK_ASSIGNED:'Chờ chạy',WRITING:'Đang viết'};
function block(parent,tag,content,fn){
 const e=document.createElement(tag);e.textContent=displayText(content);if(fn)e.onclick=fn;parent.append(e);return e;
}
function redrawBoard(){
 const panel=$('#sheet');panel.replaceChildren();
 block(panel,'button','Đóng ×',()=>panel.hidden=true).className='dismiss';
 block(panel,'small',office.demo?'DỮ LIỆU GIẢ · CHẠY THỬ':office.online?'DỰ ÁN ĐANG MỞ':'CHƯA KẾT NỐI');
 block(panel,'h2',office.title||'Bảng điều phối');
 if(office.online){
  for(const section of ['pipeline','calendar','approvals','channels','published','budget','blockers']){
   const items=office[section];if(!Array.isArray(items)||!items.length)continue;
   const part=block(panel,'details','');block(part,'summary',section+' · '+items.length);
   for(const item of items){
    const btn=block(part,'button',item.label||item.id,()=>send({op:'open',projectId:office.projectId,rev:item.rev,artifactId:item.artifactId,taskId:item.taskId,role:item.role}));
    btn.disabled=!send||!item.rev||!(item.artifactId||item.taskId);
   }
  }
  block(panel,'p',[office.objective,office.audience,office.stage,office.owner].filter(Boolean).join(' · ')||'Chưa có brief');
  const rows=office.rows;
  for(const [title,states] of [['Đang xử lý',Object.keys(motions).filter(s=>!['COMPLETED','IDLE','OFFLINE','FAILED','BLOCKED','CANCELLED','CANCELLING','WAITING_FOR_APPROVAL','TASK_ASSIGNED'].includes(s))],['Chờ duyệt',['WAITING_FOR_APPROVAL']],['Vướng mắc',['BLOCKED','FAILED']]]){
   const matches=rows.filter(r=>states.includes(r.state));
   block(panel,'button',title+' · '+matches.length,()=>{if(matches.length)focusPerson(matches[0].role)}).disabled=!matches.length;
  }
 }
 const list=block(panel,'div','');list.className='team';
 for(const r of office.rows)block(list,'button',seats[r.role-1][0]+' · '+stateNames[r.state],()=>focusPerson(r.role)).className=selectedRole===r.role?'on':'';
 if(selectedRole){
  const r=office.rows[selectedRole-1],person=seats[selectedRole-1];
  block(panel,'h2',person[0]+' / '+person[1]);block(panel,'p',person[6]+' · '+stateNames[r.state]);
  if(r.job)block(panel,'p',[r.job.type,r.job.status,r.job.reason].filter(Boolean).join(' · '));
  for(const t of r.list){
   const box=block(panel,'article','');
   block(box,'p',t.text+' · '+t.status);
   block(box,'small',[t.id,t.rev,t.artifactId].filter(Boolean).join(' / '));
   if(t.output)block(box,'p',t.output);
   for(const op of ['open','feedback','revision','pause','cancel','review']){
    if(!office.demo&&office.online&&send&&t.actions?.includes(op))block(box,'button',op,()=>request(op,t));
   }
  }
  for(const k of ['skills','certifications','training','feedback','qa','inputs','limitations']){
   const values=office.profiles?.[selectedRole]?.[k];
   if(Array.isArray(values)&&values.length)block(panel,'p',k+' · '+values.join(' · '));
  }
  for(const e of r.history.slice(0,5))block(panel,'p',e.kind+' · '+e.rev);
  if(send&&office.online&&!office.demo)for(const op of ['assign','training'])if(office.actions?.includes(op))block(panel,'button',op,()=>request(op));
 }
 block(panel,'p','Hiệu quả chiến dịch · '+(office.metrics?.source&&office.metrics?.period?[office.metrics.source,office.metrics.period,office.metrics.summary].join(' · '):'Chưa kết nối'));
 block(panel,'button',office.demo?'Thoát dữ liệu thử':'Xem tình huống thử',()=>office.demo?disconnect():demo()).disabled=!!bridge;
  const meet=block(panel,'button',demoMeetingActive()?'Kết thúc họp (demo)':'Gọi họp (demo)',()=>{const r=toggleDemoMeeting();dirty=true;redrawBoard();if(r==='few')block($('#sheet'),'p','Cần ít nhất 2 nhân viên đang rảnh để họp demo.');if(r==='busy')block($('#sheet'),'p','Đang có cuộc họp khác, chờ kết thúc.')});
  meet.disabled=!!tourMode;
 block(panel,'small','DEMO / mô phỏng · hoạt cảnh không tạo công việc hoặc chi phí');
 block(panel,'button',motion?'Dừng cử động':'Bật cử động',()=>{motion=!motion;try{localStorage.setItem(motionKey,motion?'on':'off')}catch{};dirty=true;redrawBoard()});
}
function focusPerson(id){choose(views.findIndex(v=>v[5]===id));$('#sheet').hidden=false;redrawBoard()}
function request(op,task){
 const payload={op,projectId:office.projectId,role:selectedRole,rev:office.rev,taskId:task?.id,artifactId:task?.artifactId};
 if(['feedback','assign','training','revision'].includes(op)){
  const input=block($('#sheet'),'textarea','');input.placeholder='Nội dung gửi quản lý';input.focus();
  block($('#sheet'),'button','Gửi yêu cầu',e=>{if(input.value.trim()&&payload.rev===office.rev){e.target.disabled=true;send({...payload,text:input.value.trim()})}});
 }else if(op==='open'||confirm('Gửi yêu cầu '+op+' tới quản lý?'))send(payload);
}
function update(snapshot){
 office=snapshot;dirty=true;redrawBoard();
 if(selectedRole)$('#card').lastChild.textContent=seats[selectedRole-1][1]+' · '+stateNames[office.rows[selectedRole-1].state];
 $('#mode').textContent=office.demo?'DEMO / mô phỏng':office.online?'ĐÃ KẾT NỐI':'NGOẠI TUYẾN';
 if(typeof draw==='function')updateAtlas();
}
function disconnect(){
 bridge?.close();bridge=null;
 resetOffice();blends.fill(0);send=null;update(normalize({online:false}));choose(0);
}
window.BinOffice={
 connect(projectId,handler){
  disconnect();send=typeof handler==='function'?handler:null;
  const ch=bridge=channel(projectId,update);
  return {receive:s=>ch.receive(s),close:()=>{if(ch===bridge)disconnect()}};
 }
};
function demo(meeting=false){
 if(bridge)return;
 if(meeting){update(normalize({demo:true,online:true,title:'Mô phỏng · Trao đổi brief',jobs:[5,1].map(role=>({role,session:'preview',members:[1,5],type:'employee',status:'RUNNING'}))}));choose(9);return}
 update(normalize({demo:true,title:'Mẫu · Phân công nội bộ',online:true,rev:'B1',jobs:['planning','doc','kich-ban','design','render','giong','review','employee'].map((type,i)=>({role:i+1,type,status:['RUNNING','RUNNING','RUNNING','RUNNING','VALIDATING','FAILED','COMMITTED','PENDING'][i],started:1})),tasks:[{role:7,id:'QA-DEMO',rev:'B1',text:'Kiểm tra bản nháp minh họa',status:'READY_FOR_REVIEW'}]}));
}
