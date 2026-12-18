// H7-HAMSTER-02 · Procedural 3D hamsters modelled on real hamster anatomy (bin's 12 reference photos).
// Rest pose: sitting up on the haunches like a real hamster, paws held at the chest, facing +Z, metres.
// Every vertex is bound to one bone (rigid skinning); overlapping rounded parts hide the joints.
// Materials: 19 fur (drawn again as shells, see characters.js), 20 cloth, 21 gloss (eyes, teeth, claws), 22 bare skin.
const BONES=[
 ['root',-1,[0,0,0]],['pelvis',0,[0,.22,0]],['spine',1,[0,.36,0]],['head',2,[0,.58,.03]],['jaw',3,[0,.635,.2]],
 ['shL',2,[.14,.5,.1]],['elL',5,[.17,.4,.16]],['hdL',6,[.105,.38,.25]],
 ['shR',2,[-.14,.5,.1]],['elR',8,[-.17,.4,.16]],['hdR',9,[-.105,.38,.25]],
 ['hipL',1,[.13,.2,0]],['knL',11,[.15,.13,.11]],['ftL',12,[.145,.035,.01]],
 ['hipR',1,[-.13,.2,0]],['knR',14,[-.15,.13,.11]],['ftR',15,[-.145,.035,.01]],
 ['eyeL',3,[.092,.735,.185]],['eyeR',3,[-.092,.735,.185]],['earL',3,[.125,.85,0]],['earR',3,[-.125,.85,0]],
 ['cup',10,[-.105,.37,.27]],['book',7,[.105,.37,.27]],['phone',10,[-.105,.37,.27]],
 ['nose',3,[0,.67,.22]]
];
// Head parts are modelled at unit size, then scaled up round the neck (cute large head, as in the refs).
const HEAD_S=1.1,HEAD_C=[0,.6,.03],headScale=p=>p.map((v,i)=>HEAD_C[i]+(v-HEAD_C[i])*HEAD_S);
for(const b of BONES)if(['jaw','eyeL','eyeR','earL','earR','nose'].includes(b[0]))b[2]=headScale(b[2]);
// Paw contact point (palm centre) in rest pose, used by the reach solver.
const HAND=[.105,.36,.285];
const BONE=Object.fromEntries(BONES.map(([n],i)=>[n,i]));
const FUR=19,CLOTH=20,GLOSS=21,SOFT=22;
function shadeColor(k,f){const r=k>>16,g=(k>>8)&255,b=k&255,c=v=>Math.max(0,Math.min(255,Math.round(v*f)));return (c(r)<<16)|(c(g)<<8)|c(b)}
function mixColor(a,b,f){return (Math.round((a>>16)*(1-f)+(b>>16)*f)<<16)|(Math.round(((a>>8)&255)*(1-f)+((b>>8)&255)*f)<<8)|Math.round((a&255)*(1-f)+(b&255)*f)}
function ring(c,r,tube,k,m,axis='z',segs=16,from=0,to=2*pi){
 const pts=[];
 for(let i=0;i<=segs;i++){const a=from+(to-from)*i/segs,u=r*cos(a),v=r*sin(a);
  pts.push(axis==='z'?[c[0]+u,c[1]+v,c[2]]:axis==='y'?[c[0]+u,c[1],c[2]+v]:[c[0],c[1]+v,c[2]+u])}
 for(let i=0;i<segs;i++)rod(pts[i],pts[i+1],tube,k,m,tube,8);
}
// Rotate everything drawn inside fn about a pivot (Ry*Rx*Rz), normals included.
function tilted(o,rx,ry,rz,fn){
 const cx=cos(rx),sx=sin(rx),cy=cos(ry),sy=sin(ry),cz=cos(rz),sz=sin(rz);
 const R=v=>{let [x,y,z]=v;[x,y]=[x*cz-y*sz,x*sz+y*cz];[y,z]=[y*cx-z*sx,y*sx+z*cx];[x,z]=[x*cy+z*sy,-x*sy+z*cy];return [x,y,z]};
 const prev=vertexXform;
 vertexXform=(p,n)=>{const q=R([p[0]-o[0],p[1]-o[1],p[2]-o[2]]),r=[[q[0]+o[0],q[1]+o[1],q[2]+o[2]],R(n)];return prev?prev(...r):r};
 fn();vertexXform=prev;
}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
// Fur length (metres) at a rest-pose point: dense short fur on the face, bare round the eyes,
// fluffy cheek pouches and chest, short on ears and limbs (furScale is set per part).
let furScale=1;
const EYE=headScale([.092,.735,.19]),MOUTH=headScale([0,.655,.22]);
function hamsterFur(p){
 const [x,y,z]=p;let L=.019*furScale;
 for(const s of [1,-1])L*=smooth(.036,.075,Math.hypot(x-s*EYE[0],y-EYE[1],z-EYE[2]));
 L*=.12+.88*smooth(.03,.11,Math.hypot(x*1.15,y-MOUTH[1],z-MOUTH[2]));
 if(Math.abs(x)>.07&&y>.56&&y<.73&&z>.02)L*=1.35;
 if(y<.05)L*=.45;
 return L;
}
const engineBall=ball;
function buildHamster(id){
 // Fur parts get ~70% of the segments: their shells are drawn many times, the fur hides facets.
 const ball=(x,y,z,a,b,c,k,m,s=14)=>engineBall(x,y,z,a,b,c,k,m,m===FUR?Math.max(10,Math.round(s*.72)):s);
 const L=looks[id],B=n=>{joint=BONE[n]};
 const back=L.fur,belly=L.light,cheek=L.cheek,has=x=>L.extras.includes(x),pat=x=>L.pattern.includes(x);
 const mid=mixColor(back,belly,.45);
 person=id;offsetZ=0;center=0;furScale=1;
 B('root');shade(0,.012,0,.34,.36);
 // Lower body: wide pear, white belly in front, haunches over the hind legs, stub tail.
 B('pelvis');
 ball(0,.28,-.02,.29,.28,.27,back,FUR,30);
 ball(0,.28,.05,.24,.225,.215,belly,FUR,28);
 for(const k of [-1,1])ball(k*.155,.155,.03,.135,.135,.155,back,FUR,22);
 for(const k of [-1,1])ball(k*.12,.14,.13,.09,.09,.09,mid,FUR,18);
 furScale=.7;ball(0,.11,-.27,.03,.026,.032,back,FUR,12);furScale=1;
 // Chest and back.
 B('spine');
 ball(0,.46,-.015,.25,.215,.25,back,FUR,28);
 ball(0,.45,.065,.2,.18,.165,belly,FUR,24);
 if(pat('stripe')){ball(0,.5,-.2,.035,.17,.05,L.dark,FUR,14);ball(0,.27,-.27,.03,.13,.04,L.dark,FUR,12)}
 // Head: round skull, puffy cheek pouches, short muzzle.
 B('head');const headXf=vertexXform;vertexXform=(p,n)=>[headScale(p),n];
 ball(0,.72,.025,.2,.18,.19,back,FUR,30);
 for(const k of [-1,1])ball(k*.112,.655,.095,.118,.1,.12,cheek,FUR,22);
 ball(0,.665,.155,.088,.075,.08,cheek,FUR,20);
 ball(0,.6,.12,.11,.05,.09,cheek,FUR,16);
 if(pat('stripe'))ball(0,.82,-.04,.03,.06,.13,L.dark,FUR,12);
 if(pat('flash'))for(const k of [-1,1])ball(k*.175,.62,.02,.045,.05,.07,L.dark,FUR,12);
 // Mouth: split upper lip, two incisors, small dark mouth line.
 furScale=.5;for(const k of [-1,1])ball(k*.017,.643,.222,.023,.017,.018,cheek,FUR,12);furScale=1;
 ball(0,.636,.22,.024,.008,.012,0x5a2a30,0,10);
 for(const k of [-1,1])box(k*.0065,.628,.231,.011,.019,.006,0xfff3dc,GLOSS);
 B('jaw');
 furScale=.5;ball(0,.615,.208,.03,.019,.026,cheek,FUR,12);furScale=1;
 // Nose: pink pad with two nostrils and the philtrum; whiskers twitch with it.
 B('nose');
 ball(0,.68,.232,.026,.018,.016,L.skin,SOFT,14);
 for(const k of [-1,1])ball(k*.009,.677,.245,.006,.005,.004,0x7a3b44,0,8);
 rod([0,.672,.244],[0,.652,.236],.0024,0xb86a72,SOFT,.002,6);
 for(const k of [-1,1])for(let w=0;w<5;w++){
  const a=-.32+w*.16,len=.2+.03*(w%2);
  rod([k*.045,.658+w*.004,.212],[k*(.045+len*cos(a)),.658+len*sin(a)*.5+w*.004,.2-len*.3],.0016,w%2?0xf6f2ea:0x4a3d36,0,.0007,5);
 }
 for(const side of ['L','R']){
  const k=side==='L'?1:-1;
  // Eyes: large glossy black, slightly bulging, two catch-lights.
  vertexXform=(p,n)=>[headScale(p),n];
  B('eye'+side);
  ball(k*.092,.735,.185,.04,.043,.032,0x0c0a0e,GLOSS,20);
  ball(k*.092-.012,.75,.212,.011,.012,.006,0xffffff,0,8);
  ball(k*.092+.01,.722,.214,.005,.005,.003,0xffffff,0,6);
  // Ears: thin rounded discs tilted outward, darker outer fur, pink inner skin.
  B('ear'+side);
  tilted([k*.125,.85,0],-.15,k*.35,-k*.42,()=>{
   furScale=.2;ball(k*.125,.865,0,.068,.072,.02,L.earFur,FUR,18);furScale=1;
   ball(k*.125,.868,.014,.052,.056,.008,L.ear,SOFT,16);
   ball(k*.125,.858,.017,.03,.03,.004,shadeColor(L.ear,.86),SOFT,12);
  });
  vertexXform=headXf;
  // Forelimbs: short furry arm, pink paw with four fingers, tiny claws and a thumb nub.
  B('sh'+side);
  furScale=.6;ball(k*.145,.48,.1,.06,.07,.06,mid,FUR,14);
  rod([k*.145,.5,.1],[k*.17,.4,.16],.045,belly,FUR,.04,12);
  B('el'+side);
  ball(k*.17,.4,.16,.04,.04,.04,belly,FUR,12);
  rod([k*.17,.4,.16],[k*.105,.38,.25],.036,belly,FUR,.028,12);
  furScale=.4;ball(k*.105,.38,.255,.03,.026,.03,belly,FUR,12);furScale=1;
  B('hd'+side);
  ball(k*.105,.365,.275,.027,.019,.026,L.skin,SOFT,12);
  for(let f=0;f<4;f++){
   const x=k*(.105+(f-1.5)*.0115),a=[x,.36,.29],b=[x+k*(f-1.5)*.003,.343,.305];
   rod(a,b,.0062,L.skin,SOFT,.005,8);ball(...b,.0042,.004,.005,0xf2ece2,GLOSS,6);
  }
  ball(k*.125,.37,.262,.007,.007,.007,L.skin,SOFT,6);
  // Hind legs: hidden thigh, short shin, long pink foot with five toes.
  B('hip'+side);
  furScale=.6;ball(k*.135,.18,.04,.07,.07,.08,back,FUR,14);
  B('kn'+side);
  rod([k*.15,.13,.11],[k*.145,.045,.02],.04,belly,FUR,.034,12);furScale=1;
  B('ft'+side);
  ball(k*.148,.018,.1,.05,.018,.11,L.skin,SOFT,16);
  furScale=.35;ball(k*.148,.036,.07,.045,.024,.085,belly,FUR,14);furScale=1;
  for(let f=0;f<5;f++){
   const x=k*(.148+(f-2)*.019),z=.205-Math.abs(f-2)*.012;
   ball(x,.017,z,.011,.011,.014,L.skin,SOFT,8);ball(x,.014,z+.012,.0045,.004,.006,0xf2ece2,GLOSS,6);
  }
 }
 // Accessories (small, so the coat stays visible).
 B('head');vertexXform=(p,n)=>[headScale(p),n];
 if(has('roundGlasses')||has('squareGlasses')){
  const gk=has('roundGlasses')?0xb68b45:0x1f2328;
  for(const k of [-1,1]){
   if(has('roundGlasses'))ring([k*.092,.735,.228],.05,.0042,gk,GLOSS,'z',20);
   else{const x=k*.092,z=.228,w=.056,h=.044,y=.735;for(const [a,b] of [[[x-w,y-h,z],[x+w,y-h,z]],[[x-w,y+h,z],[x+w,y+h,z]],[[x-w,y-h,z],[x-w,y+h,z]],[[x+w,y-h,z],[x+w,y+h,z]]])rod(a,b,.005,gk,GLOSS,.005,6)}
   rod([k*.148,.745,.222],[k*.2,.75,.06],.004,gk,GLOSS,.004,6);
  }
  rod([-.038,.742,.232],[.038,.742,.232],.004,gk,GLOSS,.004,6);
 }
 if(has('cap')){ball(0,.87,.01,.165,.07,.165,L.accent,CLOTH,24);ball(0,.855,.17,.12,.014,.1,shadeColor(L.accent,.85),CLOTH,18);ball(0,.94,.01,.016,.011,.016,shadeColor(L.accent,.7),CLOTH,8)}
 if(has('beret'))tilted([0,.88,0],.05,0,.22,()=>{ball(-.02,.89,-.005,.165,.045,.16,L.accent,CLOTH,24);ball(-.02,.94,-.005,.014,.016,.014,shadeColor(L.accent,.7),CLOTH,8)});
 if(has('headphones')){ring([0,.72,.0],.215,.013,0x2b2f36,GLOSS,'z',18,.1*pi,.9*pi);for(const k of [-1,1]){ball(k*.205,.7,.0,.032,.058,.058,0x2b2f36,GLOSS,14);ball(k*.226,.7,.0,.009,.036,.036,L.accent,GLOSS,10)}}
 if(has('flowerClip'))for(let p=0;p<5;p++){const a=p*2*pi/5;ball(-.12+.019*cos(a),.82+.019*sin(a),.13,.015,.015,.009,L.accent,CLOTH,8)}
 if(has('flowerClip'))ball(-.12,.82,.138,.008,.008,.006,0xffe38a,CLOTH,8);
 if(has('penEar'))rod([.15,.83,-.05],[.19,.8,.09],.0075,0x2a5bd7,GLOSS,.0075,8);
 vertexXform=null;
 B('spine');
 if(has('scarf')){ring([0,.555,.0],.2,.026,L.accent,CLOTH,'y',20);rod([.07,.545,.19],[.09,.43,.24],.024,L.accent,CLOTH,.018,10);rod([.045,.545,.2],[.04,.45,.255],.021,shadeColor(L.accent,.9),CLOTH,.018,10)}
 if(has('bowtie')){for(const k of [-1,1])ball(k*.03,.575,.205,.03,.02,.013,L.accent,CLOTH,12);ball(0,.575,.214,.012,.014,.01,shadeColor(L.accent,.75),CLOTH,10)}
 if(has('bigHeadphonesNeck')){ring([0,.58,-.01],.19,.015,0x2b2f36,GLOSS,'y',16,pi*.95,pi*2.05);for(const k of [-1,1])ball(k*.17,.57,.08,.04,.046,.028,0x2b2f36,GLOSS,14)}
 if(has('lanyard')){for(const k of [-1,1])rod([k*.12,.6,.12],[k*.012,.47,.25],.0055,L.accent,CLOTH,.0055,6);box(0,.43,.26,.065,.085,.008,0xffffff,GLOSS);box(0,.46,.265,.065,.02,.004,L.accent,CLOTH)}
 if(has('strap')){rod([.17,.6,.06],[.1,.5,.2],.012,0x2a2420,CLOTH,.012,6);rod([.1,.5,.2],[-.15,.32,.2],.012,0x2a2420,CLOTH,.012,6);box(-.18,.3,.19,.08,.055,.055,0x222326,GLOSS);rod([-.18,.3,.215],[-.18,.3,.245],.02,0x111214,GLOSS,.018,12)}
 // Props held in the paws, hidden by scaling their bone to zero.
 B('cup');
 rod([-.1,.33,.33],[-.1,.42,.33],.028,0xffffff,GLOSS,.032,16);
 rod([-.1,.355,.33],[-.1,.39,.33],.0335,0xa8774f,CLOTH,.0345,16);
 ball(-.1,.42,.33,.029,.004,.029,0x5b3420,GLOSS,14);
 B('book');
 box(.03,.38,.32,.17,.13,.012,0xb23b3b,CLOTH);
 box(.03,.38,.328,.16,.12,.01,0xfffaf0,0);
 B('phone');
 box(-.06,.385,.31,.05,.09,.011,0x1c1f25,GLOSS);
 box(-.06,.387,.317,.042,.076,.002,0x9fd0ff,9);
 joint=0;person=0;furScale=1;
}
function buildCharacters(){
 const keep=[opaque,transparent];
 opaque=new MeshData();transparent=new MeshData();furMesh=new MeshData();furLength=hamsterFur;
 for(let i=0;i<8;i++)buildHamster(i);
 const out={opaque,transparent,fur:furMesh};
 furMesh=null;furLength=null;
 [opaque,transparent]=keep;
 return out;
}
