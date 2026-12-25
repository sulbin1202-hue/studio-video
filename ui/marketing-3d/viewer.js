// #embed: nằm trong màn dự án. Bảng, thẻ và chân trang của phòng ẩn đi vì màn dự án đã có sẵn.
const embed=location.hash==='#embed';document.body.classList.toggle('embed',embed);
const $=s=>document.querySelector(s),views=[
 ['Toàn cảnh',[0,1,1.2],.055,.245,13.3],['Sảnh',[-6.8,1.63,-.75],.075,.075,3.68],
 ['Minh Anh',[-1.18,1.14,-.08],.2,.145,1.39,1],['Gia Hân',[1.18,1.14,-.08],0,.24,1.42,5],
 ['Bảng việc',[6.8,1.65,-1.7],-.15,.12,3.85],['Đảo bàn',[0,1.12,.1],.26,.18,4.3],
 ['Họp',[-6.95,1.32,3.18],-.08,.19,3.98],['Thư viện',[7,1.4,4.19],.12,.13,3.2],
 ['Review',[6.94,.95,1.25],-.13,.22,2.05],['Trục đo',[0,0,.4],.28,.75,15.5],
 ...seats.flatMap(([name,,x,z],i)=>i===0||i===4?[]:[[name,[x,1.14,z-.08],0,.22,1.52,i+1]])];
// Khung nằm ngang, đáy có ô “việc tiếp theo” đè lên: nhìn gần hơn và đưa mọi người lên nửa trên.
if(embed)views[0]=['Toàn cảnh',[-1.3,.35,1.2],.0,.44,7.6];
let selected=0,pose=[...views[0][1],...views[0].slice(2)],target=pose.slice(),night=0,nowNight=0,drag,screen=[],dirty=true;
function choose(i){
 selected=i;selectedRole=views[i][5]||0;if(selectedRole)window.officeSelection?.(selectedRole);target=[...views[i][1],...views[i].slice(2,5)];
 if(i===4)$('#sheet').hidden=embed;
 if(!$('#sheet').hidden)redrawBoard();
 document.querySelectorAll('nav button').forEach((el,k)=>el.classList.toggle('on',k===i));
 $('#card').innerHTML='<small>BIN STUDIO　/　0'+(i+1)+'</small><h2>'+views[i][0]+'</h2>'+(selectedRole?seats[selectedRole-1][1]+' · '+stateNames[office.rows[selectedRole-1].state]:['8 vị trí · Bình minh và hoàng hôn','Đá sáng · Gỗ óc chó','','','Điều phối','Hai đảo làm việc','Phòng chiến lược','Đào tạo và nghiên cứu','Duyệt sản phẩm','Mặt bằng'][i]);
}
views.slice(0,10).forEach(([name],i)=>{const b=document.createElement('button');b.textContent=name;b.onclick=()=>choose(i);$('#views').append(b)});choose(0);
$('#light').onclick=()=>{night=1-night;$('#light').textContent=night?'Ban ngày':'Buổi tối'};
function resize(){
 if(!canvas.clientWidth)return;
 const limit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
 const w=Math.min(levels[$('#quality').selectedIndex][1],limit,Math.floor(limit*canvas.clientWidth/Math.max(1,canvas.clientHeight)));
 canvas.width=w;canvas.height=Math.round(w*canvas.clientHeight/canvas.clientWidth);dirty=true;
}
const quality=$('#quality');
 function applyQuality(){resize();due=0;try{localStorage.setItem(preferences,quality.value)}catch{}}
 try{quality.value=localStorage.getItem(preferences)||'Medium'}catch{quality.value='Medium'}
 if(quality.selectedIndex<0)quality.value='Medium';
 // H7: the office is a live view, so movement is ON by default. Windows "Animation effects: off"
 // (prefers-reduced-motion) used to freeze all 8 employees silently. Only bin's own toggle turns it off.
 try{motion=localStorage.getItem(motionKey)!=='off'}catch{motion=true}
window.onresize=resize;quality.onchange=applyQuality;resize();
 $('#defaults').onclick=()=>{quality.value='Medium';applyQuality()};
 $('#directory').onclick=()=>{$('#sheet').hidden=false;redrawBoard()};
 $('#flat').onclick=()=>{const flat=document.body.classList.toggle('flat');$('#sheet').hidden=!flat;$('#flat').textContent=flat?'3D':'2D';redrawBoard();resize()};
const clamp=(a,b,x)=>Math.min(b,Math.max(a,x));
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,target[3],target[4]]};
canvas.onpointermove=e=>{if(drag){target[3]=clamp(-.96,.96,drag[2]+(drag[0]-e.clientX)*.005);target[4]=clamp(.04,1.15,drag[3]+(e.clientY-drag[1])*.005)}};
canvas.onpointercancel=()=>drag=null;
canvas.onpointerup=e=>{
 if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6){
 const hit=screen.map(([x,y,r,w],i)=>({i,d:Math.hypot(x-e.offsetX,y-e.offsetY),r,w})).filter(h=>h.w>0&&h.d<h.r).sort((a,b)=>a.d-b.d)[0];if(hit)focusPerson(hit.i+1)}
 drag=null;
};
canvas.onwheel=e=>{e.preventDefault();target[5]=clamp(selected===0?6:1.15,15,target[5]*Math.exp(e.deltaY*.0009))};
window.onkeydown=e=>{if(e.key==='Escape'){if(document.body.classList.contains('flat'))$('#flat').click();$('#sheet').hidden=true;choose(0)}};
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
let due=0,last=-100,start=0,frames=0,times=[],bench=false;
function tick(t){
 if(!gl)return; // no WebGL2: engine.js already showed the message, stop the loop
 requestAnimationFrame(tick);
 if(!draw||window.suspendOffice||document.body.classList.contains('flat')||document.hidden||office.rendering||office.jobs?.some(j=>j.type==="render"&&['RUNNING','VALIDATING'].includes(j.status))){
  navTime=t;lastPose=t;if(tourMode)tour.prev=null;last=-100;frames=0;start=t;return;
 }
 // Đang dựng phim thì nhường máy: phòng vẫn chạy nhưng vẽ thưa.
 const limit=office.heavy?Math.min(8,levels[quality.selectedIndex][2]):levels[quality.selectedIndex][2];
 if(t<due-1)return;
 due=Math.max(t-16,due)+1000/limit;
  if(bench){target[3]=.33*sin(t*.001);target[4]=.39+.18*cos(t*.001);night=Math.floor(t/6000)%2}
 if(!motion&&!dirty&&!bench&&Math.abs(night-nowNight)<.001&&target.every((v,i)=>Math.abs(v-pose[i])<.0001)){$('#meter').textContent='Tĩnh · Dừng vẽ';return}
 if(bench&&last>0)times.push(t-last);last=t;dirty=false;
 if(selectedRole){const w=walkers[selectedRole-1];target[0]=w.x;target[1]=(w.head?.[1]||1.05)-.08;target[2]=w.z+.04}
 if(tourMode)demoFrame(t);
 pose=pose.map((v,i)=>v+(target[i]-v)*.16);nowNight+=(night-nowNight)*.125;
 const [x,y,z,a,b,r]=pose,dir=[-sin(a)*cos(b),-sin(b),-cos(a)*cos(b)],eye=[x,y,z].map((v,i)=>v-dir[i]*r),right=[cos(a),0,-sin(a)],up=cross(right,dir);
 const aspect=canvas.width/canvas.height,Z=Math.min(2.04,aspect*1.46),zoom=[Z/aspect,Z];
 screen=walkers.map(walker=>{const d=sub([walker.x,(walker.head?.[1]||1.05)-.02,walker.z],eye),w=dot(d,dir);return [(1+dot(d,right)*zoom[0]/w)*canvas.clientWidth/2,(1-dot(d,up)*Z/w)*canvas.clientHeight/2,Math.max(20,canvas.clientHeight*.21*Z/w),w]});
 poseRig(tourMode?tour.time*1000:t);draw(eye,dir,right,up,zoom,nowNight);
 if(tourMode)labels();else lifeOverlay(eye,dir,right,up,Z);
 frames++;if(t-start>1000){$('#meter').textContent=canvas.width+' × '+canvas.height+' · '+Math.round(frames*1000/(t-start))+' FPS';frames=0;start=t}
}
// H7: speech/activity bubbles and DEMO / MÔ PHỎNG labels over the 3D view.
const safe=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
function lifeOverlay(eye,dir,right,up,Z){
 const layer=$('#life');if(!layer)return;
 const project=p=>{const d=sub(p,eye),w=dot(d,dir);return w>.2?[(1+dot(d,right)*Z/(canvas.width/canvas.height)/w)*canvas.clientWidth/2,(1-dot(d,up)*Z/w)*canvas.clientHeight/2]:null};
 let html='';
 for(const a of walkers){
  if(!a.bubble||!a.head||embed)continue;
  const s=project([a.head[0],a.head[1]+.28,a.head[2]]);if(!s)continue;
  const sim=a.bubble==='💬'||a.bubble==='!';
  html+='<i style="left:'+s[0].toFixed(0)+'px;top:'+s[1].toFixed(0)+'px">'+(a.talking&&a.bubble==='💬'?'💬…':a.bubble)+(sim?'<small>MÔ PHỎNG</small>':'')+'</i>';
 }
 // Nhãn tên theo bảng nhân viên của dự án. Đứng gần nhau thì nhãn xếp chồng lên trên, không đè nhau.
 const tags=[];
 for(const a of walkers){
  const c=office.rows[a.id]?.crew;if(!c||!a.head)continue;
  const s=project([a.head[0],a.head[1]+.28,a.head[2]]);if(!s)continue;
  const alone=c.state==='lam'&&!(c.members?.length>1);
  const say=c.state==='lam'?(c.pct?c.pct+'% · ':'')+(alone||selectedRole===c.role?c.text:'đang làm cùng nhau'):c.state==='cho-anh'?'chờ anh':c.state==='loi'?'bị lỗi':'';
  const text=say.length>40?say.slice(0,39)+'…':say;
  tags.push({c,text,x:s[0],y:s[1],w:Math.max(c.name.length*7.5,text.length*6)+22,h:text?37:22});
 }
 const put=[];
 for(const g of tags.sort((p,q)=>q.y-p.y)){
  for(let k=0;k<8;k++){const hit=put.find(o=>Math.abs(o.x-g.x)<(o.w+g.w)/2&&g.y>o.y-o.h-2&&g.y-g.h-2<o.y);if(!hit)break;g.y=hit.y-hit.h-3}
  put.push(g);
  html+='<u class="'+g.c.state+(selectedRole===g.c.role?' on':'')+'" style="left:'+g.x.toFixed(0)+'px;top:'+g.y.toFixed(0)+'px">'+safe(g.c.name)+(g.text?'<small>'+safe(g.text)+'</small>':'')+'</u>';
 }
 const M=director.meeting;
 if(M){const s=project([-6.95,2.35,3.4]);if(s)html+='<b class="'+(M.demo?'':'real')+'" style="left:'+s[0].toFixed(0)+'px;top:'+s[1].toFixed(0)+'px">'+(M.demo?(M.phase==='ending'?'HỌP DEMO · KẾT THÚC':'HỌP DEMO · MÔ PHỎNG'):'PHỐI HỢP · việc thật từ dự án')+'</b>'}
 if(layer.innerHTML!==html)layer.innerHTML=html;
 const busy=walkers.filter(a=>a.activity&&a.activity!=='work'&&a.activity!=='returning').length;
 const chip=$('#simchip');chip.hidden=!busy&&!M;
 chip.textContent='HOẠT CẢNH TỰ DO · MÔ PHỎNG · không tạo việc, không tốn chi phí';
}
// Start after tour controls have loaded.
window.measure=async(seconds,q)=>{
 $('#quality').selectedIndex=q;resize();choose(0);bench=true;due=0;last=-100;times=[];
 await new Promise(r=>setTimeout(r,seconds*1000));bench=false;
 const fps=times.length?times.length*1000/times.reduce((a,b)=>a+b,0):0;
 return {resolution:[canvas.width,canvas.height],frames:times.length,fps:+fps.toFixed(2),p95:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],error:gl.getError()}
};
