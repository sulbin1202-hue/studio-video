// Visual poses only. x = keyboard, y = pen/mouse, z = neck, w = attention cue.
const motions={
 IDLE:[0,0,.13,0],TASK_ASSIGNED:[0,0,.32,.35],READING_BRIEF:[0,.1,.4,.25],
 RESEARCHING:[.25,.6,.6,.3],PLANNING:[0,.12,.7,.35],WRITING:[1,0,.25,.25],
 DESIGNING:[.15,1,.54,.25],ANALYZING:[.15,.4,.8,.35],TOOL_EXECUTION:[0,.3,.35,.45],
 COLLABORATING:[0,0,1,.5],REVIEWING:[.1,.65,.45,.4],WAITING_FOR_APPROVAL:[0,0,.14,.6],
 REVISING:[.72,.28,.32,.28],TRAINING:[.32,.5,.62,.45],BLOCKED:[0,0,0,.9],FAILED:[0,0,0,1],
 COMPLETED:[0,0,.15,.5],OFFLINE:[0,0,0,0],CANCELLED:[0,0,0,0],CANCELLING:[0,0,.1,.7]
};
const blends=new Float32Array(32);
let lastPose=0;
function poseRig(t){
 if(tourMode)tourPose();else if(motion)navigate(t,office.rows);else navTime=t;
 gl.uniform4fv(U('route[0]'),lane);
 gl.uniform4fv(U('stride[0]'),stride);
 const amount=tourMode?1:1-Math.exp(-Math.max(0,t-lastPose)/160);lastPose=t;
 seats.forEach((_,i)=>{
  const state=office.rows[i].state;
  const blend=['CANCELLED','CANCELLING','OFFLINE','FAILED','BLOCKED'].includes(state)?1:amount;
  motions[state].forEach((v,k)=>{const j=4*i+k;blends[j]+=(v-blends[j])*blend});
 });
 gl.uniform4fv(U('action[0]'),blends);
 gl.uniform1f(U('clockSec'),motion?t/1000:0);
 gl.uniform1f(U('animate'),motion?1:0);
 gl.uniform1i(U('focusId'),selectedRole);
}
const rigShader=`
uniform vec4 action[8];uniform float clockSec,animate;
layout(location=5)in vec2 rig;
flat out int personID;
${travelShader}
vec3 posePoint(vec3 P){
 personID=int(rig.x);
 if(personID==0)return P;
 vec4 A=action[personID-1];float s=clockSec+rig.x*1.74;
 float breath=.003*sin(s*2.1)*animate;
 int joint=int(rig.y);
 if(joint>=7&&joint<=14){
  float digit=mod(float(joint-7),4.);
  float tap=smoothstep(.36,.42,P.z-normAnchor.y-.14);
  P.y+=animate*tap*A.x*.011*(.5+.5*sin(s*18.+digit*2.1+float(personID)));
  joint=joint<11?3:4;
 }
 if(joint==17){
  float blink=animate*smoothstep(.982,1.,cos(s*1.54));
  P.y=1.278+(P.y-1.278)*(1.-.94*blink);joint=2;
 }
 if(joint==18){
  float speaking=stride[personID-1].z;
  P.y-=animate*speaking*.012*(.5+.5*sin(s*13.));joint=2;
 }
 if(joint==1)P.y+=breath*smoothstep(.68,1.,P.y);
 if(joint==2){
  float yaw=animate*(.043*sin(s*.79)+A.z*.19*sin(s*1.4));
  float pitch=animate*(.048*A.x+.043*A.y+.026*A.z*(1.+cos(2.1*s)));
  vec2 neck=vec2(1.103,normAnchor.y);
  P.yz=neck+mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*(P.yz-neck);
  vec2 pivot=vec2(normAnchor.x,normAnchor.y);
  P.xz=pivot+mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*(P.xz-pivot);
  P.y+=breath;
 }
 if(joint==3||joint==4){
  float w=smoothstep(.02,.32,P.z-normAnchor.y-.14);
  P.y+=animate*w*A.x*.004*(.5+.5*sin(s*12.+float(joint)*3.));
  if(joint==4){P.x+=animate*w*A.y*.024*sin(5.*s);P.z+=animate*w*A.y*.021*cos(4.*s);}
 }
 return moveRig(P,personID-1,joint);
}`;
