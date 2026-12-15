function furnish(){
 const stool=(x,z,k,side)=>{
  shade(x,.055,z,.52,.46);
  for(const dx of [-.19,.19])for(const dz of [-.18,.18])rod([x+dx,.05,z+dz],[x+dx*.9,.48,z+dz*.9],.021,walnut,1,.032);
  ball(x,.49,z,.319,.09,.29,k,3);
  ball(x+side*.26,.706,z,.088,.312,.32,k,3);
 };
 box(-6.95,.026,3.4,3.79,.046,3.91,0,15);
 // H7: eight assigned meeting chairs, four per side, facing the table.
 for(const z of MEET_Z)for(const side of [-1,1])meetChair(-6.95+side*.9,z,side);
 box(-6.95,.75,3.55,1.1,.07,2.7,walnut,1);
 for(const z of [2.5,4.6])box(-6.95,.38,z,.62,.7,.16,walnut,1);
 rod([-6.95,2.4,3.4],[-6.95,3.56,3.4],.014,gold,4);
 rod([-6.95,2.26,3.4],[-6.95,2.42,3.4],.48,gold,4,.47,42);
 rod([-6.95,2.242,3.4],[-6.95,2.26,3.4],.454,lit,9,.454,42);
 plant(-6.95,.79,3.55,.3);
 for(const x of [-8.86,-5.06])box(x,1.7,1.36,.045,3.4,.055,ink);
 for(const z of [1.36,3.56,5.46])box(-5.06,1.7,z,.05,3.4,.05,ink);
 // Glass door opening (z 1.45–2.3) faces the desk aisle.
 quad([-5.06,0,2.3],[-5.06,0,5.46],[-5.06,3.4,5.46],[-5.06,3.4,2.3],0xabcce1,8);box(-5.06,1.7,2.3,.05,3.4,.05,ink);box(-5.06,3.3,1.85,.05,.2,.9,ink);
 quad([-8.86,0,1.36],[-5.06,0,1.36],[-5.06,3.4,1.36],[-8.86,3.4,1.36],0xabcce1,8);
 box(-6.95,1.79,1.42,2.2,1.12,.055,ink);panel(-6.95,1.79,1.46,2.16,1.08,1);
 box(6.95,.022,1.5,3.6,.038,3.16,0,15);
 for(let j=0;j<3;j++){
  const x=6.04+j*.83;
  box(x,.273,.5,.84,.385,.83,cream,3);
  ball(x,.485,.5,.546,.12,.522,cream,3);
  ball(x,.787,.12,.552,.41,.16,cream,3);
  if(j!==1)ball(x,.735,.414,.273,.203,.13,navy,3);
 }
 for(const x of [5.62,8.12])ball(x,.54,.5,.141,.31,.52,cream,3);
 shade(6.86,.051,2.35,1,.84);
 rod([6.86,.05,2.35],[6.86,.43,2.35],.43,walnut,1,.365,36);
 rod([6.86,.43,2.35],[6.86,.51,2.35],.55,cream,2,.55,38);
 plant(6.86,.51,2.35,.26);stool(5.25,2.55,navy,-1);
 plant(8.55,0,2.4,1.45);
 box(7.05,1.53,3.48,3.64,3.06,.137,walnut,1);
 for(let i=0;i<6;i++){
  const y=.39+i*.455;
  box(7.05,y,3.66,3.64,.052,.43,oak,1);
  box(7.05,y-.04,3.8,3.6,.014,.02,lit,9);
  for(let j=0;j<34;j++){
   if((j+4*i)%11<4)continue;
   let h=.235+.116*Math.abs(sin(i*75+j*3.7));
   box(5.43+j*.098,y+.026+h/2,3.648,.09,h,.22,[navy,cream,walnut,gold,ink][(j+i)%5],3);
  }
 }
 box(7,.77,5.2,2.74,.075,.9,cream,2);
 for(const x of [5.9,8.1])box(x,.37,5.2,.19,.75,.66,oak,1);
 plant(7.93,.81,5.1,.34);
 box(6.55,1.033,5.0,.74,.44,.03,ink);box(6.55,.816,5.17,.74,.018,.4,ink);
 panel(6.55,1.033,5.017,.715,.41,1);
 for(const x of LIB_STOOLS)libStool(x,5.95);
 waterCooler(WATER[0],WATER[1]);
 for(const x of [-8.12,-5.48]){
  rod([x,1,-.4],[x,1.45,-.4],.025,gold,4);
  ball(x,1.45,-.4,.201,.134,.2,gold,4);
 }
}
// H7-ANIM-01 · Places used by characters. Coordinates are read by scene.js spots.
const WATER=[4.65,-1.95],MEET_Z=[2.6,3.25,3.9,4.55],LIB_STOOLS=[6.45,7.55];
function meetChair(x,z,side){
 shade(x,.05,z,.36,.34);
 for(const dx of [-.15,.15])for(const dz of [-.15,.15])rod([x+dx,.05,z+dz],[x+dx*.8,.4,z+dz*.8],.017,ink,4,.017,8);
 ball(x,.405,z,.235,.045,.225,navy,3,18);
 ball(x+side*.215,.64,z,.05,.21,.215,navy,3,18);
 rod([x+side*.2,.42,z],[x+side*.21,.5,z],.02,ink,4);
}
function libStool(x,z){
 shade(x,.05,z,.3,.3);
 rod([x,.05,z],[x,.4,z],.03,ink,4);rod([x,.05,z],[x,.06,z],.2,ink,4,.2,20);
 ball(x,.415,z,.2,.04,.2,0x9a6650,3,18);
}
function waterCooler(x,z){
 shade(x,.03,z,.3,.3);
 box(x,.47,z,.34,.94,.32,0xeef0f2,2);box(x,.62,z+.165,.2,.12,.01,0x9aa4ad);
 for(const dx of [-.05,.05])box(x+dx,.6,z+.18,.03,.03,.03,dx<0?0x3d7bd6:0xd2463f,4);
 rod([x,.94,z],[x,1.32,z],.13,0x8fc4ea,4,.12,22);rod([x,1.32,z],[x,1.37,z],.05,0x8fc4ea,4,.04,14);
 box(x+.26,.5,z,.14,1,.14,0xd9dde0,2);for(let k=0;k<6;k++)ball(x+.26,1.02+k*.012,z,.035,.006,.035,0xffffff);
}
