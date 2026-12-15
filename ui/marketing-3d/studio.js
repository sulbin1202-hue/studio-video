const walnut=0x885536,oak=0xc79569,cream=0xf6e8d4,navy=0x233851,gold=0xc4995d,ink=0x202a34,lit=0xffe2ad;
const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=4096;
const g=atlas.getContext('2d');
function line(row,s,y,size,color='#f3e8d6'){g.fillStyle=color;g.textAlign='center';g.font='600 '+size+'px Segoe UI';g.fillText(s,512,row*512+y)}
line(0,'BIN STUDIO',295,139);line(0,'C R E A T I V E    /    M A R K E T I N G',383,32,'#ffdc9f');
for(let i=1;i<=3;i++){
 g.fillStyle='#192c42';g.fillRect(0,i*512,1024,512);
 line(i,['','ĐIỀU PHỐI','MINH ANH','GIA HÂN'][i],138,60);
 line(i,['','Chưa kết nối dự án','Chiến lược','Dựng phim'][i],250,53,'#c7d9ee');
 line(i,'B I N    S T U D I O    /    B',443,25,'#e2c396');
 g.fillStyle='#ba9869';g.fillRect(420,i*512+325,184,4);
}
for(let i=0;i<4;i++){g.fillStyle='#172535';g.fillRect(0,(4+i)*512,1024,512);line(4+i,'BIN STUDIO',250,70);line(4+i,'WORKSPACE   /   '+(i+1),370,40)}
box(0,-.09,3,19,.18,15,0xe1d9ca,11);
quad([-28,11,-13],[28,11,-13],[28,-4,-13],[-28,-4,-13],0,13);
for(let i=-9;i<=9;i++)box(i,1.75,-4.4,.05,3.5,.12,ink);
for(const y of [.1,3.45])box(0,y,-4.4,18,.16,.16,ink);
for(const x of [-9,9]){
 box(x,1.7,1,.12,3.4,11,0xd6c4ad,2);
 box(x*.985,3.23,-1,.06,.06,7,lit,9);
 for(let j=0;j<7;j++)box(x*.98,1.65,-4+j,.11,3.3,.04,walnut,1)
}
for(const x of [-2.85,2.85]){
 box(x,1.72,-4.22,.37,3.44,.4,cream,2);
 plant(x*.8,0,-3.28,.95);
}
for(const z of [-3.8,-1.95,.03,1.9,4.1]){
 box(0,3.53,z,18,.095,.12,walnut,1);
 box(0,3.475,z,17.8,.018,.032,lit,9)
}
box(0,3.62,.55,18,.12,10.3,cream,17);
box(0,3.31,-4.3,18,.04,.12,lit,9);
for(let i=0;i<2;i++){
 const x=i?6.8:-6.8;
 box(x,1.7,-2.3,3.6,3.4,.2,walnut,1);
 for(let j=-19;j<=19;j++)box(x+j*.09,1.7,-2.18,.045,3.4,.08,0xa37453,1);
 box(x,3.34,-2.1,3.55,.045,.08,lit,9);
 if(i){box(x,1.78,-2.06,3,1.55,.13,ink);panel(x,1.78,-1.987,2.94,1.49,1)}
 else panel(x,2.12,-2.085,3.2,1.6,0);
}
box(-6.8,.5,-.43,3,1,.83,0xe9d5b6,2);box(-6.8,.11,-.005,3,.04,.04,lit,9);shade(-6.8,.01,-.43,2.15,1.18);
box(6.8,.35,-1.75,3,.7,.84,walnut,1);box(6.8,.72,-1.75,3.05,.06,.89,cream,2);
function plant(x,y,z,r){
 rod([x,y,z],[x,y+r*.64,z],r*.22,cream,2,r*.3,20);
 for(let j=0;j<13;j++){
  let p=[x+sin(j*4)*r*.32,y+r*(.85+j*.043),z+cos(j*4)*r*.27];
  rod([x,y+.55*r,z],p,.009,0x3f623f);ball(...p,r*.095,r*.22,r*.098,j%2?0x4a7458:0x6d8954,3,8);
 }
}
plant(-8.48,0,.1,1.15);plant(7.8,.76,-1.68,.58);plant(-7.87,1,-.45,.35);
box(0,.009,1.46,9.48,.016,5.6,0xb1b6b4,15);
for(let j=-3;j<=3;j++)box(j*.85,.021,1.98,.81,.003,.016,cream);
function employee(x,bob){
 const skin=bob?0xedb69a:0xe9ad8e,hair=bob?0x221d20:0x322523,coat=seats[person-1][5],pants=bob?0x34353e:navy;
 const e=(a,y,z,w,h,d,k,m=0,s=16)=>ball(x+a,y,z,w,h,d,k,m,s);
 const stick=(a,b,r,k,end=r)=>rod([x+a[0],a[1],a[2]],[x+b[0],b[1],b[2]],r,k,3,end,18);
 shade(x,.023,0,.88,.83);
 box(x,.45,-.23,.49,.095,.49,navy,3);box(x,.76,-.46,.46,.62,.07,navy,3);
 rod([x,.05,-.22],[x,.45,-.22],.043,ink,4);
 for(let j=0;j<5;j++){let a=j*pi*.4;stick([0,.11,-.22],[.3*sin(a),.065,-.22+.3*cos(a)],.022,ink);e(.3*sin(a),.05,-.22+.3*cos(a),.033,.035,.03,ink)}
 for(const k of [-1,1]){
  joint=5;stick([k*.09,.56,-.24],[k*.102,.52,.18],.093,pants,.071);joint=6;stick([k*.102,.52,.18],[k*.106,.12,.22],.07,pants,.047);
  e(k*.106,.08,.275,.059,.05,.129,0x241f23);
 }
 joint=1;
 e(0,.62,-.22,.18,.16,.14,coat,3);
 stick([0,.6,-.2],[0,.98,-.175],.156,coat,.178);
 e(0,.98,-.175,.208,.08,.127,coat,3);
 for(const side of [-1,1]){
  e(side*.173,.972,-.171,.073,.077,.078,coat,3);
  e(side*.227,.78,.016,.053,.05,.057,coat,3);
  e(side*.215,.79,.006,.054,.059,.054,coat,3);
  e(side*.16,.994,-.149,.073,.064,.075,coat,3);
 }
 for(const y of [.746,.81])e(0,y,.023,.008,.008,.004,gold,4);
 stick([0,1,-.18],[0,1.169,-.148],.048,skin,.041);
 const tailored=[1,4,5,7].includes(person);
 const fabric=tailored?(person===1?0x263349:0xede7da):coat;
 rod([x,1.035,-.154],[x,1.079,-.154],.073,fabric,3,.061,28);
 quad([x-.085,1.043,.009],[x,.748,.017],[x+.085,1.043,.009],[x,1.05,.009],fabric,3);
 for(const k of [-1,1]){
  joint=1;
  if(tailored){
   const lapel=person===1?0xe4d5bd:person===7?0x61798d:0x464957;
   quad([x+k*.123,1.001,.01],[x+k*.056,1.057,.016],[x+k*.015,.805,.026],[x+k*.094,.966,.023],lapel,3);
   quad([x+k*.107,.968,.023],[x+k*.076,.98,.022],[x+k*.01,.787,.025],[x+k*.061,.87,.025],lapel,3);
  }else if(person===2||person===8)quad([x+k*.058,1.06,.01],[x+k*.008,1.036,.019],[x+k*.058,.969,.019],[x+k*.088,1.01,.013],person===2?0xb7cce0:0x303b54,3);
  joint=k<0?3:4;
  const hand=k*(bob&&k===1?.215:.105);
  stick([k*.18,.984,-.166],[k*.235,.764,.011],.063,coat,.045);
  stick([k*.235,.764,.011],[hand,.81,.297],.05,coat,.033);
  e(hand,.798,.34,.037,.021,.054,skin);
   for(let j=-2;j<=2;j++)stick([hand+j*.013,.795,.36],[hand+j*.014,.79,.426-Math.abs(j)*.012],.007,skin,.005);
 }
 joint=bob?4:3;
 if(bob)stick([.234,.782,.392],[.20,.928,.326],.006,ink);
 else e(-.109,.839,.297,.029,.009,.026,gold,4);
 joint=2;
 portraitMesh(x,bob,skin,hair);
}
function desk(x,bob){
 employee(x,bob);
 joint=0;box(x,.724,.966,1.64,.018,.012,0xb69969,16);person=0;
 for(const a of [-.9,.9])for(const z of [.18,.88])box(x+a,.365,z,.052,.7,.052,ink,4);
 shade(x,.76,.565,1.28,.46);box(x,.725,.53,2.16,.066,.86,oak,1);shade(x,.024,.53,1.38,.87);
 box(x,.766,.354,.41,.016,.138,ink);
 for(let i=-6;i<=6;i++)for(let j=0;j<4;j++)box(x+i*.029,.778,.302+j*.032,.025,.008,.025,0x647080);
 for(const a of bob?[-.592,.592]:[-.5]){
  box(x+a,.773,.81,.24,.026,.14,ink);box(x+a,.91,.825,.044,.31,.041,ink);
  box(x+a,1.083,.819,.744,.429,.035,ink);panel(x+a,1.083,.799,.72,.403,4+Math.round((x+3.53)/2.35));
  box(x+a,1.082,.844,.15,.022,.01,gold,4);
 }
 if(!bob){box(x+.47,.78,.455,.258,.035,.34,navy,3);box(x+.47,.8,.455,.249,.006,.33,cream);box(x+.49,.805,.455,.01,.01,.21,gold)}
 else box(x+.25,.773,.4,.185,.022,.238,0x353b41);
 plant(x-.91,.76,.285,.215);
 rod([x+.94,.768,.27],[x+.94,1.175,.27],.015,gold,4);
 rod([x+.94,1.108,.27],[x+.94,1.24,.27],.128,gold,4,.064);
 ball(x+.94,1.106,.27,.117,.018,.117,lit,9);
}
seats.forEach(([,title,x,z],i)=>{
 center=x;offsetZ=z;person=i+1;
 desk(x,i===4||i===6);
});
offsetZ=0;center=0;
for(let j=0;j<2;j++){
 const x=j?1.18:-1.18;
 for(const a of [-.68,.68])box(x+a,3.08,.39,.009,1.14,.009,ink);
 box(x,2.5,.39,1.76,.07,.112,gold,4);box(x,2.461,.39,1.73,.016,.1,lit,9)
}
furnish();
const materials=new Image(),team=new Image(),portrait=new Image(),horizon=new Image();
materials.src=asset2;team.src=asset3;
portrait.src=asset0;horizon.src=asset1;
let draw=null;
window.readyScene=Promise.all([portrait.decode(),horizon.decode(),materials.decode(),team.decode()]).then(()=>{draw=upload(atlas);window.updateAtlas();dirty=true});
