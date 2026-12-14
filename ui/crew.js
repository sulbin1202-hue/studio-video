// Small orthographic 3D renderer. World coordinates: x right, y up, z toward camera.
(()=>{
const names=['Minh Anh','Tuấn','Thảo Vy','Khải','Gia Hân','Bảo','Ngọc Mai','Long'];
const tips=['Ai sẽ xem video này nhỉ?','Mình xem lại góc máy nhé!','Mở đầu bằng một câu hỏi nhé?','Cảnh này cần điểm nhấn gì?','Cắt theo nhịp nào đây?','Nghe thử tiếng hiện trường nhé!','Nhớ so thời lượng với brief nha.','Chọn ảnh bìa cùng mình nhé!'];
const colors=['#eb7082','#4fc6df','#df9762','#83b4ff','#b798ef','#5db99a','#eb759c','#ebbd65'];
const project=(x,y,z)=>[540+x-z*.14+Math.min(40,Math.max(0,z*.12)),206+z*.56-y];
const paint=(ctx,points,color)=>{
 ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.closePath();ctx.fillStyle=color;ctx.fill();
};
function model(ctx,X,Y,Z,angle=0){
 const faces=[],c=Math.cos(angle),s=Math.sin(angle);
 const world=(x,y,z)=>[X+c*x+s*z,Y+y,Z+c*z-s*x];
 function solid(x,y,z,w,h,d,color,n=4,taper=1){
  const ring=(height,k)=>Array.from({length:n},(_,i)=>{
   const a=(i+.5)*2*Math.PI/n,f=n===4?.7071:.5;
   return world(x+w*f*k*Math.cos(a),height,z+d*f*k*Math.sin(a));
  });
  const lo=ring(y,1),hi=ring(y+h,taper);
  function face(v,alpha){
   const pts=v.map(p=>project(...p)),[a,b,e]=pts;
   if((b[0]-a[0])*(e[1]-a[1])-(b[1]-a[1])*(e[0]-a[0])<=0)return;
   faces.push([v.reduce((t,p)=>t+p[2]+.56*p[1]+.14*p[0],0)/v.length,pts,color,alpha]);
  }
  face(hi,-.12);
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   face([lo[i],lo[j],hi[j],hi[i]],.18+.15*Math.cos((i+1)*2*Math.PI/n-angle));
  }
 }
 return [solid,()=>{faces.sort((a,b)=>a[0]-b[0]);for(const [,pts,col,t] of faces){
   paint(ctx,pts,col);paint(ctx,pts,t<0?'rgba(255,255,255,.14)':'rgba(10,21,51,'+t+')');
 }}];
}
function label(g,str,x,y,size,color){
 g.fillStyle=color;g.font='bold '+size+'px Segoe UI';g.textAlign='center';g.fillText(str,x,y);
}
function background(g){
 const sky=g.createLinearGradient(0,0,0,140);sky.addColorStop(0,'#728bbc');sky.addColorStop(1,'#ffd3a1');
 g.fillStyle=sky;g.fillRect(0,0,1080,500);
 for(let i=0;i<41;i++){
  const top=23+(i*73)%63;
  g.fillStyle=i%2?'#495982':'#60759a';g.fillRect(i*28,top,27,130);
  for(let j=0;j<4;j++){g.fillStyle='#ffe3ad';g.fillRect(i*28+6+j%2*11,top+8+(j>>1)*11,5,4)}
 }
 g.fillStyle='#182e45';for(let x=0;x<1080;x+=90)g.fillRect(x,0,6,130);
 g.fillRect(0,114,1080,386);g.fillRect(374,0,332,91);
 label(g,'B I N   /   S T U D I O',540,44,23,'#92f6d3');
 for(let j=0;j<14;j++)for(let i=-7;i<7;i++){
  const z=j*47-136,x=i*96;
  paint(g,[[x,z],[x+95,z],[x+95,z+46],[x,z+46]].map(([u,v])=>project(u,0,v)),(i+j)%2?'#455a71':'#485e77');
 }
 for(let i=0;i<8;i++){
  const x=(i-3.5)*121,[b,flush]=model(g,x,0,-75);
  for(const a of [-44,44])b(a,0,0,6,52,44,'#233749');
  b(0,52,0,110,6,52,'#e8ac78');b(0,58,-9,6,15,6,'#26364b');
  b(0,68,-9,61,37,6,'#18273c');b(0,71,-5,55,31,2,'#354768');
  for(let k=0;k<4;k++)b(-9+k*3,76+k*6,-3,25+k*5,2,1,k%2?colors[i]:'#cef2fa');
  b(0,58,13,41,3,13,'#cedee8');flush();
 }
 for(const x of [-482,482]){
  const [b,end]=model(g,x,0,116);b(0,0,0,41,44,41,'#e5ab85',9,1.2);
  for(let i=-2;i<=2;i++)b(i*9,38,i*4,23,75-Math.abs(i)*14,23,i%2?'#43aa8b':'#75d3a0',7,.16);
  end();
 }
 for(let i=0;i<4;i++){
  const x=(i-1.5)*244;
  const [b,end]=model(g,x,0,302);
  b(0,1,0,222,2,184,'#32495e',18);
  for(const side of [-1,1]){
   b(side*63,4,0,16,31,16,'#26334d');b(side*63,33,0,50,9,44,'#ce885c');
   b(side*63,39,-18,48,46,9,'#ba714c');
  }
  b(0,1,0,14,48,14,'#223349');b(0,49,0,77,7,74,'#fac18b',16);
  b(0,56,0,15,12,15,'#f8f0de',8);b(0,68,0,19,15,19,'#40aa86',8,.3);end();
 }
}
function person(g,x,z,i,t,sit,angle,wave,run,parcel){
 const female=i%2===0,skin=['#ffc69b','#db996d','#f5b487'][i%3],hair=['#392840','#282b44','#623e37','#342c36'][i%4];
 const suit=female?'#354783':'#294960',accent=colors[i],step=run?Math.sin(t*13):0;
 const [sx,sy]=project(x,0,z);
 g.fillStyle='#0a1e364d';g.beginPath();g.ellipse(sx,sy,27,10,0,0,7);g.fill();
 const [b,end]=model(g,x,sit?-9:Math.abs(step)*4,z,angle);
 for(const k of [-1,1]){
  const dz=k*step*17;
  if(sit)b(k*9,36,11,13,12,34,female?suit:'#26364d');
  for(let h=0;h<5;h++)b(k*9,(sit?13:5)+h*(sit?5:8)+Math.max(0,k*step)*7,sit?26:dz*(1-h/5),11,sit?7:10,12,female?skin:'#26364d',6);
  b(k*9,(sit?9:0)+Math.max(0,k*step)*7,sit?29:dz+4,13,7,21,'#20283e');
 }
 if(female)b(0,sit?33:23,sit?9:0,39,sit?18:28,sit?47:29,'#263663',8,.77);
 b(0,45,0,31,38,22,suit,8,1.24);b(0,58,12,4,25,3,'#fff6e9',4,4);
 b(0,71,16,5,10,3,accent);b(0,79,0,14,10,14,skin);
 for(const k of [-1,1]){
  const up=wave&&k===1,drink=sit&&k===-1;
  const handY=up?108+Math.sin(t*12)*5:drink?74+Math.sin(t*2+i)*7:parcel?65:49+Math.abs(step)*8;
  const handZ=up?6:drink?26:parcel?24:7-step*k*20;
  for(let h=0;h<6;h++){
   const a=h/6;b(k*(19+(up?17:2)*a),75+(handY-75)*a-7*Math.sin(a*Math.PI),handZ*a,12,11,12,suit,6);
  }
  b(k*(up?36:21),handY,handZ,11,11,12,skin,7);
  if(drink){b(-15,handY,30,14,15,14,'#fff4da',9,1.2);b(-15,handY+15,30,14,1,14,'#694033',9)}
 }
 if(parcel)b(0,59,28,40,26,4,'#ffb44d');
 const h=86+Math.sin(t*2+i)*1.4;
 b(0,h,-9,45,38,33,hair,10);
 if(female)b(0,h+24,-22,24,21,24,hair,9,.76);
 b(0,h,5,40,33,37,skin,10,1.13);
 end();
 const [cap,finish]=model(g,x,sit?-9:Math.abs(step)*4,z,angle);
 cap(0,h+27,1,49,14,49,hair,10,.72);
 if(female)cap(0,h+38,-13,22,12,22,hair,9,.7);
 finish();
 if(Math.cos(angle)>.45){
  for(const k of [-1,1]){
   const [u,v]=project(x+Math.cos(angle)*k*8+Math.sin(angle)*22,h+(sit?-9:Math.abs(step)*4)+14,z+Math.cos(angle)*22-Math.sin(angle)*k*8);
   g.fillStyle='#272138';g.beginPath();g.ellipse(u,v,2.3,3.4,0,0,7);g.fill();
   g.fillStyle='#fff';g.fillRect(u-1,v-2,1.5,1.5);
   g.fillStyle='#ec947c';g.fillRect(u-3,v+5,6,2);
   if(k===1){
    g.strokeStyle='#953f45';g.lineWidth=1.5;g.beginPath();g.arc(u-8,v+4,4,.3,2.9);g.stroke();
   }
  }
 }
}
window.BSCrew={names,mount(canvas,info,role,pick){
 const g=canvas.getContext('2d'),base=document.createElement('canvas');
 base.width=1080;base.height=500;background(base.getContext('2d'));
 const spots=names.map((_,i)=>[(i-3.5)*122,302]);
 let frame,last=-100,begin=performance.now(),wave=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const status=i=>info.jobs?.find(j=>j.role===i+1&&['PENDING','RUNNING','VALIDATING'].includes(j.status))?.status;
 function tick(now){
  if(!canvas.isConnected)return;
  frame=requestAnimationFrame(tick);
  if(now-last<50||document.hidden)return;last=now;
  const t=paused?0:(now-begin)/1000;
  g.drawImage(base,0,0);
  const team=names.map((name,i)=>{
   const job=status(i),x=(i-3.5)*122,peer=i%2?-1:1;
   const path=[[x,302],[x,140],[x,2],[x,2],[x,140],[x+peer*121,140],[x+peer*121,230],[x+peer*121,230],[x+peer*121,140],[x,140],[x,2],[x,2]];
   const phase=paused?2:t<2?t:2+(t-2)%9,n=Math.floor(phase),f=phase-n;
   const [a,b]=path[n],[c,d]=path[n+1];
   const X=job?a+(c-a)*f:x,Z=job?b+(d-b)*f:302;
   const run=job&&(a!==c||d!==b);
   return {i,name,job,X,Z,run,angle:run?Math.atan2(c-a,d-b):job?0:peer*.31+Math.sin(t*1.4+i)*.1,parcel:job&&n>=3&&n<=6};
  }).sort((a,b)=>a.Z-b.Z);
  for(const {i,X,Z,angle,job,run,parcel} of team){
   const receiving=!job&&status(i^1)&&t>=7&&(t-7)%9<1.8;
   person(g,X,Z,i,t,!job,angle,(i===role-1&&now<wave)||receiving,run,parcel||receiving);
   spots[i]=project(X,0,Z);
  }
  for(const {i,name,job} of team){
   const [x,y]=spots[i],chosen=i===role-1;
   g.fillStyle=chosen?'#95efd5':job?'#ffcc77':'#16273c';g.beginPath();g.roundRect(x-56,y+17,112,45,10);g.fill();
   label(g,name,x,y+35,15,chosen||job?'#122337':'#fff');
   label(g,job||info.roles[i],x,y+52,12,chosen||job?'#253953':'#aac8df');
  }
  const speaker=Math.floor(t/3)%8;
  if(!status(speaker)&&!status(speaker^1)&&t%3<2.5){
   const x=Math.max(96,Math.min(984,spots[speaker][0])),y=spots[speaker][1]-144;
   g.fillStyle='#fff7e5';g.beginPath();g.roundRect(x-94,y-20,188,29,10);g.fill();
   label(g,['Cà phê không?','Cho mình ít đá nhé!','Cảnh này đẹp ghê!','Ừ, ánh sáng rất đẹp.','Nghỉ một chút nha!','Nhạc gì chill nhỉ?','Bánh ngon quá!','Để mình pha trà.'][speaker],x,y,14,'#2d4054');
  }
 }
 canvas.onclick=e=>{
  const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*1080/rect.width,y=(e.clientY-rect.top)*500/rect.height;
  const hit=spots.map(([u,v],i)=>({i,u,v})).filter(({u,v})=>Math.abs(x-u)<56&&y>v-130&&y<v+62).sort((a,b)=>b.v-a.v)[0];
  if(hit)pick(hit.i+1);
 };
 tick(begin);
 return {stop:()=>cancelAnimationFrame(frame),greet(){wave=performance.now()+2400;return 'Chào Bin! '+tips[role-1]},pause(){paused=!paused;return paused},paused};
}};
})();
