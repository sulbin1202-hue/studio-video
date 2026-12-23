(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const date=t=>new Date(t).toLocaleString('vi-VN');
 const b=(op,label,id='')=>`<button type="button" data-op="${op}" data-id="${esc(id)}">${esc(label)}</button>`;
 const field=(key,label,value='',type='text')=>`<label>${label}<input id="ws-${key}" type="${type}" value="${esc(value)}"></label>`;
 const select=(key,items,value)=>`<select id="ws-${key}">${items.map(([id,name])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(name)}</option>`).join('')}</select>`;
 const check=(id,label,on)=>`<label><input type="checkbox" id="ws-${id}" ${on?'checked':''}> ${label}</label>`;
 const pages=['Văn phòng','Brief & nguồn','Bàn dựng','Phòng chiếu','Academy','Publishing Hub','Lịch sử','Hoạt hình'];
 window.BSWorkspace=async(v,P)=>{
 let p=v.project,scene,receiving=false;
 const c=p.channelId,id=p.id,names=window.BSCrew.names;
 let modern=true,sequence=0;
 const drafts=new Map();
 function syncStudio(online=true){
  if(!scene?.receive)return;
  const projectId=JSON.stringify([c,id]);
  scene.receive({projectId,sequence:++sequence,online:online&&!info.legacy,title:p.title,rev:p.rev,
   objective:p.settings?.creative?.goal,audience:p.settings?.creative?.audience,
   jobs:info.jobs||[],tasks:(info.tasks||[]).map(t=>({...t,output:p.employeeResults?.[t.id]?.proposal})),
   events:info.events||[]});
 }
 function changeRecipient(n){
  if(!Number.isInteger(n)||n<1||n>8||!dlg.open||tab!==0||locked)return;
  remember();role=n;
  if(el('recipient'))el('recipient').innerHTML=recipient();
  if(el('talk'))el('talk').textContent=describe();
 }
 function remember(){if(el('text'))drafts.set(role,val('text'))}
 function openTour(){
  const modal=document.createElement('dialog');
  modal.className='bs2 bs-tour';
  modal.innerHTML='<header><b>BIN STUDIO · MÔ PHỎNG NGOẠI TUYẾN</b><button type="button">Dừng demo ×</button></header><iframe title="Demo 8 nhân viên" src="marketing-3d/index.html#demo"></iframe>';
  document.body.append(modal);
  modal.querySelector('button').onclick=()=>modal.close();
  const source=el('studio')?.contentWindow;
  if(source)source.suspendOffice=true;
  modal.onclose=()=>{modal.remove();if(source&&source===el('studio')?.contentWindow)source.suspendOffice=false};
  modal.showModal();
 }
 function room(){
  if(modern)return `<div class="ws-row">${b('tour','▶ Chạy demo')}${b('compact','Dùng bản nhẹ')} <span id="ws-talk">Đang mở phòng…</span></div><iframe title="Văn phòng Marketing" id="ws-studio"></iframe>`;
  return `${b('tour','▶ Chạy demo')}${b('compact','Mở phòng Marketing')}<canvas id="ws-room" width="1080" height="500" aria-label="Văn phòng 3D. Chọn nhân viên bằng các nút bên dưới."></canvas>
  <div class="crew-list">${names.map((n,i)=>`<button data-op="role" data-id="${i+1}" class="${i+1===role?'chosen':''}">${n}<small>${esc(info.roles[i])}</small></button>`).join('')}</div>
  <div class="crew-actions">${b('hello','Vẫy tay')} ${b('motion','Dừng hoạt cảnh')} <span id="ws-talk" aria-live="polite"></span></div>
  <small>Chuyển hồ sơ và trò chuyện là hoạt cảnh minh họa. Chỉ nút đưa vào hàng đợi mới tạo việc.</small>`;
 }
 function describe(){
  const job=info.jobs?.find(j=>j.role===role&&['PENDING','RUNNING','VALIDATING'].includes(j.status));
  const count=info.tasks?.filter(t=>t.role===role&&t.status==='PENDING'&&!t.id.startsWith('exam-')).length;
  return names[role-1]+' · '+info.roles[role-1]+' · '+(info.legacy?'Xem trước':job?job.type+' · '+job.status:count?count+' việc chờ duyệt':'Đang nghỉ');
 }
 function mount(){
  const frame=el('studio');
  if(frame){
   frame.onload=async()=>{
    try{
     const child =frame.contentWindow;
     if(!child.readyScene)throw Error('WebGL2');
     await child.readyScene;
     if(frame!==el('studio')||!dlg.open)return;
     const port=child.BinOffice.connect(JSON.stringify([c,id]),null);
     scene={stop:()=>port.close(),receive:port.receive};
     child.officeSelection=changeRecipient;
     syncStudio();el('talk').textContent=describe();
     if(role!==1)child.focusPerson(role);
    }catch{if(frame===el('studio'))el('talk').textContent='Không tải được WebGL2. Chọn Dùng bản nhẹ.'}
   };
   frame.src='marketing-3d/index.html';return;
  }
  if(!el('room'))return;
  scene=window.BSCrew.mount(el('room'),info,role,n=>dlg.querySelector('.crew-list [data-id="'+n+'"]').click());
  el('talk').textContent=describe();
  if(scene.paused)dlg.querySelector('[data-op=motion]').textContent='Chạy hoạt cảnh';
 }
 const dlg=document.createElement('dialog');dlg.className='bs2';document.body.append(dlg);
 const el=k=>dlg.querySelector('#ws-'+k),val=k=>el(k)?.value||'',on=k=>!!el(k)?.checked;
 let role=1,tab=0,view3=true,info,exam,film,interval,locked=false;
 dlg.onclose=()=>{scene?.stop();clearInterval(interval);dlg.remove();if(P.isOpen(c,id))P.reload()};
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
    return `<button data-op="role" data-id="${i+1}" class="desk ${job?'working':''} ${role===i+1?'chosen':''}"><i></i><b>${names[i]} · ${esc(name)}</b><small>${job?esc(job.status)+' · '+Math.max(0,Math.floor((info.now-job.started)/1000))+'s':count?count+' việc chờ':'Đang trống'}</small></button>`;
  }).join('');
 }
 const office=()=>`<div class="ws-row"><b>Bảng việc · ${esc(p.title)}</b> ${b('toggle',view3?'Xem 2D':'Xem 3D')}</div>
 ${view3?room():'<div class="floor" id="ws-floor">'+desks()+'</div>'}
 <div id="ws-recipient">${recipient()}</div>`;
 const recipient=()=>`<h3>Giao việc · ${names[role-1]} · ${esc(info.roles[role-1])}</h3>
 ${field('text','Yêu cầu cụ thể',drafts.get(role))} ${b('assign','Đưa vào hàng đợi')}${b('broll','Lập đề bài B-roll')}
 ${field('origin','Nguồn / công cụ tạo video AI')}${b('brollFile','Nhập B-roll có nhãn AI')}
 <p>Việc chờ chỉ chạy khi ông duyệt ước tính. Lượt giao cho Claude gồm brief, lời, bản mô tả cảnh và tối đa 5 ghi chú của vai. Không gửi video ở bước giao việc.</p>
 ${info.tasks.filter(t=>t.role===role&&!t.id.startsWith("exam-")).map(t=>{
 const r=p.employeeResults?.[t.id];
 return `<article>${esc(t.text)} · ${esc(t.status)}<p>${t.status==='PENDING'?b('run','Xem ước tính',t.id)+b('pause','Tạm giữ',t.id):t.status==='PAUSED'?b('resume','Tiếp tục',t.id):''}
 ${!['REVIEWED','CANCELLED'].includes(t.status)?b('cancel','Hủy việc',t.id):''}
 ${r?select('to-'+t.id,names.map((n,i)=>[i+1,n+' · '+info.roles[i]]).filter(([id])=>id!==role),role%8+1)+b('handoff','Soạn nháp bàn giao',t.id)+'<p>'+esc(r.proposal)+'</p><p>Bằng chứng · '+esc(r.evidence)+'</p><p>Giới hạn · '+esc(r.limitations)+'</p>':''}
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
 scene?.stop();scene=null;info=fresh;
 if(info.legacy){
   const x=info.legacy;
   dlg.innerHTML=`<header><b>Văn phòng 3D · Xem trước</b>${b('close','Đóng')}</header><article>${room()}<h3>Tạo bản sao 2.0 để giao việc</h3>Đọc thử · ${x.sources} nguồn, ${x.heads} cảnh. Tệp thiếu · ${esc(x.missing.join(', ')||'không có')}. Bản sao mới dùng chung đường dẫn nguồn và giọng, giữ bản gốc. Cần duyệt lại và render mới. ${x.missing.length?'Cần nối lại nguồn trước.':b('clone','Tạo bản sao 2.0')}</article>`;mount();return;
 }
 if(tab===4)exam=await call('exam',{role});
 if(tab===7)film=await call('film');
 dlg.innerHTML=`<header><b>BIN STUDIO / 02</b><small>${esc(p.title)}</small>${b('close','Trở về dự án')}</header>
 <nav>${pages.map((x,i)=>`<button data-op="tab" data-id="${i}" class="${i===tab?'chosen':''}">${x}</button>`).join('')}</nav>
 <main>${[office,brief,mix,screen,academy,publishing,history,()=>window.BSFilm.view(film,{esc,b,field,select,date,roles:info.roles,p})][tab]()}</main>`;
 mount();
 }
 dlg.onchange=e=>{if(e.target.id==='ws-role'){role=+e.target.value;if(tab===4)draw().catch(error=>alert(error.message))}};
 dlg.onclick=async e=>{
 const button=e.target.closest('[data-op]');if(!button||locked)return;
 const {op,id:key}=button.dataset;
 if(op==='close')return dlg.close();
 if(op==='tour'){openTour();return}
 locked=true;button.disabled=true;
 try{
 if(op==='compact'){remember();modern=!modern;await draw();return}
 if(op==='hello'){el('talk').textContent=names[role-1]+': '+scene.greet();return}
 if(op==='motion'){button.textContent=scene.pause()?'Chạy hoạt cảnh':'Dừng hoạt cảnh';return}
 remember();
 if(op==='handoff'){
  const recipient=val('to-'+key);
  if(!recipient)return;
  if(!/^[1-8]$/.test(recipient)||+recipient===role)throw Error('Chọn một đồng nghiệp khác.');
  const note='Từ '+names[role-1]+': '+p.employeeResults[key].proposal;
  role=+recipient;
  drafts.set(role,[drafts.get(role),note].filter(Boolean).join(' '));
 }
 else if(op==='tab')tab=+key;
 else if(op.startsWith('film-')){
  const r=await window.BSFilm.act(op,key,{el,val,call,film,c,id,p,player:el('film-player')});
  if(r==='stay')return;
  if(r==='close'){dlg.close();return}
  if(r?.rev){const next=await window.bs.project(c,id);v=next;p=v.project}
 }
 else if(op==='toggle')view3=!view3;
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
   if(!confirm(q.text+(op==='run'?' · Gửi nội dung việc, phản hồi và dữ liệu mô tả dự án cho Claude?':' · Gửi các tấm ảnh nguồn liên quan cho Claude?')))return;
   const started=await window.bs.projectRun(c,id,step,key,true,q.ticket);
   if(!started.ok)throw Error(started.error);
 }else if(op==='clone'){
   if(!confirm('Tạo dự án 2.0 riêng từ bản đang mở?'))return;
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
   if(['restore','revision','charged','free','reject','approve','apply'].includes(op)&&!confirm('Xác nhận · '+button.textContent+'?'))return;
   if(['brief','priority','mix','cue','removeCue','effect','apply'].includes(action)){
    const preview=await call('impact',{change:action});
    if(!confirm('Phạm vi cần kiểm lại · '+preview.affected.join(', ')+'. Lưu phiên bản mới?'))return;
   }
   const result=await call(action,args);
   if(result.cancelled)return;
   if(action==='assign'&&op==='assign')drafts.delete(role);
   if(result.rev){dlg.close();return}
   if(result.message)alert(result.message);
 }
 await draw();
 }catch(err){alert(err.message)}finally{locked=false;button.disabled=false}
 };
 try{await draw()}catch(err){dlg.close();alert(err.message);return}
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
  Object.assign(info,r);syncStudio();
  if(el('floor'))el('floor').innerHTML=desks();
  if(el('talk')&&!el('talk').textContent.includes(': '))el('talk').textContent=describe();
 }catch{syncStudio(false);if(el('talk'))el('talk').textContent='Chưa đồng bộ được trạng thái dự án.'}
 finally{receiving=false}
 },2000);
 };
})();
