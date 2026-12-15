// Single-file aisle reservations. Only confirmed session members may use the meeting bay.
const walkers=seats.map(([, ,x,z])=>({x,z:z-.14,stand:0,yaw:0,step:0,walk:0,at:0,path:null,session:null}));
let moving=-1,navTime=0;
const lane=new Float32Array(32),stride=new Float32Array(32);
function pathTo(i,slot){
 const [,,x,z]=seats[i],a=x-.59,b=z+1.26;
 return [[x,z-.14],[a,z-.14],[a,z-.92],
  [4.84,z-.92],[4.84,5.94],[-8.43+slot*.77,5.94]];
}
function rotateTo(a,b,s){return a+Math.max(-s,Math.min(s,Math.atan2(Math.sin(b-a),Math.cos(b-a))))}
function navigate(t,rows){
 const dt=Math.max(0,Math.min(.08,(t-navTime)/1000));navTime=t;
 const active=rows.find(r=>r.state==='COLLABORATING');
 const group=active?rows.filter(r=>r.state==='COLLABORATING'&&r.session===active.session).map(r=>r.role-1).slice(0,4):[];
 const needs=(w,i)=>group.length>=2&&group.includes(i)&&w.session===active?.session&&w.slot===group.indexOf(i);
 if(moving<0){
  for(let i=walkers.length-1;i>=0;i--)if(walkers[i].path&&!needs(walkers[i],i)){moving=i;break}
  if(moving<0&&group.length>=2){
   const next=group.find(i=>!walkers[i].path);
   if(next!=null){
    moving=next;const w=walkers[next];w.slot=group.indexOf(next);w.path=pathTo(next,w.slot);w.session=active.session;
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
     const speed=Math.min(d,dt*1.44);
     w.x+=dx*speed/d;w.z+=dz*speed/d;w.step+=speed*6;w.walk=1;
    }
   }
  }
  lane.set([w.x,w.z,w.stand,w.yaw],i*4);stride.set([w.walk*Math.sin(w.step),w.walk*Math.abs(Math.cos(w.step)),0,0],i*4)
 });
}
const travelShader=`
uniform vec4 route[8],stride[8];
vec3 moveRig(vec3 P,int id,int bone){
 vec4 R=route[id];float s=R.z;
 if(bone==0)return P;
 float side=sign(pos.x-normAnchor.x),stepPhase=stride[id].x*side;
 vec3 q=P-vec3(normAnchor.x,0.,normAnchor.y);
 if(bone==5||bone==6){
  float u=bone==5?clamp((.57-pos.y)*2.+q.z*2.3,0.,1.):1.;
  float leg=bone==5?.94-.44*u:pos.y;
  q.z=mix(q.z,stepPhase*(1.-leg)*.295+.012+max(0.,q.z-.365),s);
  q.y=mix(q.y,leg+max(stepPhase,0.)*.073,s);
 }else{
  q.y+=s*(.37+.012*stride[id].y);
  if(bone==3||bone==4){
   float a=clamp((q.z+.03)*2.,0.,1.);
   q.z=mix(q.z,q.z*(1.-a)-stepPhase*a*.16,s);q.y-=.265*s*a;
  }
 }
 q.xz=mat2(cos(R.w),-sin(R.w),sin(R.w),cos(R.w))*q.xz+R.xy;
 return q;
}`;
