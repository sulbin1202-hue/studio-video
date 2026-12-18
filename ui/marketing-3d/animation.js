// H7-ANIM-01 · Static scene rig + per-frame update. Characters are skinned in characters.js.
// action[] keeps the desk-edge status light: x = keyboard, y = pen/mouse, z = neck, w = attention cue.
const motions={
 IDLE:[0,0,.13,0],TASK_ASSIGNED:[0,0,.32,.35],READING_BRIEF:[0,.1,.4,.25],
 RESEARCHING:[.25,.6,.6,.3],PLANNING:[0,.12,.7,.35],WRITING:[1,0,.25,.25],
 DESIGNING:[.15,1,.54,.25],ANALYZING:[.15,.4,.8,.35],TOOL_EXECUTION:[0,.3,.35,.45],
 COLLABORATING:[0,0,1,.5],REVIEWING:[.1,.65,.45,.4],WAITING_FOR_APPROVAL:[0,0,.14,.6],
 REVISING:[.72,.28,.32,.28],TRAINING:[.32,.5,.62,.45],BLOCKED:[0,0,0,.9],FAILED:[0,0,0,1],
 COMPLETED:[0,0,.15,.5],OFFLINE:[0,0,0,0],CANCELLED:[0,0,0,0],CANCELLING:[0,0,.1,.7]
};
const blends=new Float32Array(32);
let lastPose=0,navTime=0;
function poseRig(t){
 const dt=Math.max(0,Math.min(.08,(t-navTime)/1000));navTime=t;
 if(tourMode)tourPose();
 else if(motion)directOffice(dt,office.rows,t/1000);
 updateCharacters(motion||tourMode?dt:0,t/1000);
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
vec3 posePoint(vec3 P){personID=int(rig.x);return P;}`;
