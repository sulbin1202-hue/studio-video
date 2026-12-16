// H7-ANIM-01 · Procedural 3D hamsters. Rest pose: standing at the origin, facing +Z, metres.
// Every vertex is bound to one bone (rigid skinning); joints are covered by rounded caps so
// bends never open seams. Materials: 19 fur, 20 cloth, 21 gloss (eyes/shoes/nose), 22 soft skin.
const BONES=[
 ['root',-1,[0,0,0]],['pelvis',0,[0,.50,0]],['spine',1,[0,.58,0]],['head',2,[0,.90,0]],['jaw',3,[0,.975,.17]],
 ['shL',2,[.19,.85,0]],['elL',5,[.265,.705,0]],['hdL',6,[.29,.578,.015]],
 ['shR',2,[-.19,.85,0]],['elR',8,[-.265,.705,0]],['hdR',9,[-.29,.578,.015]],
 ['hipL',1,[.1,.48,0]],['knL',11,[.1,.27,0]],['ftL',12,[.1,.08,0]],
 ['hipR',1,[-.1,.48,0]],['knR',14,[-.1,.27,0]],['ftR',15,[-.1,.08,0]],
 ['eyeL',3,[.085,1.09,.18]],['eyeR',3,[-.085,1.09,.18]],['earL',3,[.135,1.19,-.01]],['earR',3,[-.135,1.19,-.01]],
 ['cup',10,[-.29,.545,.02]],['book',7,[.29,.545,.02]],['phone',10,[-.29,.545,.02]]
];
// Chibi proportions: legs squashed, everything above the hips lowered, body widened.
const warpY=y=>y>=.48?y-.14:y*(.34/.48),WIDE=1.08;
function hamsterWarp(p){return [p[0]*WIDE,warpY(p[1]),p[2]*WIDE]}
for(const b of BONES)b[2]=hamsterWarp(b[2]);
const BONE=Object.fromEntries(BONES.map(([n],i)=>[n,i]));
const FUR=19,CLOTH=20,GLOSS=21,SOFT=22;
function shadeColor(k,f){const r=k>>16,g=(k>>8)&255,b=k&255,c=v=>Math.max(0,Math.min(255,Math.round(v*f)));return (c(r)<<16)|(c(g)<<8)|c(b)}
function ring(c,r,tube,k,m,axis='z',segs=16,from=0,to=2*pi){
 const pts=[];
 for(let i=0;i<=segs;i++){const a=from+(to-from)*i/segs,u=r*cos(a),v=r*sin(a);
  pts.push(axis==='z'?[c[0]+u,c[1]+v,c[2]]:axis==='y'?[c[0]+u,c[1],c[2]+v]:[c[0],c[1]+v,c[2]+u])}
 for(let i=0;i<segs;i++)rod(pts[i],pts[i+1],tube,k,m,tube,8);
}
function buildHamster(id){
 const L=looks[id],B=n=>{joint=BONE[n]};
 const fur=L.fur,dark=shadeColor(fur,.62),has=x=>L.extras.includes(x);
 const vest=has('vest'),sleeve=vest?L.shirt:L.jacket,blazer=!vest&&!has('cardigan')&&!has('turtleneck');
 person=id;offsetZ=0;center=0;
 B('root');shade(0,.012,0,.3,.28);
 // Lower body.
 B('pelvis');
 ball(0,.53,-.01,.215,.15,.195,L.pants,CLOTH,22);
 ball(0,.605,-.005,.222,.03,.202,shadeColor(L.pants,.7),CLOTH,22);
 ball(.06,.605,.2,.022,.02,.008,0xc9a45d,GLOSS,10);
 ball(0,.48,-.2,.032,.03,.03,L.light,FUR,10);
 // Torso and outfit.
 B('spine');
 ball(0,.73,0,.235,.25,.21,L.jacket,CLOTH,26);
 if(has('turtleneck')){
  rod([0,.9,0],[0,.975,.005],.15,L.jacket,CLOTH,.135,24);
  for(let k=0;k<3;k++)ball(0,.905+k*.025,.0,.152-k*.006,.012,.142-k*.006,shadeColor(L.jacket,.85),CLOTH,22);
 }else{
  ball(0,.835,.115,.088,.125,.085,L.shirt,CLOTH,18);
  for(const k of [-1,1])ball(k*.046,.94,.165,.045,.02,.032,L.shirt,CLOTH,12);
 }
 if(blazer)for(const k of [-1,1])rod([k*.03,.71,.2],[k*.112,.93,.158],.019,shadeColor(L.jacket,.82),CLOTH,.014,10);
 if(has('cardigan')){for(const y of [.6,.66,.72])ball(0,y,.205,.012,.012,.007,0xf3e3c8,GLOSS,8)}
 else if(!has('turtleneck'))for(const y of [.6,.67])ball(0,y,.205,.011,.011,.007,shadeColor(L.jacket,.6),GLOSS,8);
 if(has('vest'))for(const k of [-1,1])rod([k*.03,.69,.205],[k*.1,.92,.17],.014,shadeColor(L.jacket,.8),CLOTH,.012,8);
 if(id===6){rod([0,.925,.203],[0,.735,.214],.018,L.accent,CLOTH,.025,8);ball(0,.925,.198,.024,.02,.016,shadeColor(L.accent,.85),CLOTH,10)}
 if(has('bowtie')){for(const k of [-1,1])ball(k*.034,.928,.198,.032,.022,.014,L.accent,CLOTH,12);ball(0,.928,.205,.014,.016,.012,shadeColor(L.accent,.75),CLOTH,10)}
 if(has('pocketSquare'))box(.13,.835,.185,.045,.018,.012,L.accent,CLOTH);
 if(has('scarf')){ring([0,.945,-.005],.175,.034,L.accent,CLOTH,'y',18);rod([.05,.93,.17],[.075,.8,.2],.03,L.accent,CLOTH,.022,10);rod([.03,.93,.175],[.02,.82,.21],.026,shadeColor(L.accent,.9),CLOTH,.02,10)}
 if(has('lanyard')){for(const k of [-1,1])rod([k*.1,.95,.12],[k*.012,.72,.212],.006,L.accent,CLOTH,.006,6);box(0,.69,.218,.07,.09,.008,0xffffff,GLOSS);box(0,.72,.222,.07,.022,.004,L.accent,CLOTH)}
 if(has('strap')){rod([.15,.94,.1],[.08,.82,.19],.013,0x2a2420,CLOTH,.013,6);rod([.08,.82,.19],[-.12,.64,.19],.013,0x2a2420,CLOTH,.013,6);box(-.15,.6,.18,.09,.06,.06,0x222326,GLOSS);rod([-.15,.6,.2],[-.15,.6,.235],.022,0x111214,GLOSS,.02,12)}
 if(has('bigHeadphonesNeck')){ring([0,.955,-.02],.16,.016,0x2b2f36,GLOSS,'y',14,pi*.95,pi*2.05);for(const k of [-1,1])ball(k*.155,.95,.07,.045,.05,.03,0x2b2f36,GLOSS,14)}
 // Head.
 B('head');
 ball(0,1.06,.02,.205,.185,.19,fur,FUR,32);
 ball(0,1.215,.03,.07,.035,.06,fur,FUR,14);
 for(const k of [-1,1]){
  ball(k*.118,.995,.09,.1,.086,.09,L.light,FUR,22);
  ball(k*.086,1.153,.163,.032,.009,.012,dark,FUR,10);
  for(let w=0;w<3;w++)rod([k*.07,1.0+w*.012,.205],[k*(.2+w*.01),1.0+(w-1)*.028,.19],.0022,0x55453f,0,.0012,6);
 }
 ball(0,.995,.16,.085,.06,.07,L.light,FUR,20);
 ball(0,1.035,.225,.027,.019,.018,0xd27e86,GLOSS,14);
 rod([0,1.02,.23],[0,.995,.226],.0045,0x5a2d34,0,.004,6);
 for(const k of [-1,1])box(k*.0085,.972,.214,.014,.019,.007,0xfffaf0,GLOSS);
 if(has('roundGlasses')||has('squareGlasses')){
  const gk=has('roundGlasses')?0xb68b45:0x1f2328;
  for(const k of [-1,1]){
   if(has('roundGlasses'))ring([k*.085,1.09,.215],.05,.0045,gk,GLOSS,'z',18);
   else{const x=k*.085,z=.215,w=.052,h=.04;for(const [a,b] of [[[x-w,1.09-h,z],[x+w,1.09-h,z]],[[x-w,1.09+h,z],[x+w,1.09+h,z]],[[x-w,1.09-h,z],[x-w,1.09+h,z]],[[x+w,1.09-h,z],[x+w,1.09+h,z]]])rod(a,b,.005,gk,GLOSS,.005,6)}
   rod([k*.135,1.1,.205],[k*.19,1.12,.06],.004,gk,GLOSS,.004,6);
  }
  rod([-.035,1.095,.222],[.035,1.095,.222],.004,gk,GLOSS,.004,6);
 }
 if(has('cap')){ball(0,1.19,.0,.198,.1,.195,L.accent,CLOTH,24);ball(0,1.185,.17,.13,.016,.11,shadeColor(L.accent,.85),CLOTH,18);ball(0,1.29,.0,.018,.012,.018,shadeColor(L.accent,.7),CLOTH,8)}
 if(has('beret')){ball(-.02,1.23,-.01,.2,.055,.195,L.accent,CLOTH,24);ball(-.02,1.29,-.01,.016,.018,.016,shadeColor(L.accent,.7),CLOTH,8)}
 if(has('headphones')){ring([0,1.06,-.01],.225,.014,0x2b2f36,GLOSS,'z',18,.08*pi,.92*pi);for(const k of [-1,1]){ball(k*.212,1.05,-.01,.035,.062,.062,0x2b2f36,GLOSS,14);ball(k*.235,1.05,-.01,.01,.04,.04,L.accent,GLOSS,10)}}
 if(has('flowerClip'))for(let p=0;p<5;p++){const a=p*2*pi/5;ball(-.16+.018*cos(a),1.19+.018*sin(a),.07,.014,.014,.008,L.accent,CLOTH,8)}
 if(has('penEar'))rod([.17,1.17,-.06],[.2,1.12,.08],.008,0x2a5bd7,GLOSS,.008,8);
 B('jaw');
 ball(0,.955,.205,.03,.016,.016,0x5a2a30,0,12);
 ball(0,.951,.214,.017,.007,.006,0xe57d86,SOFT,10);
 for(const side of ['L','R']){
  const k=side==='L'?1:-1;
  B('eye'+side);
  ball(k*.085,1.09,.18,.036,.044,.024,0x16131a,GLOSS,18);
  ball(k*.085-.011,1.107,.199,.011,.012,.006,0xffffff,0,8);
  ball(k*.085+.009,1.076,.2,.005,.005,.003,0xffffff,0,6);
  B('ear'+side);
  ball(k*.135,1.2,-.01,.066,.072,.03,fur,FUR,16);
  ball(k*.135,1.205,.014,.045,.05,.012,L.ear,SOFT,14);
  // Arms: shoulder cap, upper arm, elbow cap, forearm, cuff, paw.
  B('sh'+side);
  ball(k*.19,.85,0,.066,.066,.066,sleeve,CLOTH,16);
  rod([k*.19,.85,0],[k*.265,.705,0],.052,sleeve,CLOTH,.046,14);
  B('el'+side);
  ball(k*.265,.705,0,.047,.047,.047,sleeve,CLOTH,14);
  rod([k*.265,.705,0],[k*.29,.59,.015],.045,sleeve,CLOTH,.04,14);
  rod([k*.287,.6,.014],[k*.291,.572,.016],.044,L.shirt,CLOTH,.043,14);
  if(has('watch')&&k===1)rod([k*.284,.615,.013],[k*.286,.605,.013],.047,0xc9a24a,GLOSS,.047,14);
  B('hd'+side);
  ball(k*.293,.545,.022,.042,.048,.044,fur,FUR,16);
  for(let f=-1;f<=1;f++)ball(k*.293+f*.017,.503,.044,.014,.014,.014,L.light,FUR,8);
  ball(k*.293,.54,.062,.022,.026,.006,L.ear,SOFT,10);
  // Legs.
  B('hip'+side);
  rod([k*.1,.5,0],[k*.1,.27,0],.083,L.pants,CLOTH,.066,14);
  B('kn'+side);
  ball(k*.1,.27,0,.059,.059,.059,L.pants,CLOTH,14);
  rod([k*.1,.27,0],[k*.1,.095,0],.056,L.pants,CLOTH,.052,14);
  B('ft'+side);
  ball(k*.1,.05,.035,.062,.048,.098,L.shoes,GLOSS,16);
  ball(k*.1,.016,.035,.058,.014,.092,shadeColor(L.shoes,.55),0,14);
  rod([k*.1,.1,0],[k*.1,.07,0],.05,fur,FUR,.05,12);
 }
 // Props, hidden by scaling their bone to zero.
 B('cup');
 rod([-.29,.505,.075],[-.29,.6,.075],.032,0xffffff,GLOSS,.037,16);
 rod([-.29,.53,.075],[-.29,.57,.075],.0385,0xa8774f,CLOTH,.0395,16);
 ball(-.29,.6,.075,.034,.004,.034,0x5b3420,GLOSS,14);
 B('book');
 box(.22,.55,.085,.2,.15,.012,0xb23b3b,CLOTH);
 box(.22,.55,.094,.19,.14,.01,0xfffaf0,0);
 rod([.22,.48,.1],[.22,.62,.1],.004,0x7a1f1f,0,.004,6);
 B('phone');
 box(-.27,.565,.065,.055,.1,.012,0x1c1f25,GLOSS);
 box(-.27,.567,.072,.046,.085,.002,0x9fd0ff,9);
 joint=0;person=0;
}
function buildCharacters(){
 const keep=[opaque,transparent];
 opaque=new MeshData();transparent=new MeshData();
 vertexWarp=hamsterWarp;
 for(let i=0;i<8;i++)buildHamster(i);
 vertexWarp=null;
 const out={opaque,transparent};
 [opaque,transparent]=keep;
 return out;
}
