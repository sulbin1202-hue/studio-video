// H7-ANIM-01 · Skeleton, poses and GPU skinning for the eight hamsters.
// Pose = named joint angles (radians). Targets come from posture + locomotion + action
// layers and are smoothed every frame, so any change of state blends instead of snapping.
const POSE_KEYS=['lift','fwd','pelvisPitch','pelvisRoll','pelvisYaw','spinePitch','spineYaw','spineRoll','headPitch','headYaw','headRoll','jaw',
 'shLp','shLr','shLy','elL','hdLp','hdLr','shRp','shRr','shRy','elR','hdRp','hdRr',
 'hipLp','hipLr','knL','ftL','hipRp','hipRr','knR','ftR','eyeL','eyeR','earL','earR','cup','book','phone','nose'];
const FAST_KEYS=new Set(['nose','lift','pelvisRoll','spineYaw','hipLp','hipLr','knL','ftL','hipRp','hipRr','knR','ftR','jaw','eyeL','eyeR','hdLp','hdRp']);
// Hamster rest pose = sitting up on the haunches, paws together at the chest (the modelled pose).
function restPose(){const P={};for(const k of POSE_KEYS)P[k]=0;P.eyeL=P.eyeR=1;return P}
// ---------- 4x4 column-major math ----------
function m4mul(a,b,o=new Float32Array(16)){
 for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
 return o;
}
function m4local(px,py,pz,rx,ry,rz,ox,oy,oz,sx,sy,sz,o=new Float32Array(16)){
 const cx=cos(rx),sx_=sin(rx),cy=cos(ry),sy_=sin(ry),cz=cos(rz),sz_=sin(rz);
 // R = Ry * Rx * Rz
 const r00=cy*cz+sy_*sx_*sz_,r01=-cy*sz_+sy_*sx_*cz,r02=sy_*cx;
 const r10=cx*sz_,r11=cx*cz,r12=-sx_;
 const r20=-sy_*cz+cy*sx_*sz_,r21=sy_*sz_+cy*sx_*cz,r22=cy*cx;
 o[0]=r00*sx;o[1]=r10*sx;o[2]=r20*sx;o[3]=0;
 o[4]=r01*sy;o[5]=r11*sy;o[6]=r21*sy;o[7]=0;
 o[8]=r02*sz;o[9]=r12*sz;o[10]=r22*sz;o[11]=0;
 o[12]=px+ox-(o[0]*px+o[4]*py+o[8]*pz);o[13]=py+oy-(o[1]*px+o[5]*py+o[9]*pz);o[14]=pz+oz-(o[2]*px+o[6]*py+o[10]*pz);o[15]=1;
 return o;
}
function m4point(m,x,y,z){return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]}
// Bone → [rx,ry,rz, ox,oy,oz, sx,sy,sz]
function boneArgs(b,P){
 switch(b){
  case 1:return [P.pelvisPitch,P.pelvisYaw,P.pelvisRoll,0,P.lift,P.fwd,1,1,1];
  case 2:return [P.spinePitch,P.spineYaw,P.spineRoll,0,0,0,1,1,1];
  case 3:return [P.headPitch,P.headYaw,P.headRoll,0,0,0,1,1,1];
  case 4:return [P.jaw,0,0,0,0,0,1,1,1];
  case 5:return [P.shLp,P.shLy,P.shLr,0,0,0,1,1,1];
  case 6:return [P.elL,0,0,0,0,0,1,1,1];
  case 7:return [P.hdLp,0,P.hdLr,0,0,0,1,1,1];
  case 8:return [P.shRp,P.shRy,P.shRr,0,0,0,1,1,1];
  case 9:return [P.elR,0,0,0,0,0,1,1,1];
  case 10:return [P.hdRp,0,P.hdRr,0,0,0,1,1,1];
  case 11:return [P.hipLp,0,P.hipLr,0,0,0,1,1,1];
  case 12:return [P.knL,0,0,0,0,0,1,1,1];
  case 13:return [P.ftL,0,0,0,0,0,1,1,1];
  case 14:return [P.hipRp,0,P.hipRr,0,0,0,1,1,1];
  case 15:return [P.knR,0,0,0,0,0,1,1,1];
  case 16:return [P.ftR,0,0,0,0,0,1,1,1];
  case 17:return [0,0,0,0,0,0,1,Math.max(.06,P.eyeL),1];
  case 18:return [0,0,0,0,0,0,1,Math.max(.06,P.eyeR),1];
  case 19:return [0,0,-P.earL,0,0,0,1,1,1];
  case 20:return [0,0,P.earR,0,0,0,1,1,1];
  case 21:{const s=Math.max(0,Math.min(1,P.cup));return [0,0,0,0,0,0,s,s,s]}
  case 22:{const s=Math.max(0,Math.min(1,P.book));return [0,0,0,0,0,0,s,s,s]}
  case 23:{const s=Math.max(0,Math.min(1,P.phone));return [0,0,0,0,0,0,s,s,s]}
  case 24:return [.35*P.nose,0,0,0,.004*P.nose,.002*P.nose,1+.05*P.nose,1-.03*P.nose,1];
 }
 return [0,0,0,0,0,0,1,1,1];
}
const _loc=new Float32Array(16);
function skeletonMatrices(P,x,z,yaw,out){
 for(let b=0;b<BONES.length;b++){
  const [,parent,[px,py,pz]]=BONES[b];
  if(b===0){m4local(0,0,0,0,yaw,0,x,0,z,1,1,1,out[0]);continue}
  const a=boneArgs(b,P);
  m4local(px,py,pz,a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8],_loc);
  m4mul(out[parent],_loc,out[b]);
 }
 return out;
}
// ---------- Arm reach solver (cached), used to place paws on keyboards, cups, books ----------
const reachCache=new Map(),_chain=Array.from({length:BONES.length},()=>new Float32Array(16));
function handPoint(P,side){
 const M=skeletonMatrices(P,0,0,0,_chain),b=side<0?10:7;
 return m4point(M[b],side*HAND[0],HAND[1],HAND[2]);
}
function solveArm(base,side,target,key){
 if(key&&reachCache.has(key))return reachCache.get(key);
 const s=side<0?'R':'L',P={...base};
 const names=['sh'+s+'p','sh'+s+'r','sh'+s+'y','el'+s];
 const prior=[null,0,0,null];
 const cost=()=>{const h=handPoint(P,side);let c=(h[0]-target[0])**2+(h[1]-target[1])**2+(h[2]-target[2])**2;
  for(let k=0;k<4;k++)if(prior[k]!=null)c+=.0015*(P[names[k]]-prior[k])**2;
  if(P[names[3]]>0)c+=P[names[3]]**2;return c};
 let step=.4;
 for(let it=0;it<160&&step>.002;it++){
  let improved=false;
  for(const n of names){
   const c0=cost(),v=P[n];
   P[n]=v+step;const c1=cost();
   P[n]=v-step;const c2=cost();
   if(c1<c0&&c1<=c2){P[n]=v+step;improved=true}else if(c2<c0){P[n]=v-step;improved=true}else P[n]=v;
  }
  if(!improved)step*=.5;
 }
 const out=Object.fromEntries(names.map(n=>[n,P[n]]));
 if(key)reachCache.set(key,out);
 return out;
}
// ---------- Pose layers ----------
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
// On a chair a hamster simply sits up on its haunches on the seat.
function sitPose(P,h){P.lift=h-.005;P.pelvisPitch=-.04;P.spinePitch=.04}
function blendPose(A,B,f){const P={};for(const k of POSE_KEYS)P[k]=A[k]+(B[k]-A[k])*f;return P}
// Real hamster gait: drops onto all four paws, body low and level, quick short trotting steps
// (diagonal pairs), small bounce and waddle, head up and nose forward. w = 0..1 blends from sitting up.
function walkLayer(P,a,w){
 const S=.3,phi=a.dist/S*2*pi,sw=sin(phi),cw=cos(phi),q=w*w*(3-2*w);
 const lean=1.32*q;
 P.pelvisPitch+=lean;P.spinePitch+=.18*q;P.headPitch-=(lean+.18*q)*.95;
 P.lift+=.02*q+.014*q*Math.abs(sw);
 // Hind legs: stance found by fitting heel and toes flat on the floor at this lean; swing lifts the foot.
 P.hipLp+=-.55*q+.32*q*sw;P.hipRp+=-.55*q-.32*q*sw;
 P.knL+=-.5*q+.7*q*Math.max(0,-cw);P.knR+=-.5*q+.7*q*Math.max(0,cw);
 P.ftL+=-.25*q;P.ftR+=-.25*q;
 // Forelegs reach the floor in diagonal pairs with the hind legs (left front with right hind).
 const down=-(lean+.18*q)+.28*q;
 P.shLp+=down-.4*q*sw;P.shRp+=down+.4*q*sw;
 P.elL+=ELBOW_LIFT*q*Math.max(0,cw);P.elR+=ELBOW_LIFT*q*Math.max(0,-cw);
 P.hdLp+=-.6*q;P.hdRp+=-.6*q;
 P.pelvisRoll+=.05*q*cw;P.spineRoll-=.04*q*cw;P.spineYaw+=.05*q*sw;
 P.earL-=.12*q;P.earR-=.12*q;P.nose+=.6*q*Math.max(0,sin(phi*2.3));
}
const ELBOW_LIFT=-.45;
let _reachCtx='';
function applyReach(P,side,target,key){Object.assign(P,solveArm(P,side,target,key+_reachCtx))}
const ANIMS={
 idle(P,a,t){P.pelvisRoll+=.025*sin(t*.45+a.id);P.hipLr+=.02*sin(t*.45+a.id);P.hipRr+=.02*sin(t*.45+a.id);P.headYaw+=.25*sin(t*.31+a.id*2)},
 relax(P,a,t){P.pelvisPitch-=.1;P.spinePitch-=.06;P.headYaw+=.35*sin(t*.23+a.id);P.headPitch-=.05;P.headRoll+=.06*sin(t*.4)},
 lookAround(P,a,t){P.headYaw+=.75*sin(t*.55+a.id);P.headPitch+=.12*sin(t*.37)-.05;P.spineYaw+=.15*sin(t*.55+a.id)},
 type(P,a,t){
  P.spinePitch+=.12;P.headPitch+=.08;
  const tapL=.012*Math.max(0,sin(t*15+a.id)),tapR=.012*Math.max(0,sin(t*13.3+a.id+1.7));
  applyReach(P,1,[.1,.8,.38],'typeL'+a.seatKey);applyReach(P,-1,[-.1,.8,.38],'typeR'+a.seatKey);
  P.hdLp-=tapL*12;P.hdRp-=tapR*12;P.headYaw+=.08*sin(t*.4+a.id);
 },
 slowType(P,a,t){ANIMS.type(P,a,t*.45);P.spinePitch-=.04},
 mouse(P,a,t){
  P.spinePitch+=.1;P.headPitch+=.06;
  applyReach(P,1,[.12,.8,.34],'restL'+a.seatKey);applyReach(P,-1,[-.27,.8,.36],'mouseR'+a.seatKey);
  P.shRy+=.06*sin(t*2.3);P.elR+=.05*sin(t*3.1);P.headYaw-=.05;
 },
 readScreen(P,a,t){
  P.spinePitch+=.16;P.headPitch+=.04;
  applyReach(P,1,[.05,P.lift+.63,.25],'chinL'+a.seatKey);applyReach(P,-1,[-.26,.8,.36],'mouseR'+a.seatKey);
  P.headRoll+=.08;P.shRy+=.03*sin(t*1.3);
 },
 think(P,a,t){
  P.pelvisPitch-=.06;applyReach(P,-1,[-.04,P.lift+.62,.26],'chinR'+a.seatKey);
  P.headPitch-=.15+.05*sin(t*.5);P.headYaw+=.3*sin(t*.3+a.id);P.headRoll-=.08;
 },
 write(P,a,t){
  P.spinePitch+=.16;P.headPitch+=.35;P.headYaw+=.25;
  applyReach(P,1,[.34,.79,.36],'writeL'+a.seatKey);applyReach(P,-1,[-.12,.8,.34],'restR'+a.seatKey);
  P.hdLr+=.12*sin(t*7);P.shLy+=.04*sin(t*3);
 },
 attention(P,a,t){P.spinePitch+=.04;P.headPitch-=.02;P.earL=P.earR=.18;applyReach(P,1,[.14,.8,.3],'restL'+a.seatKey);applyReach(P,-1,[-.14,.8,.3],'restR'+a.seatKey)},
 wait(P,a,t){P.pelvisPitch-=.12;P.spinePitch-=.05;P.shLp=-.75;P.shRp=-.75;P.shLr=.32;P.shRr=-.32;P.shLy=-.5;P.shRy=.5;P.elL=-1.9;P.elR=-1.9;P.headYaw+=.2*sin(t*.3);P.headRoll+=.05},
 blocked(P,a,t){applyReach(P,-1,[-.1,P.lift+.82,.14],'scratch'+(a.sit>.5?'s':'t')+a.seatKey);P.hdRp+=.25*sin(t*6);P.headRoll+=.12;P.headPitch+=.08;P.earL=P.earR=-.15},
 sad(P,a,t){P.spinePitch+=.22;P.headPitch+=.4;applyReach(P,1,[.1,P.lift+.68,.24],'sadL'+a.seatKey);applyReach(P,-1,[-.1,P.lift+.68,.24],'sadR'+a.seatKey);P.earL=P.earR=-.35},
 happy(P,a,t){P.pelvisPitch-=.08;P.headPitch-=.12;P.headRoll+=.08*sin(t*1.2);P.earL=P.earR=.2;P.shLp=P.shRp=-.3;P.elL=P.elR=-1.1},
 stretch(P,a,t){
  const f=.5-.5*cos(Math.min(1,(t-a.animT)/1.2)*pi);
  P.shLp=P.shRp=-2.85*f-.1*(1-f);P.shLr=.25;P.shRr=-.25;P.elL=P.elR=-.25;P.spinePitch-=.22*f;P.headPitch-=.3*f;
  P.jaw=.3*f*Math.max(0,sin((t-a.animT)*1.1));P.eyeL=P.eyeR=1-.9*f;P.earL=P.earR=-.2*f;
 },
 drink(P,a,t){
  P.cup=1;const c=(t-a.animT)%5,up=c<1.6?0:c<2.4?ease((c-1.6)/.8):c<3.6?1:1-ease((c-3.6)/.8);
  const low=solveArm(P,-1,[-.1,P.lift+.4,.3],'cupLow'+_reachCtx),high=solveArm(P,-1,[-.03,P.lift+.56,.3],'cupHigh'+_reachCtx);
  for(const k in low)P[k]=low[k]+(high[k]-low[k])*up;
  P.hdRp-=.25*up;P.headPitch-=.18*up;P.eyeL=P.eyeR=1-.7*up;
 },
 read(P,a,t){
  P.book=1;P.spinePitch+=.1;P.headPitch+=.42;
  applyReach(P,1,[.09,P.lift+.42,.3],'bookL'+(a.sit>.5));applyReach(P,-1,[-.07,P.lift+.42,.3],'bookR'+(a.sit>.5));
  P.hdLr-=.5;P.hdLp-=.25;P.hdRp-=.2;
  if(((t-a.animT)%9)>8.4)P.hdRr-=.5;P.headYaw+=.06*sin(t*.9);
 },
 browse(P,a,t){
  const c=(t-a.animT)%9;
  if(c<3){applyReach(P,-1,[-.12,P.lift+.74,.36],'shelf');P.headPitch-=.25;P.headYaw+=.3*sin(t*.8)}
  else ANIMS.read(P,a,t);
 },
 phone(P,a,t){
  P.phone=1;P.headPitch+=.4;P.spinePitch+=.06;
  applyReach(P,-1,[-.05,P.lift+.45,.3],'phoneR'+(a.sit>.5));applyReach(P,1,[.04,P.lift+.42,.29],'phoneL'+(a.sit>.5));
  P.hdRp+=.04*Math.max(0,sin(t*9));P.headYaw+=.06*sin(t*.4);
  if(((t-a.animT)%11)>9.5){P.jaw=.12;P.eyeL=P.eyeR=.6}
 },
 chat(P,a,t){
  if(a.talking){
   P.shLp=-.55+.22*sin(t*2.1);P.elL=-1.05+.3*sin(t*2.6+1);P.shRp=-.45+.2*sin(t*1.7+2);P.elR=-.95+.3*sin(t*2.2);
   P.shLr=.3;P.shRr=-.3;P.hdLr=.3*sin(t*2);P.hdRr=-.3*sin(t*1.8);P.headRoll+=.06*sin(t*1.3);P.spineYaw+=.05*sin(t*.9);
  }else{P.shLp=P.shRp=-.25;P.elL=P.elR=-.9;P.shLr=.18;P.shRr=-.18;P.headRoll+=.08*sin(t*.5+a.id)}
 },
 talkSeated(P,a,t){if(a.talking){P.shLp=-.7+.2*sin(t*2);P.elL=-1.1+.25*sin(t*2.4);P.shLr=.3;P.hdLr=.3*sin(t*2)}P.headRoll+=.05*sin(t*.7)},
 meeting(P,a,t){
  applyReach(P,1,[.14,.79,.3],'meetL');applyReach(P,-1,[-.14,.79,.3],'meetR');
  if(a.talking){P.shRp=-.9+.25*sin(t*2.2);P.elR=-1.0+.3*sin(t*2.7);P.shRr=-.35;P.hdRr=-.3*sin(t*2)}
 },
 present(P,a,t){
  const c=(t-a.animT)%10;
  if(c<4){P.shRp=-1.1-.25*sin(t*1.4);P.shRr=-.9;P.elR=-.3;P.spineYaw-=.25;P.headYaw-=.35}
  else{P.shLp=-.6+.2*sin(t*2);P.elL=-1.1+.3*sin(t*2.5);P.shRp=-.5+.2*sin(t*1.7);P.elR=-1+.3*sin(t*2.2);P.shLr=.3;P.shRr=-.3}
 },
 wave(P,a,t){P.shRp=-2.5;P.shRr=-.35;P.elR=-.7+.35*sin(t*9);P.hdRr=.3*sin(t*9);P.headRoll+=.1;P.earL=P.earR=.2}
};
// ---------- Per-frame update ----------
const charMats=Array.from({length:8},()=>Array.from({length:BONES.length},()=>new Float32Array(16)));
const boneData=new Float32Array(8*BONES.length*16);
function targetPose(a,t){
 const stand=restPose(),s=ease(a.sit);
 let P=stand;
 if(s>0){const S=restPose();sitPose(S,a.seatH);P=blendPose(stand,S,s)}
 const rise=sin(pi*Math.max(0,Math.min(1,a.sit)));
 if(a.sit>0&&a.sit<1){P.spinePitch+=.5*rise;P.headPitch-=.3*rise;P.shLp-=.35*rise;P.shRp-=.35*rise}
 P.spinePitch+=.012*sin(t*1.7+a.id);P.lift+=.002*sin(t*1.7+a.id);
 const anim=a.anim&&ANIMS[a.anim];
 const walking=a.speed>.02&&a.sit<.05;
 _reachCtx='|'+Math.round(a.sit*4)+'|'+a.seatH;
 if(anim&&!walking)anim(P,a,t);
 if(walking)walkLayer(P,a,Math.min(1,a.speed/.35));
 // Head look-at in body space.
 if(a.look&&!walking){
  const dx=a.look[0]-a.x,dz=a.look[2]-a.z,want=angleDiff(a.yaw,Math.atan2(dx,dz));
  const yaw=Math.max(-1.25,Math.min(1.25,want));
  P.headYaw=yaw*.8;P.spineYaw+=yaw*.22;
  const dist=Math.hypot(dx,dz)||1,hy=.74+(a.sit>.5?a.seatH:0);
  P.headPitch+=Math.max(-.4,Math.min(.4,-(a.look[1]-hy)/dist*.8));
 }
 if(a.talking&&a.anim!=='stretch')P.jaw=.17*Math.max(0,sin(t*11.5+a.id))*(.55+.45*sin(t*2.9));
 if(a.nod>0)P.headPitch+=.22*sin((t-a.nodStart)*10)*Math.min(1,a.nod*3);
 // Blink.
 if(t>a.blinkAt){a.blinkAt=t+2+Math.random()*4.5;a.blinkStart=t}
 const bl=t-a.blinkStart;if(bl>=0&&bl<.16){const k=1-sin(bl/.16*pi);P.eyeL=Math.min(P.eyeL,k);P.eyeR=Math.min(P.eyeR,k)}
 if(t>a.earAt){a.earAt=t+3+Math.random()*7;a.earStart=t}
 // Nose twitch: hamsters sniff in quick bursts.
 if(sin(t*.63+a.id*1.7)>.15)P.nose+=.55*Math.max(0,sin(t*17+a.id));
 const er=t-a.earStart;if(er>=0&&er<.35){P.earL+=.25*sin(er/.35*pi*2);P.earR+=.15*sin(er/.35*pi*2)}
 return P;
}
function updateCharacters(dt,t){
 walkers.forEach((a,i)=>{
  if(!a.pose)a.pose=targetPose(a,t);
  if(a.nod>0)a.nod=Math.max(0,a.nod-dt);
  const T=targetPose(a,t);
  const walking=a.speed>.02;
  const kSlow=1-Math.exp(-dt*7),kFast=1-Math.exp(-dt*(walking?28:16));
  for(const k of POSE_KEYS)a.pose[k]+=(T[k]-a.pose[k])*(FAST_KEYS.has(k)?kFast:kSlow);
  if(a.blinkStart!=null&&t-a.blinkStart<.16){a.pose.eyeL=T.eyeL;a.pose.eyeR=T.eyeR}
  const M=skeletonMatrices(a.pose,a.x,a.z,a.yaw,charMats[i]);
  for(let b=0;b<BONES.length;b++)boneData.set(M[b],(i*BONES.length+b)*16);
  a.head=m4point(M[3],0,.76,.03);
 });
}
// ---------- GPU ----------
let charGL=null;
const FUR_SHELLS=[6,10,16,24];
function initCharacters(fragmentSource){
 const prog=gl.createProgram();
 const add=(kind,src)=>{const s=gl.createShader(kind);gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(prog,s)};
 add(gl.VERTEX_SHADER,`
layout(location=0)in vec3 pos;layout(location=1)in vec3 norm;layout(location=2)in vec3 color;layout(location=3)in float mat;layout(location=4)in vec2 uv;layout(location=5)in vec2 rig;
uniform vec3 eye,right,up,dir;uniform vec2 zoom;uniform highp sampler2D bones;uniform int shells;
out vec3 p,n,c;flat out int m;out vec2 t;flat out int personID;out vec3 rp;out float sh;
void main(){
 int ch=int(rig.x+.5),b=int(rig.y+.5)*4;
 mat4 M=mat4(texelFetch(bones,ivec2(b,ch),0),texelFetch(bones,ivec2(b+1,ch),0),texelFetch(bones,ivec2(b+2,ch),0),texelFetch(bones,ivec2(b+3,ch),0));
 // Fur shells: instance k pushes the fur skin out along its normal by uv.x (local fur length),
 // bending the tips down and back as hamster fur lies.
 vec3 P=pos;float h=0.;
 if(shells>0){h=float(gl_InstanceID+1)/float(shells);P+=(norm*(1.-.35*h)+vec3(0.,-.45,-.3)*h)*h*uv.x;}
 vec4 w=M*vec4(P,1.);vec3 a=w.xyz-eye;float d=dot(a,dir);
 gl_Position=vec4(dot(a,right)*zoom.x,dot(a,up)*zoom.y,1.001*d-.08,d);
 p=w.xyz;n=mat3(M)*norm;c=color;m=shells>0?23:int(mat);t=vec2(pos.x*1.7+pos.z*1.1,pos.y*1.9);personID=ch+1;rp=pos;sh=h;
}`);
 add(gl.FRAGMENT_SHADER,fragmentSource);
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
 const mesh=buildCharacters();
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 // Layout: opaque parts, fur skin (also drawn as shells), transparent parts.
 const O=mesh.opaque.length,F=mesh.fur.length,T=mesh.transparent.length,data=new Float32Array(O+F+T);
 data.set(mesh.opaque.data.subarray(0,O));data.set(mesh.fur.data.subarray(0,F),O);data.set(mesh.transparent.data.subarray(0,T),O+F);
 gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 [3,3,3,1,2,2].forEach((n,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,64,[0,12,24,36,40,48][i])});
 gl.bindVertexArray(null);
 const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,BONES.length*4,8,0,gl.RGBA,gl.FLOAT,boneData);
 gl.activeTexture(gl.TEXTURE0);
 const loc={};const L=k=>k in loc?loc[k]:(loc[k]=gl.getUniformLocation(prog,k));
 gl.useProgram(prog);
 for(const [k,v] of [['bones',5],['atlas',0],['panorama',2],['surfaces',3]])gl.uniform1i(L(k),v);
 gl.useProgram(program);
 charGL={prog,vao,tex,L,opaque:(O+F)/16,furStart:O/16,fur:F/16,total:data.length/16,vertices:data.length/16};
}
function drawCharacters(pass,u){
 if(!charGL)return;
 const {prog,vao,tex,L}=charGL;
 gl.useProgram(prog);gl.bindVertexArray(vao);
 if(pass==='opaque'){
  gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,BONES.length*4,8,gl.RGBA,gl.FLOAT,boneData);gl.activeTexture(gl.TEXTURE0);
  for(const k of ['eye','dir','right','up'])gl.uniform3fv(L(k),u[k]);
  gl.uniform2fv(L('zoom'),u.zoom);gl.uniform1f(L('dusk'),u.dusk);gl.uniform1i(L('quality'),u.quality);
  gl.uniform1f(L('clockSec'),u.clock);gl.uniform1f(L('animate'),u.animate);gl.uniform1i(L('focusId'),selectedRole);
  gl.uniform4fv(L('action[0]'),blends);
  gl.uniform1i(L('shells'),0);
  gl.drawArrays(gl.TRIANGLES,0,charGL.opaque);
  // Fur shells per quality level (Low → Cinematic); alpha-to-coverage softens strand edges.
  const n=FUR_SHELLS[u.quality]||0;
  if(n&&charGL.fur){
   gl.uniform1i(L('shells'),n);gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
   gl.drawArraysInstanced(gl.TRIANGLES,charGL.furStart,charGL.fur,n);
   gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);gl.uniform1i(L('shells'),0);
  }
 }else if(charGL.total>charGL.opaque)gl.drawArrays(gl.TRIANGLES,charGL.opaque,charGL.total-charGL.opaque);
 gl.bindVertexArray(null);gl.useProgram(program);
}
