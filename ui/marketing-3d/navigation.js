// Single-file aisle reservations. Only confirmed session members may use the meeting bay.
const walkers=seats.map(([, ,x,z])=>({x,z:z-.14,stand:0,yaw:0,step:0,walk:0,at:0,path:null,session:null}));
let moving=-1,navTime=0,demoMeeting=false;
const lane=new Float32Array(32),stride=new Float32Array(32);
// X/Z rectangles. Chair exclusion is released only by its own occupant.
const bounds=[
 ...seats.flatMap(([,,x,z],i)=>[[x,z+.53,1.08,.43,-1],[x,z-.24,.265,.27,i]]),
 [-6.95,3.4,1.88,2.06,-1],[6.95,1.5,1.80,1.58,-1],
 [7.05,3.66,1.82,.25,-1],[7,4.82,1.37,.5,-1],[-6.8,-.43,1.5,.415,-1]
];
function safeStep(i,x,z){
 const radius=.222;
 if(Math.abs(x)>8.72||z< -4.1||z>6.4)return false;
 for(const [cx,cz,dx,dz,owner] of bounds){
  if(i!==owner&&Math.hypot(Math.max(0,Math.abs(x-cx)-dx),Math.max(0,Math.abs(z-cz)-dz))<radius)return false;
 }
 return !walkers.some((w,j)=>j!==i&&Math.hypot(x-w.x,z-w.z)<.51);
}
function pathTo(i,slot){
 const [,,x,z]=seats[i],a=x-.59;
 return [[x,z-.14],[a,z-.14],[a,z-.92],
  [4.855,z-.92],[4.855,5.94],[-8.43+slot*.77,5.94]];
}
function rotateTo(a,b,s){return a+Math.max(-s,Math.min(s,Math.atan2(Math.sin(b-a),Math.cos(b-a))))}
function navigate(t,rows){
 const dt=Math.max(0,Math.min(.08,(t-navTime)/1000));navTime=t;
 const active=rows.find(r=>r.state==='COLLABORATING');
 const eligible=r=>r.state==='IDLE'||r.state==='OFFLINE';
 const group=demoMeeting?rows.filter(eligible).map(r=>r.role-1):active?rows.filter(r=>r.state==='COLLABORATING'&&r.session===active.session).map(r=>r.role-1).slice(0,4):[];
 const session=demoMeeting?'DEMO':active?.session;
 const needs=(w,i)=>group.length>=2&&group.includes(i)&&w.session===session&&w.slot===group.indexOf(i);
 if(moving<0){
  for(let i=walkers.length-1;i>=0;i--)if(walkers[i].path&&!needs(walkers[i],i)){moving=i;break}
  if(moving<0&&group.length>=2){
   const next=group.find(i=>!walkers[i].path);
   if(next!=null){
    moving=next;const w=walkers[next];w.slot=group.indexOf(next);w.path=pathTo(next,w.slot);w.session=session;
   }
  }
 }
 walkers.forEach((w,i)=>{
  w.walk=0;
  if(i===moving){
   const forward=needs(w,i)&&group.length>=2;
   if(!w.at&&!forward&&Math.hypot(w.x-w.path[0][0],w.z-w.path[0][1])<.001){
    w.yaw=rotateTo(w.yaw,0,dt*5);w.stand=Math.max(0,w.stand-dt*1.65);
    if(!w.stand){w.path=null;w.yaw=0;moving=-1}
   }else if(w.stand<1)w.stand=Math.min(1,w.stand+dt*1.65);
   else{
    const n=forward?Math.min(w.path.length-1,w.at+1):w.at;
    const [x,z]=w.path[n],dx=x-w.x,dz=z-w.z,d=Math.hypot(dx,dz);
    if(d<.001){
     if(forward&&n===w.path.length-1){
      w.yaw=rotateTo(w.yaw,Math.PI,dt*5);
      if(Math.cos(w.yaw)<-.999)moving=-1;
     }else w.at=forward?n:Math.max(0,w.at-1);
    }else{
     w.yaw=rotateTo(w.yaw,Math.atan2(dx,dz),dt*5);
     const angle=Math.atan2(dx,dz);
     const speed=Math.min(d,dt*1.32*Math.max(0,Math.cos(angle-w.yaw)));
     if(speed<.0001)w.walk=0;
     const nextX=w.x+dx*speed/d,nextZ=w.z+dz*speed/d;
     if(safeStep(i,nextX,nextZ)){
      w.x=nextX;w.z=nextZ;w.step+=speed*5.45;w.walk=Number(speed>.0001);
     }
    }
   }
  }
  lane.set([w.x,w.z,w.stand,w.yaw],i*4);stride.set([w.walk*Math.sin(w.step),w.walk*Math.cos(w.step),Number(demoMeeting&&needs(w,i)&&w.at===w.path?.length-1&&i===group[0]),0],i*4)
 });
}
const travelShader=`
uniform vec4 route[8],stride[8];
vec3 moveRig(vec3 P,int id,int bone){
 vec4 R=route[id];float s=smoothstep(0.,1.,R.z);
 if(bone==0)return P;
 float side=sign(pos.x-normAnchor.x),stepPhase=stride[id].x*side;
 float lift=max(0.,stride[id].y*side);
 vec3 q=P-vec3(normAnchor.x,0.,normAnchor.y);
 if(bone==15||bone==16){
  float v=clamp((q.z+.11)/.432,0.,1.);
  float a=asin(clamp(q.x/.195,-1.,1.));
  q.y=mix(q.y,1.043-.516*v,s);
  q.x=mix(q.x,(.192+.02*v)*sin(a),s);
  q.z=mix(q.z,(bone==16?-1.:1.)*(.167+.03*v)*cos(a),s);
 }else if(bone==5||bone==6){
  // Rotate the thigh cross-section intact, preserve calf depth.
  float u=clamp((q.z+.10)/.42,0.,1.);
  float leg=bone==5?.94-.42*u:pos.y;
  float depth=bone==5?pos.y-.56+.04*u:q.z-.32;
  q.z=mix(q.z,stepPhase*(1.-leg)*.245+depth,s);
  q.y=mix(q.y,max(.023,leg+lift*.071),s);
 }else{
  q.y+=s*(.37+.012*abs(stride[id].y));
  if(bone==3||bone==4){
   float a=smoothstep(.07,.23,q.z);
   float reach=q.z-.13;
   q.z=mix(q.z,.13+(q.y-.779)-stepPhase*.16,s*a);
   q.y=mix(q.y,1.149-reach*.86,s*a);
   q.x=mix(q.x,side*.241+(q.x-side*.16)*.44,s*a);
  }
 }
 q.xz=mat2(cos(R.w),-sin(R.w),sin(R.w),cos(R.w))*q.xz+R.xy;
 return q;
}`;
