let planId,sequence=0,observer,clipURL;
function clearFilm(){
  sequence++;
  observer?.disconnect();
  $('clip').pause();
  $('clip').removeAttribute('src');
  $('clip').load();
  if(clipURL)URL.revokeObjectURL(clipURL);
  $('inspect').hidden=true;
  for(const key of ['film','strip','shots'])$(key).replaceChildren();
}
function pick(music){
  const input=document.createElement('input');
  input.type='file';input.multiple=!music;
  input.accept=music?'.wav,.mp3,.flac,.aac,.m4a':'.mp4,.mov,.mkv,.avi,.webm,.m4v';
  input.onchange=async()=>{
    if(!input.files.length||working)return;
    invalidate();enable(true);
    if(music)$('musicRights').checked=false;else $('approvedSources').checked=false;
    let count=0;
    try{
      for(const f of input.files){
        txt('pickStatus','Đang nhập cục bộ '+(count+1)+'/'+input.files.length+' · '+f.name);
        const res=await fetch('/api/import?name='+encodeURIComponent(f.name),{method:'POST',headers:{'X-Renew-Token':token},body:f});
        const r=await res.json();if(!res.ok)throw Error(r.error);
        const blank=$('rows').querySelector('[data-name=file]');
        if(music)$('music').value=r.file;
        else if(blank&&!blank.value)blank.value=r.file;
        else row(r.file);
        count++;
      }
      txt('pickStatus','Đã nhập '+count+' tệp cục bộ');
    }catch(e){txt('pickStatus',e.message)}finally{enable()}
  };
  input.click();
}
async function getShot(id,thumb){
  const res=await fetch('/api/shot?plan='+planId+'&id='+id+(thumb?'&thumb=1':''),{headers:{'X-Renew-Token':token}});
  if(!res.ok)throw Error((await res.json()).error);
  return URL.createObjectURL(await res.blob());
}
function film(t,id){
  planId=id;
  observer=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){
      const img=e.target;
      observer.unobserve(img);
      getShot(img.dataset.id,true).then(url=>{
        img.onload=()=>URL.revokeObjectURL(url);
        if(img.isConnected)img.src=url;else URL.revokeObjectURL(url);
      }).catch(()=>img.alt='Không đọc được ảnh');
    }
  },{root:$('film')});
  t.shots.forEach((s,i)=>{
    const btn=document.createElement('button'),img=document.createElement('img');
    img.alt=s.id;img.dataset.id=s.id;
    btn.append(img,s.id+' · '+(s.startFrame/t.fps).toFixed(1)+'s');
    $('film').append(btn);observer.observe(img);
    const tr=$('shots').children[i],bar=$('strip').children[i];
    btn.onclick=tr.onclick=bar.onclick=async()=>{
      const n=++sequence;
      for(const el of document.querySelectorAll('#plan .selected'))el.classList.remove('selected');
      for(const el of [btn,tr,bar])el.classList.add('selected');
      btn.scrollIntoView({block:'nearest',inline:'center'});
      $('inspect').hidden=false;
      $('clip').pause();
      txt('caption','Đang dựng '+s.id+'…');
      try{
        const url=await getShot(s.id,false);
        if(n!==sequence){URL.revokeObjectURL(url);return}
        if(clipURL)URL.revokeObjectURL(clipURL);
        $('clip').src=clipURL=url;
        txt('caption',s.id+' · '+(s.product||'')+' · '+s.composition+' · '+s.frames+' frame · Xem riêng, không nhạc và chuyển cảnh');
        $('clip').scrollIntoView({block:'nearest'});
        await $('clip').play();
      }catch(e){if(n===sequence)txt('caption',e.message)}
    };
  });
}
let activeJob,seenPlan,seenState;const $=id=>document.getElementById(id);const token=(/^[a-f0-9]{64}$/.test(location.hash.slice(1))?location.hash.slice(1):null)||sessionStorage.getItem('renew-token');if(token){sessionStorage.setItem('renew-token',token);history.replaceState(null,'',location.pathname);}let current=null,poll=null,working=false;
// Any change to brief or source requires a fresh plan. Never silently export stale data.
function invalidate(){if(current){current=null;clearFilm();txt('summary','Brief/source đã thay đổi. Tạo timeline mới trước khi render.');$('approvedPlan').checked=false;enable(working);}}
for(const id of ['brief','sources']){$(id).addEventListener('input',invalidate);}
async function api(p,data){const r=await fetch('/api/'+p,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-Renew-Token':token||''},...(data===undefined?{}:{body:JSON.stringify(data)})});const x=await r.json();if(!r.ok)throw Error(x.error);return x;}
const txt=(id,x)=>$(id).textContent=x;const error=e=>txt('status','Lỗi: '+e.message);function row(file=''){const d=document.createElement('div');d.className='source';for(const [name,placeholder,value] of [['file','Đường dẫn file',file],['in','In (s)','0'],['out','Out (s)','']]){const n=document.createElement('input');n.dataset.name=name;n.placeholder=placeholder;n.value=value;if(name!=='file'){n.type='number';n.step='.01';n.min='0';}d.append(n);}const b=document.createElement('button');b.textContent='×';b.onclick=()=>{d.remove();invalidate();};d.append(b);$('rows').append(d);invalidate();}row();$('chooseVideo').onclick=()=>pick(false);$('chooseMusic').onclick=()=>pick(true);$('add').onclick=()=>row();$('bulkAdd').onclick=()=>{$('bulk').value.split(/\n/).map(x=>x.trim()).filter(Boolean).forEach(row);$('bulk').value='';};$('check').onclick=async()=>{try{txt('env',(await api('check')).versions.join('\n'));}catch(e){txt('env',e.message);}};document.querySelectorAll('[data-nav]').forEach(a=>a.onclick=e=>{e.preventDefault();$(a.dataset.nav).scrollIntoView({behavior:'smooth'});});
function showPlan(t,id){clearFilm();current=t;txt('summary',`${(t.frames/t.fps).toFixed(2)} s · ${t.width}×${t.height} · ${t.fps} fps · ${t.shots.length} shots · BPM ~${t.music.bpm??'–'} · ${t.music.manual?'beat nhập tay':'onset confidence '+t.music.confidence}`);$('shots').replaceChildren();$('strip').replaceChildren();for(const s of t.shots){const tr=document.createElement('tr');for(const x of [s.id,(s.startFrame/t.fps).toFixed(2),s.frames,s.source.split(/[\\/]/).at(-1)+' '+s.inSec.toFixed(2)+'–'+s.outSec.toFixed(2),[s.composition,s.product].filter(Boolean).join(' · '),[s.ramp?'Ramp':'',s.punch?'Punch':'',s.flash?'Flash':'',s.transitionIn?.type].filter(Boolean).join(' / ')||'Cut']){const td=document.createElement('td');td.textContent=x;tr.append(td);} $('shots').append(tr);const bar=document.createElement('span');bar.title=s.id;bar.style.flexGrow=s.frames;$('strip').append(bar);}film(t,id);$('approvedPlan').checked=false;enable();}
function enable(running=false){working=running;for(const el of document.querySelectorAll('#brief input,#brief select,#brief textarea,#sources input,#sources textarea,#sources button'))el.disabled=running;$('make').disabled=running;$('preview').disabled=running||!current||!$('approvedPlan').checked;$('render').disabled=$('preview').disabled;$('gpu').disabled=running;$('cancel').disabled=!running;$('approvedPlan').disabled=running;}$('approvedPlan').onchange=()=>enable(working);
$('make').onclick=async()=>{enable(true);txt('status',$('pcAI').checked?'Đang nhận diện Gaming PC bằng CLIP trên máy…':'Đang đọc source và phân tích nhạc…');try{const approved=$('approvedSources').checked;const sources=[...$('rows').children].map(d=>({file:d.querySelector('[data-name=file]').value,inSec:d.querySelector('[data-name=in]').value,outSec:d.querySelector('[data-name=out]').value,approved})).filter(x=>x.file.trim());const brief={slow:$('slow').checked,pinFirst:$('pinFirst').checked,pcAI:$('pcAI').checked,idea:$('idea').value,min:+$('min').value,max:+$('max').value,target:+$('target').value,aspect:$('aspect').value,composition:$('composition').value,motion:$('motion').checked,approvedSources:approved,musicRights:$('musicRights').checked};const r=await api('plan',{brief,sources,music:$('music').value,manualBeats:$('manual').value});showPlan(r.timeline,r.id);txt('status','Timeline đã tạo. Kiểm tra và duyệt trước khi render.');$('plan').scrollIntoView({behavior:'smooth'});}catch(e){error(e);}finally{enable();}};
async function render(preview){$('clip').pause();enable(true);txt('qa','');$('video').removeAttribute('src');$('video').load();try{await api('render',{id:planId,gpu:$('gpu').checked,preview,approved:$('approvedPlan').checked});$('delivery').scrollIntoView({behavior:'smooth'});poll=setInterval(refresh,900);await refresh();}catch(e){error(e);enable();}}
async function refresh(){try{const {job}=await api('status');if(!job)return;activeJob=job.id;const p=job.progress;txt('status',job.state==='failed'?job.error:`${job.state} · ${p.stage} ${p.done}/${p.total}`);$('progress').value=p.total?p.done/p.total:0;if(job.state!=='running'){clearInterval(poll);poll=null;enable();if(job.result){$('video').src=job.media;txt('qa',JSON.stringify(job.result.report,null,2)+'\nFile: '+job.result.output);}}}catch(e){error(e);clearInterval(poll);enable();}}
$('preview').onclick=()=>render(true);$('render').onclick=()=>render(false);$('cancel').onclick=async()=>{try{await api('cancel',{id:activeJob});txt('status','Đã yêu cầu hủy…');}catch(e){error(e);}};async function syncBoard(){const r=await api('status');seenPlan=r.id;if(r.plan){
  const t=r.plan;
  for(const key of ['min','max','target','aspect','idea','composition'])$(key).value=t.brief[key];
  $('slow').checked=!!t.brief.slow;$('pinFirst').checked=!!t.brief.pinFirst;$('pcAI').checked=!!t.brief.pcAI;$('motion').checked=t.brief.motion;
  $('music').value=t.music.file;
  if(t.music.manual)$('manual').value=t.music.beats.join(' ');
  $('rows').replaceChildren();
  if(t.sources)for(const src of t.sources){
    row(src.file);
    const el=$('rows').lastElementChild;
    el.querySelector('[data-name=in]').value=src.inSec;
    el.querySelector('[data-name=out]').value=src.outSec;
  }else for(const src of new Set(t.shots.map(s=>s.source)))row(src);
  showPlan(t,r.id);
  txt('pickStatus','Đã tải timeline. Kiểm tra lại in/out trước khi lập timeline khác.');
}txt('env','Data: '+r.root);}

$('sendNote').onclick=async()=>{
 try{await api('note',{text:$('noteDraft').value});$('noteDraft').value=''}catch(e){error(e)}
};
async function live(){
 try{
 const r=await api('live');
 txt('network','● Đã kết nối · '+new Date().toLocaleTimeString());
 txt('sharedNote',r.note||'Chưa có lời nhắn');
 if(seenPlan!==r.plan)await syncBoard();
 const key=[r.job,r.state,r.busy].join('/');
 if(key!==seenState){
   if(r.job&&!poll)await refresh();
   enable(r.busy);
   seenState=key;
 }
 if(r.busy&&!r.job)txt('status','Đang phân tích nguồn và nhạc…');
 if(r.state==='running'){
   activeJob=r.job;
   const p=r.progress;
   txt('status',p.stage+' · '+p.done+'/'+p.total);
   $('progress').value=p.total?p.done/p.total:0;
 }
 $('cancel').disabled=r.state!=='running';
 }catch(e){txt('network','Mất kết nối · đang thử lại');$('cancel').disabled=true}
 setTimeout(live,1000);
}
syncBoard().catch(error).finally(live);
