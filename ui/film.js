// Tab "Hoạt hình" trong phòng sản xuất: phim theo cảnh, góp ý, kỹ năng và hồ sơ nhân vật.
// Chỉ vẽ và gửi thao tác. Mọi luật nằm ở core/animation.
(()=>{
 const fmt=(f,fps)=>(f/fps).toFixed(2)+'s';
 function view(d,{esc,b,field,select,date,roles}){
  const last=d.renders?.at(-1);
  const film=d.film;
  const sceneName=id=>film?.scenes.find(s=>s.id===id)?.title||id;
  const lessonOf=id=>d.skills.flatMap(s=>s.lessons).find(l=>l.id===id);
  const cast=Object.values(d.characters);
  const area=(key,label,value='')=>`<label>${label}<textarea id="ws-${key}">${esc(value)}</textarea></label>`;
  const noteCard=n=>`<article><b>${esc(sceneName(n.scene))} · giây ${esc(n.second)}</b> · ${esc(d.noteStatus[n.status])}${n.rounds?' · đã sửa lại '+n.rounds+' lần':''}<p>${esc(n.text)}</p>
   ${n.fix?`<p>Nguyên nhân: ${esc(n.cause)} (căn cứ: ${esc(n.causeBasis)})<br>Cách sửa: ${esc(n.fix)}</p>`:''}
   ${n.status==='open'?`<details><summary>Ghi bản sửa cho cảnh này</summary>
     ${field('cause-'+n.id,'Nguyên nhân')}${field('basis-'+n.id,'Căn cứ (đọc mã, phép đo, so hình)')}${field('fix-'+n.id,'Cách sửa')}
     ${select('script-'+n.id,[['','Giữ chương trình dựng cũ'],...(film?.scripts||[]).map(x=>[x,x])],'')}
     ${field('params-'+n.id,'Tham số cho cảnh, dạng TEN=giá trị, cách nhau bằng dấu phẩy')}
     ${b('film-fix','Lưu bản sửa của cảnh này',n.id)}</details>`:''}
   ${n.status==='fixed'?(last?.notes?.includes(n.id)&&last.at>n.fixedAt?b('film-ok','Đã xem, đạt',n.id)+b('film-again','Chưa đạt, sửa tiếp',n.id):'<small>Dựng lại phim rồi xem bản mới trước khi xác nhận.</small>'):''}
   ${n.status==='ok'&&!n.lesson?select('skill-'+n.id,d.skills.map(s=>[s.id,s.vi]),d.skills[0].id)+b('film-lesson','Rút thành bài học',n.id):''}${n.lesson?'<small>Đã gửi thành đề xuất bài học.</small>':''}</article>`;
  return `<h3>Phim theo cảnh</h3>
  ${d.filmError?`<p class="warn">${esc(d.filmError)}</p>`:''}
  ${film?`<p><b>${esc(film.title)}</b> · ${film.sec} giây · ${film.w}×${film.h} · ${film.fps} fps</p>
   ${last?`<video controls id="ws-film-player" src="${esc(last.url)}"></video><p>Bản dựng ${last.no} · ${date(last.at)} · máy kiểm ${last.qa.pass}/${last.qa.auto} mục đạt, ${last.qa.untested?last.qa.untested+' mục chưa đo được, ':''}${last.qa.eye} mục phải nhìn bằng mắt</p>
    ${(last.untested||[]).map(f=>`<p class="warn">Chưa đo: ${esc(f.name)} (${esc(f.detail)})</p>`).join('')}
    ${last.fails.map(f=>`<p class="warn">${esc(f.name)}: ${esc(f.detail)} · cảnh ${esc(f.scenes.map(sceneName).join(', ')||'cả phim')} · bài học ${esc(f.lessons.join(', ')||'không có')}</p>`).join('')}`:'<p>Chưa dựng bản nào trong app.</p>'}
   <div class="film-scenes">${film.scenes.map(s=>`<button type="button" data-op="film-seek" data-id="${s.from/film.fps}"><b>${esc(s.title)}</b><small>${fmt(s.from,film.fps)} đến ${fmt(s.to,film.fps)}${film.fixes?.[s.id]?' · có bản sửa riêng':''}${last?.chunks.filter(k=>k.id.split('+').includes(s.id)).some(k=>!k.reused)?' · dựng mới ở bản '+last.no:last?' · giữ nguyên':''}</small></button>`).join('')}</div>
   ${b('film-render',last?'Dựng lại các cảnh đã đổi':'Dựng phim')} ${b('film-attach','Đổi thư mục phim')}
   <h3>Góp ý theo cảnh</h3>${field('film-second','Mốc giây',0,'number')}${b('film-time','Lấy mốc đang xem')}
   ${area('film-note','Điều chưa đạt ở mốc này')}
   <label>Giao phân tích cho<select id="ws-film-role">${roles.map((r,i)=>`<option value="${i+1}" ${i===3?'selected':''}>${esc(r)}</option>`).join('')}</select></label>
   ${b('film-note','Lưu góp ý và tạo việc phân tích')}
   <p><small>Việc phân tích nằm chờ ở tab Văn phòng. Chỉ gọi Claude khi anh duyệt ước tính.</small></p>
   ${[...(d.notes||[])].reverse().map(noteCard).join('')||'<p>Chưa có góp ý.</p>'}`
  :`<p>Chọn thư mục phim có tệp phim.json. App dựng phim theo từng cảnh và giữ lại cảnh không đổi.</p>${b('film-attach','Chọn thư mục phim')}`}
  <h3>Đề xuất bài học chờ anh duyệt</h3>
  ${d.proposals.filter(x=>x.status==='waiting').map(x=>`<article><b>${esc(d.skills.find(s=>s.id===x.skill)?.vi)}</b><p>Lỗi: ${esc(x.lesson.error)}<br>Nguyên nhân: ${esc(x.lesson.cause)}<br>Cách sửa: ${esc(x.lesson.fix)}</p>${b('film-approve','Duyệt, cập nhật kỹ năng',x.id)}${b('film-decline','Không đưa vào',x.id)}</article>`).join('')||'<p>Không có đề xuất nào.</p>'}
  <h3>Hồ sơ nhân vật</h3>
  ${cast.map(x=>`<details><summary><b>${esc(x.name||x.part)}</b> · hồ sơ v${x.version}${x.missing.length?' · chưa chốt '+esc(x.missing.join(', ')):''}</summary>
   <p>${esc(Object.entries({...x.look,...x.wardrobe}).map(([k,v])=>k+': '+v).join('. '))}</p><p>Hành vi: ${esc(x.behaviour.join('; '))}</p><small>Nguồn: ${esc(x.source)}</small>
   ${field('name-'+x.id,'Tên',x.name)}${field('personality-'+x.id,'Tính cách',x.personality)}${field('voice-'+x.id,'Giọng nói',x.voice)}${field('reference-'+x.id,'Ảnh hoặc video mẫu anh duyệt',x.reference)}${b('film-character','Lưu hồ sơ',x.id)}</details>`).join('')}
  <h3>Thư viện kỹ năng</h3>
  ${d.skills.map(s=>{
   const count=k=>s.lessons.filter(l=>l.status===k).length;
   const exam=d.exams.find(x=>x.id==='exam-phim-'+s.id+'-'+s.version);
   return `<details><summary><b>${esc(s.vi)}</b> · v${esc(s.version)} · ${count('verified')} đã kiểm chứng, ${count('partial')} một phần, ${count('proposed')} đề xuất</summary>
   <p>${esc(s.goal)}</p><p>Nhân viên nạp: ${esc(s.roles.map(r=>roles[r-1]).join(', '))}</p>
   <p><b>Quy trình</b></p><ol>${s.process.map(x=>`<li>${esc(x)}</li>`).join('')}</ol><p><b>Tiêu chí đạt</b></p><ul>${s.acceptance.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
   ${s.lessons.map(l=>`<article><b>${esc(l.id)} · ${esc(d.status[l.status])}</b> · ${esc(l.versions)}<p>Lỗi: ${esc(l.error)}<br>Nguyên nhân: ${esc(l.cause)} (căn cứ: ${esc(l.causeBasis)})<br>Cách sửa: ${esc(l.fix)}</p><p>Chưa đạt: ${esc(l.bad||'không có mẫu')}<br>Đạt: ${esc(l.good||'chưa có')}</p><small>${esc(l.evidence.join(' · '))}</small></article>`).join('')}
   <p>Bài kiểm tra nạp kỹ năng: ${exam?(exam.score?'đúng':'sai')+' · '+date(exam.at):'chưa làm'} ${exam?'':b('film-exam','Tạo bài kiểm tra',s.id)}<br><small>Bài này chỉ cho biết nhân viên đọc được kỹ năng, không phải chứng nhận tay nghề.</small></p></details>`}).join('')}
  <h3>Lượt làm việc có nạp kỹ năng</h3>
  ${d.usage.map(u=>`<p>${date(u.started)} · ${esc(u.kind)} · ${esc(u.status)} · ${esc(u.skills.map(s=>s.id+' v'+s.version).join(', '))}</p>`).join('')||'<p>Chưa có lượt nào.</p>'}`;
 }
 async function act(op,key,{el,val,call,film,c,id,p,player}){
  if(op==='film-seek'){if(player)player.currentTime=+key;el('film-second').value=(+key).toFixed(2);return 'stay'}
  if(op==='film-time'){el('film-second').value=(player?.currentTime||0).toFixed(2);return 'stay'}
  if(op==='film-render'){
   if(!await window.BSWorkspace.ask('Dựng phim trên máy này? Chương trình dựng trong thư mục phim sẽ chạy trên máy của anh. Không tốn token.'))return 'stay';
   let r=await window.bs.filmRender(c,id,true);
   if(r.needTrust){
    if(!await window.BSWorkspace.ask((r.first?'Đây là lần đầu app chạy mã dựng của phim này.':'Mã dựng phim đã đổi từ lần anh xác nhận.')+' Các tệp sẽ chạy trên máy anh:\n\n'+r.files.map(f=>f==='phim.json'?'phim.json (đối số, tham số, cảnh nào chạy tệp nào)':f).join('\n')+'\n\nChỉ đồng ý khi anh biết các tệp này từ đâu ra.'))return 'stay';
    r=await window.bs.filmRender(c,id,true,r.hash);
   }
   if(!r.ok)throw Error(r.error);
   return 'close';
  }
  const params=Object.fromEntries(val('params-'+key).split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');if(i<1)throw Error('Tham số cần dạng TEN=giá trị.');return [x.slice(0,i).trim(),x.slice(i+1).trim()]}));
  const args={
   'film-attach':{},'film-note':{second:+val('film-second'),text:val('film-note'),role:+val('film-role')},
   'film-fix':{note:key,cause:val('cause-'+key),causeBasis:val('basis-'+key),fix:val('fix-'+key),script:val('script-'+key),params},
   'film-ok':{note:key},'film-again':{note:key},'film-lesson':{note:key,skill:val('skill-'+key)},
   'film-approve':{target:key},'film-decline':{target:key},'film-exam':{skill:key},
   'film-character':{target:key,name:val('name-'+key),personality:val('personality-'+key),voice:val('voice-'+key),reference:val('reference-'+key)},
  }[op];
  if(!args)throw Error('Thao tác không hỗ trợ');
  if(op==='film-approve'&&!await window.BSWorkspace.ask('Duyệt bài học này? Mọi dự án hoạt hình sau sẽ nạp phiên bản kỹ năng mới.'))return 'stay';
  return call(op,args);
 }
 window.BSFilm={view,act};
})();
