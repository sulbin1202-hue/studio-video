(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const date=t=>new Date(t).toLocaleString('vi-VN');
 const b=(op,label,id='')=>`<button type="button" data-op="${op}" data-id="${esc(id)}">${esc(label)}</button>`;
 const field=(key,label,value='',type='text')=>`<label>${label}<input id="ws-${key}" type="${type}" value="${esc(value)}"></label>`;
 const select=(key,items,value)=>`<select id="ws-${key}">${items.map(([id,name])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(name)}</option>`).join('')}</select>`;
 const check=(id,label,on)=>`<label><input type="checkbox" id="ws-${id}" ${on?'checked':''}> ${label}</label>`;
 const pages=['Giao việc','Mục tiêu và nguồn','Bàn dựng','Phòng chiếu','Phòng học','Đăng YouTube','Lịch sử','Hoạt hình'];
 const ask=(html,ok='Đồng ý')=>window.BSEditor.confirmBox({title:'Anh xác nhận nhé',html:`<p class="pre">${esc(html)}</p>`,ok},document.querySelector('dialog.bs2[open]'));
 const toast=(t,k)=>window.BS.toast(t,k);
 // Công cụ nâng cao của dự án. Phòng 3D nằm ở màn dự án (ui/project.js), không có bản thứ hai ở đây.
 window.BSWorkspace=async(v,P,{role:first=1}={})=>{
 let p=v.project,receiving=false;
 const c=p.channelId,id=p.id,names=v.crew.map(x=>x.name);
 const drafts=new Map();
 function remember(){if(el('text'))drafts.set(role,val('text'))}
 function describe(){
  const job=info.jobs?.find(j=>j.role===role&&['PENDING','RUNNING','VALIDATING'].includes(j.status));
  const count=info.tasks?.filter(t=>t.role===role&&t.status==='PENDING'&&!t.id.startsWith('exam-')).length;
  return names[role-1]+' · '+info.roles[role-1]+' · '+(info.legacy?'Xem trước':job?job.type+' · '+job.status:count?count+' việc chờ duyệt':'Đang nghỉ');
 }
 const dlg=document.createElement('dialog');dlg.className='bs2';document.body.append(dlg);
 const el=k=>dlg.querySelector('#ws-'+k),val=k=>el(k)?.value||'',on=k=>!!el(k)?.checked;
 let role=first,tab=0,info,exam,film,interval,locked=false;
 dlg.onclose=()=>{document.querySelector('#confirm .cf-no').onclick?.();document.body.append(document.getElementById('confirm'),document.getElementById('toasts'));clearInterval(interval);dlg.remove();if(P.isOpen(c,id))P.reload()};
 dlg.showModal();
 const call=async(op,args={})=>{
  const r=await window.bs.workspace({op,channelId:c,id,rev:p.rev,...args});
  if(r.error)throw Error(r.error);
  return r;
 };
 const staff=()=>select('role',info.roles.map((s,i)=>[i+1,s]),role);
 const history=()=>`<h3>Phiên bản · phục hồi thành bản mới</h3>
 ${b('backup','Sao lưu trạng thái')} <small>Media vẫn nằm trong thư mục dự án.</small>
 ${info.backups.map(f=>`<p>${esc(f)} ${b('restore','Phục hồi',f)}</p>`).join('')}
 ${info.history.map(h=>`<p>#${h.seq} · ${date(h.at)} · ${esc(h.kind)} ${b('revision','Quay về',h.rev)}</p>`).join('')}
 <h3>Sổ chi phí · dữ liệu từ lượt gọi</h3>${info.ledger.map(x=>`<p>${date(x.started)} · ${esc(x.kind)} · ${esc(x.status)} · ${esc(x.usage||x.estimate)} ${x.status==='UNKNOWN_OUTCOME'?b('charged','Đã tính phí',x.id)+b('free','Đã xác minh không tính phí',x.id):''}</p>`).join('')||'Chưa ghi nhận yêu cầu.'}
 <h3>Sự kiện</h3>${info.events.map(x=>`<p>${x.seq} · ${date(x.at)} · ${esc(x.kind)}</p>`).join('')}`;
 function desks(){
  return info.roles.map((name,i)=>{
    const job=info.jobs.find(j=>j.role===i+1&&['PENDING','RUNNING','VALIDATING'].includes(j.status));
    const count=info.tasks.filter(t=>t.role===i+1&&!t.id.startsWith('exam-')&&t.status==='PENDING').length;
    return `<button data-op="role" data-id="${i+1}" class="desk ${job?'working':''} ${role===i+1?'chosen':''}"><i></i><b>${names[i]} · ${esc(name)}</b><small>${job?esc(job.status)+' · '+Math.max(0,Math.floor((info.now-job.started)/1000))+'s':count?count+' việc chờ':esc(v.crew[i].text)}</small></button>`;
  }).join('');
 }
const office=()=>`<div class="floor" id="ws-floor">${desks()}</div><span id="ws-talk" aria-live="polite">${esc(describe())}</span>
 <div id="ws-recipient">${recipient()}</div>`;
 const recipient=()=>`<h3>Giao việc · ${names[role-1]} · ${esc(info.roles[role-1])}</h3>
 ${field('text','Yêu cầu cụ thể',drafts.get(role))} ${b('assign','Xin góp ý bằng chữ')}${b('broll','Lập đề bài B-roll')}
 ${field('origin','Nguồn / công cụ tạo video AI')}${b('brollFile','Nhập B-roll có nhãn AI')}
 <p>Nhân viên trả lời bằng chữ, dự án không tự đổi. Muốn đổi thật thì ghi ở ô “Anh muốn khác đi chỗ nào?” trong bước Chọn hướng kể.</p><p>Việc chờ chỉ chạy khi anh duyệt ước tính. Lượt giao cho Claude gồm brief, lời, bản mô tả cảnh và tối đa 5 ghi chú của vai. Không gửi video ở bước giao việc.</p>
 ${info.tasks.filter(t=>t.role===role&&!t.id.startsWith("exam-")).map(t=>{
 const r=p.employeeResults?.[t.id];
 return `<article>${esc(t.text)} · ${esc(t.status)}<p>${t.status==='PENDING'?b('run','Xem ước tính',t.id)+b('pause','Tạm giữ',t.id):t.status==='PAUSED'?b('resume','Tiếp tục',t.id):''}
 ${!['REVIEWED','CANCELLED'].includes(t.status)?b('cancel','Hủy việc',t.id):''}
 ${r?select('to-'+t.id,names.map((n,i)=>[i+1,n+' · '+info.roles[i]]).filter(([id])=>id!==role),role%8+1)+b('handoff','Soạn nháp bàn giao',t.id)+'<p>'+esc(r.proposal)+'</p><p>Bằng chứng · '+esc(r.evidence)+'</p><p>Giới hạn · '+esc(r.limitations)+'</p>':''}
 ${v.proposals?.find(x=>x.task===t.id)?.usable?b('usePlan','Dựng video theo phương án này (không tốn AI)',t.id):''}
 ${t.status==='READY_FOR_REVIEW'?b('reviewed','Đã xem đề xuất',t.id):''}</p></article>`}).join('')}
 <h3>Nhật ký công việc</h3>${info.jobs.slice(0,10).map(j=>`<p>${date(j.started)} · ${esc(j.type)} · ${esc(j.status)}</p>`).join('')}`;
 function brief(){
 const s=p.settings?.creative||{};
 return `<h3>Mục tiêu và phong cách</h3>${field('goal','Mục tiêu',s.goal||p.idea)}${field('audience','Khán giả',s.audience)}${field('style','Phong cách',s.style)}
 ${select('mode',['Preserve','Balanced','Condensed','Short-form','Custom'].map(x=>[x,x]),s.mode||'Balanced')} ${b('brief','Lưu brief mới')}
 <p>${field('name','Tên mẫu')}${b('template','Lưu mẫu trong dự án')}${(p.templates||[]).map(t=>b('apply',t.title+' · '+date(t.at),t.id)).join('')}</p>
 <h3>Bản đồ nguồn · ${info.segments.length} đoạn</h3>
 <p>Các đoạn bắt buộc phải có trên timeline. Độ phủ thời gian chỉ phản ánh phần đã lập chỉ mục.</p>
 ${info.segments.map((s,i)=>`<article>${s.thumb?'<img class="shot" src="'+esc(s.thumb)+'">':''}<b>${esc(s.id)} · ${esc(s.from)}–${esc(s.to)}s</b> · ${p.tl?.clips.some(x=>x.seg===s.id)?'Đã dùng':'Chưa dùng'}<p>${esc(s.mota)}</p>
 ${select('priority'+i,['Must Keep','Should Keep','Optional','Redundant','Unusable'].map(x=>[x,x]),p.priority?.[s.id]||'Optional')}${b('priority','Lưu',i)}${s.abs?b('refine','Đọc lại đoạn',s.id):''}</article>`).join('')}`;
 }
 const screen=()=>v.renderUrl?`<video controls id="ws-player" src="${esc(v.renderUrl)}"></video>
 <p>${staff()} ${field('second','Mốc giây',0,'number')}${b('time','Lấy mốc đang xem')}</p>
 ${field('note','Nhận xét cho nhân viên')}${b('keep','Điểm nên giữ')}${b('fix','Điểm cần sửa')}${b('reject','Từ chối bản này')}
 <h3>Nghiệm thu bản xuất</h3>${field('title','Tiêu đề',p.script?.title||p.title)}
 <textarea id="ws-description" placeholder="Mô tả">${esc(p.script?.description)}</textarea>
 ${check('rights','Tôi đã kiểm tra nội dung và quyền sử dụng media',false)}
 ${b('approve','Kiểm tra file và duyệt bản cuối')}<p>${esc(p.publication?.decision||'Chưa duyệt')}</p>`:'Cần render một bản trong dự án 2.0 để xem và nhận xét.';
 const mix=()=>`<h3>Storyboard · xem theo câu</h3>
 <video id="ws-preview" controls></video>
 ${(p.tl?.beats||[]).map((x,i)=>`<article>${b('play','▶ '+x.start+'s',i)} ${esc(x.say||p.script?.scenes?.[x.si]?.beats?.[x.bi]?.say)} · ${x.dur}s
 <p>${esc(v.placed.filter(y=>y.beat===x.i).map(y=>y.seg+' · '+y.in+'–'+y.out).join(' / '))}</p></article>`).join('')||'Tạo timeline tại bước 8.'}
 <p>${select('clip',(p.tl?.clips||[]).map((c,i)=>[c.uid,(i+1)+' · '+c.seg+' · '+(c.effect||'clean')]))}
 ${select('effect',[['clean','Gốc'],['warm','Ấm'],['mono','Đen trắng'],['contrast','Tăng tương phản'],['fade','Hiện dần']])}
 ${b('effect','Áp dụng cho clip')}</p>
 <h3>Âm thanh đa lớp</h3>${check('original','Giữ âm gốc clip có tiếng',p.mix?.original)}${field('gain','Mức âm gốc 0–2',p.mix?.gain??0.25,'number')}${check('normalize','Chuẩn hóa bản phối theo mục tiêu −16 LUFS',p.mix?.normalize)}${b('mix','Lưu bản phối')}
 ${field('second','Mốc SFX (giây)',0,'number')}${b('cue','Chọn tệp SFX')}
 ${(p.mix?.sfx||[]).map(x=>`<p>${x.second}s · ${esc(x.file.split(/[\\/]/).pop())} ${b('removeCue','Bỏ',x.id)}</p>`).join('')}`;
 const academy=()=>`<h3>Phòng học · ${staff()}</h3><p>${esc(exam.lesson)}</p><p>Đề theo tuần được tạo khi mở phòng sản xuất. Chỉ gọi AI sau khi duyệt ước tính. Kết quả tính toán không cấp chứng nhận.</p>
 <article>Tuần ${esc(exam.week)} · bài tính cơ bản · chưa chứng nhận nghiệp vụ<p>${esc(exam.question)}</p>
 ${exam.score==null?b('run','Duyệt ước tính để nhân viên làm bài','exam-'+exam.week+'-'+role):exam.score?'Đúng':'Cần ôn lại'}
 <p>${exam.history.map(x=>x.week+' · '+x.score+'/1').join(' | ')}</p></article>
 <h3>Phản hồi trong dự án</h3>${info.notes.filter(x=>x.role===role).map(x=>`<p>${date(x.at)} · ${x.second}s · ${esc(x.decision)} · ${esc(x.text)}</p>`).join('')||'Chưa có nhận xét.'}`;
 const publishing=()=>`<h3>YouTube · ${esc(p.publication?.title||p.title)}</h3>
 <p>${p.publication?.decision==='approved'?'Bản đã duyệt · '+esc(p.publication.qa.duration)+' giây':'Chưa có bản được duyệt tại Phòng chiếu.'}</p>
 ${b('package','Xuất gói thủ công')}${b('connect','Kết nối kênh qua Google')}${b('upload','Tải lên riêng tư để duyệt')}${b('publish','Công khai bản đã tải')}
 <p>Cần cấu hình OAuth Desktop riêng, cấp quyền Google cho đúng kênh. Nếu chưa rõ kết quả, mở YouTube Studio để đối soát trước khi thao tác tiếp. Cần xác nhận lại trên máy trước mỗi thao tác tải hoặc công khai.</p>
 <p>${esc(p.youtube?.status)} ${esc(p.youtube?.id)}</p>`;
 async function draw(){
 const fresh=await call('info');
 if(!dlg.open)return;
 if(!fresh.legacy&&fresh.rev!==p.rev){
   if(tab!==0){dlg.close();return}
   const next=await window.bs.project(c,id);
   if(!next?.project||next.project.rev!==fresh.rev)throw Error('Dự án đang thay đổi. Thử lại sau.');
   v=next;p=v.project;
 }
 info=fresh;
 if(info.legacy){
   const x=info.legacy;
   dlg.innerHTML=`<header><b>Dự án cũ · chỉ đọc</b>${b('close','Đóng')}</header><article><h3>Tạo bản sao 2.0 để giao việc</h3>Đọc thử · ${x.sources} nguồn, ${x.heads} cảnh. Tệp thiếu · ${esc(x.missing.join(', ')||'không có')}. Bản sao mới dùng chung đường dẫn nguồn và giọng, giữ bản gốc. Cần duyệt lại và render mới. ${x.missing.length?'Cần nối lại nguồn trước.':b('clone','Tạo bản sao 2.0')}</article>`;return;
 }
 if(tab===4)exam=await call('exam',{role});
 if(tab===7)film=await call('film');
 dlg.innerHTML=`<header><b>Công cụ nâng cao</b><small>${esc(p.title)}</small>${b('close','Trở về dự án')}</header>
 <nav>${pages.map((x,i)=>`<button data-op="tab" data-id="${i}" class="${i===tab?'chosen':''}">${x}</button>`).join('')}</nav>
 <main>${[office,brief,mix,screen,academy,publishing,history,()=>window.BSFilm.view(film,{esc,b,field,select,date,roles:info.roles,p})][tab]()}</main>`;
 }
 dlg.onchange=e=>{if(e.target.id==='ws-role'){role=+e.target.value;if(tab===4)draw().catch(error=>toast(error.message))}};
 dlg.onclick=async e=>{
 const button=e.target.closest('[data-op]');if(!button||locked)return;
 const {op,id:key}=button.dataset;
 if(op==='close')return dlg.close();
 locked=true;button.disabled=true;
 try{
 remember();
 if(op==='handoff'){
  const recipient=val('to-'+key);
  if(!recipient)return;
  if(!/^[1-8]$/.test(recipient)||+recipient===role)throw Error('Chọn một đồng nghiệp khác.');
  const note='Từ '+names[role-1]+': '+p.employeeResults[key].proposal;
  role=+recipient;
  drafts.set(role,[drafts.get(role),note].filter(Boolean).join(' '));
 }
 else if(op==='usePlan'){
  if(!await ask('Dựng video không giọng, không phụ đề theo các cảnh trong bài này? Máy dựng, không tốn AI.'))return;
  const r=await window.bs.proposalUse(c,id,key);
  if(!r?.ok)throw Error(r?.error||'Chưa dựng được');
  dlg.close();return;
 }
 else if(op==='tab')tab=+key;
 else if(op.startsWith('film-')){
  const r=await window.BSFilm.act(op,key,{el,val,call,film,c,id,p,player:el('film-player')});
  if(r==='stay')return;
  if(r==='close'){dlg.close();return}
  if(r?.rev){const next=await window.bs.project(c,id);v=next;p=v.project}
 }
 else if(op==='role')role=+key;
 else if(op==='time'){el('second').value=el('player').currentTime.toFixed(2);return}
 else if(op==='play'){
   const clip=v.placed.find(x=>x.beat===p.tl.beats[+key].i);
   const src=v.segs[clip?.seg]?.video;
   if(!src)throw Error('Thiếu video');
   const preview=el('preview');preview.src=src;
   preview.currentTime=clip.in;preview.playbackRate=Math.min(4,Math.max(.25,clip.speed||1));
   preview.ontimeupdate=()=>{if(preview.currentTime>=clip.out)preview.pause()};
   await preview.play();return;
 }else if(op==='run'||op==='refine'){
   const step=op==='run'?'employee':'refine';
   const q=await window.bs.projectEstimate(c,id,step,key);
   if(!q.ok)throw Error(q.error);
   if(!await ask(q.text+(op==='run'?' · Gửi nội dung việc, phản hồi và dữ liệu mô tả dự án cho Claude?':' · Gửi các tấm ảnh nguồn liên quan cho Claude?')))return;
   const started=await window.bs.projectRun(c,id,step,key,true,q.ticket);
   if(!started.ok)throw Error(started.error);
 }else if(op==='clone'){
   if(!await ask('Tạo dự án 2.0 riêng từ bản đang mở?'))return;
   const r=await call('clone',{confirm:true});if(!r.legacy.target)throw Error('Thiếu nguồn');
   dlg.close();await P.open(c,r.legacy.target);return;
 }else{
   const status={pause:'PAUSED',resume:'PENDING',cancel:'CANCELLED',reviewed:'REVIEWED'};
   const payload={
    brollFile:{text:val('origin')},effect:{target:val('clip'),value:val('effect')},
    brief:{goal:val('goal'),audience:val('audience'),style:val('style'),mode:val('mode')},
    template:{text:val('name')},apply:{target:key},assign:{role,text:val('text')},
    priority:{segment:info.segments?.[+key]?.id,value:val('priority'+key)},
    mix:{normalize:on('normalize'),original:on('original'),gain:+val('gain')},
    cue:{second:+val('second')},removeCue:{target:key},revision:{target:key},restore:{file:key},
    // Chỉ chấm kết quả trả về từ nhân viên.
   };
   let action=op,args=payload[op]||{};
   if(op==='broll'){action='assign';args={role:4,text:'Lập shot list B-roll ưu tiên cảnh thật, ghi nhãn AI cho cảnh đề xuất tạo thêm. '+val('text')}}
   if(status[op]){action='task';args={task:key,status:status[op]}}
   if(['keep','fix','reject','approve'].includes(op)){
     if(['keep','fix'].includes(op))action='note';
     args={role,text:val('note'),second:+val('second'),keep:op==='keep',title:val('title'),description:val('description'),rights:on('rights')};
   }
   if(['charged','free'].includes(op)){action='reconcile';args={attempt:key,confirm:true,status:op==='charged'?'CHARGED':'NOT_CHARGED'}}
   if(['restore','revision','charged','free','reject','approve','apply'].includes(op)&&!await ask('Xác nhận · '+button.textContent+'?'))return;
   if(['brief','priority','mix','cue','removeCue','effect','apply'].includes(action)){
    const preview=await call('impact',{change:action});
    if(!await ask('Phạm vi cần kiểm lại · '+preview.affected.join(', ')+'. Lưu phiên bản mới?'))return;
   }
   let result=await call(action,args);
   if(result.offer==='silent'){
    if(await ask('Anh muốn video không giọng, không phụ đề. Đổi thẳng dự án sang kiểu đó, không tốn AI?')){
     const r=await window.bs.projectSilent(c,id);
     if(!r?.project)throw Error('Chưa đổi được, dự án đang chạy việc khác.');
     toast('Đã đổi sang video không giọng, không phụ đề.','ok');dlg.close();return;
    }
    result=await call(action,{...args,asked:true});
   }
   if(result.cancelled)return;
   if(action==='assign'&&op==='assign')drafts.delete(role);
   if(result.rev){dlg.close();return}
   if(result.message)toast(result.message,'info');
 }
 await draw();
 }catch(err){toast(err.message)}finally{locked=false;button.disabled=false}
 };
 try{await draw()}catch(err){dlg.close();toast(err.message);return}
 if(!dlg.open)return;
 interval=setInterval(async()=>{
 if(!dlg.open||locked||receiving||tab!==0||info.legacy)return;
 receiving=true;
 try{
  const prior=info,r=await call('pulse');
  if(!dlg.open||locked||tab!==0||prior!==info)return;
  if(r.rev!==p.rev){
    locked=true;
    try{remember();await draw()}finally{locked=false}
    return;
  }
  Object.assign(info,r);
  if(el('floor')&&el('floor').dataset.was!==desks()){el('floor').innerHTML=desks();el('floor').dataset.was=desks()}
  if(el('talk')&&!el('talk').textContent.includes(': '))el('talk').textContent=describe();
 }catch{if(el('talk'))el('talk').textContent='Chưa đồng bộ được trạng thái dự án.'}
 finally{receiving=false}
 },2000);
 };
 window.BSWorkspace.ask=ask;
})();
