// Kinematic demo in a dedicated frame. Seconds are independent of frame rate.
const tourMode=location.hash==='#demo';
const tourSteps=[
 [0,'Nhận brief','Minh Anh phân công video giới thiệu một bộ PC mới.'],
 [5,'Di chuyển','Cả tám người rời bàn và tập trung họp.'],
 [23,'Họp nhanh','Minh Anh thống nhất thông điệp với cả nhóm.'],
 [27,'Chia việc','Chuyển từng phần việc cho người phụ trách.'],
 [39,'Về bàn','Nhóm sản xuất bắt đầu triển khai.'],
 [57,'Kịch bản và hình ảnh','Tuấn chọn góc máy, Thảo Vy viết lời, Khải lên danh sách cảnh.'],
 [63,'Dựng và âm thanh','Gia Hân ghép cảnh, Bảo cân tiếng.'],
 [69,'Kiểm tra và bàn giao','Ngọc Mai soát bản dựng, Long chuẩn bị bản nháp để Bin duyệt.'],
 [75,'Hoàn tất demo','Không có video nào được tạo hoặc đăng.']
];
const transfers=[[0,1,'Brief'],[1,2,'Cảnh quay'],[2,3,'Kịch bản'],[3,4,'Shot list'],[4,5,'Bản dựng'],[5,6,'Âm thanh'],[6,7,'Bản QA'],[7,0,'Bản chờ duyệt']];
function routeAt(i,s){
 const [,,x,z]=seats[i],side=Math.sign(x);
 const slot=[2,3,0,1,2,3,0,1][i];
 const aisle=side*4.72,exit=x+side*.59,at=side*(.5+slot*.9);
 const path=[[x,z-.14],[exit,z-.14],[exit,z-.92],[aisle,z-.92],[aisle,6.12],[at,6.12]];
 const speed=1.38;
 // Queue each pair at the common corner, from the innermost place outwards.
 const delay=9.65+slot*1.18-(.59+.78+Math.abs(aisle-exit)+6.12-z+.92)/speed;
 const t=Math.min(s-5,57-s)-delay;
 const stand=Math.min(1,Math.max(0,t/.65));
 let distance=Math.max(0,t-.65)*speed,walked=0;
 const back=s>=39;
 for(let j=1;j<path.length;j++){
  const [a,b]=path[j-1],[c,d]=path[j],dx=c-a,dz=d-b,len=Math.hypot(dx,dz);
  if(distance<len){
   const f=distance/len;
   const angle=Math.atan2(dx,dz)+(back?Math.PI:0);
   const next=path[j+1];
   const end=next?Math.atan2(next[0]-c,next[1]-d)+(back?Math.PI:0):-side*.56;
   const yaw=rotateTo(angle,end,Math.max(0,1-(len-distance)/.4)*Math.PI);
   return {x:a+dx*f,z:b+dz*f,stand,yaw:j===1?yaw*stand:yaw,walk:Number(t>.65),step:(walked+distance)*5.45};
  }
  walked+=len;distance-=len;
 }
 return {x:at,z:6.12,stand:1,yaw:-side*.56,walk:0,step:0};
}
const tour={time:0,prev:null,index:-1,paused:false,speed:1,link:null};
function tourPose(){
 const meeting=tour.index===2||tour.index===3;
 walkers.forEach((w,i)=>{
  const r=routeAt(i,tour.time),home=deskSeat(i);
  w.manual=true;w.yaw=r.yaw;w.sit=1-r.stand;w.seatH=home.h;w.speed=r.walk?.9:0;w.dist=r.step/5.45;
  if(r.stand===0&&!r.walk){w.x=home.x;w.z=home.z}else{w.x=r.x;w.z=r.z}
  const st=office.rows[i]?.state;
  w.anim=r.stand>.5?(meeting?'chat':'idle'):(WORK_ANIM[st]||'relax');
  w.talking=meeting&&r.stand>.9&&i===(tour.index===2?0:Math.floor(tour.time*.6)%8);
  w.look=meeting&&r.stand>.9?walkers[tour.index===2?0:Math.floor(tour.time*.6)%8].head:null;
  w.bubble='';
 });
}
function demoFrame(t){
 const dt=tour.prev==null?0:Math.min(.15,Math.max(0,(t-tour.prev)/1000));
 tour.prev=t;
 if(!tour.paused)tour.time=Math.min(75,tour.time+dt*tour.speed);
 const s=tour.time,step=tourSteps.findLastIndex(v=>s>=v[0]);
 if(step!==tour.index){
  tour.index=step;
  const [at,title,desc]=tourSteps[step];
  $('#caption').textContent=title+' · '+desc;
  const types=['planning','doc','kich-ban','design','design','giong','review','kich-ban'];
  const jobs=types.map((type,i)=>({role:i+1,status:step===8?'COMMITTED':step===0&&i?'PENDING':'RUNNING',type,started:0,
   ...(step>=1&&step<=4?{session:'DEMO',members:[1,2,3,4,5,6,7,8]}:{})}));
  update(normalize({demo:true,online:true,title:'Demo · Giới thiệu PC',jobs}));
  target=[ [0,1,1.25,.04,.25,12],[0,0,2.1,.02,.79,14],[0,1.1,6.1,0,.14,5.7],[0,1.1,6.1,0,.14,5.7],[0,0,2.1,.02,.79,14],[-2.25,1.02,1.6,.05,.26,5.2],[2.2,1.08,0,0,.18,3.5],[2.25,1.08,2.54,0,.17,3.7],[0,1,1.25,.04,.25,12]][step].slice();
 }
 if(s>=75)tour.paused=true;
 $('#hold').textContent=s>=75?'Xem lại':tour.paused?'Tiếp tục':'Tạm dừng';
 $('#playhead').value=s;$('#seconds').textContent=Math.floor(s)+' / 75 s';
 tour.link=step===3?transfers[Math.floor((s-27)/1.5)]:null;
 if(tour.link){
  const [a,b,text]=tour.link;
  $('#caption').textContent=seats[a][0]+'  →  '+seats[b][0]+'   ·   '+text;
 }
 tourPose();
}
function labels(){
 const layer=$('#markers');
 const tag=(node,x,y)=>{node.style.left=x+'px';node.style.top=y+'px'};
 screen.forEach(([x,y,r,w],i)=>{
  const node=layer.children[i];node.hidden=w<=0||tour.index!==2&&tour.index!==3;
  node.className=tour.link?.includes(i)?'active':'';
  tag(node,x,y-r*.54);
 });
 const item=$('#envelope');item.hidden=!tour.link;
 if(tour.link){
  const [a,b]=tour.link,[x,y]=screen[a],[u,v]=screen[b],f=(tour.time-27)%1.5/1.5;
  tag(item,x+(u-x)*f,y+(v-y)*f+93-22*sin(pi*f));
 }
}
function initTour(){
 document.body.classList.add('tour');
 motion=true;
 const layer=document.createElement('div');layer.id='markers';$('main').append(layer);
 seats.forEach(([name])=>block(layer,'span',name));
 block(layer,'strong','✉').id='envelope';
 const bar=document.createElement('div');bar.id='tourbar';
 bar.innerHTML='<b>DEMO · 0 TOKEN</b><span id="caption">Đang tải văn phòng…</span><div><button id="hold">Tạm dừng</button><button id="again">Từ đầu</button><button id="meet">Đến đoạn họp</button><input id="playhead" aria-label="Tua demo" type="range" min="0" max="75" step=".1"><span id="seconds"></span><select id="rate" aria-label="Tốc độ"><option value="1">1×</option><option value="1.5">1,5×</option><option value="2">2×</option></select></div>';
 document.body.append(bar);
 const seek=value=>{tour.time=value;tour.prev=null;tour.index=-1;dirty=true};
 $('#hold').onclick=()=>{if(tour.time>=75)seek(0);tour.paused=!tour.paused;tour.prev=null};
 $('#again').onclick=()=>{seek(0);tour.paused=false};
 $('#meet').onclick=()=>{seek(23);tour.paused=false};
 $('#playhead').oninput=e=>seek(+e.target.value);
 $('#rate').onchange=e=>tour.speed=+e.target.value;
 document.addEventListener('visibilitychange',()=>tour.prev=null);
 window.onkeydown=null;canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onwheel=null;
 resize();
}
if(tourMode)initTour();
requestAnimationFrame(tick);
