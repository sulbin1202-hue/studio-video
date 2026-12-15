// Adult anime portraits. Local face coordinates in metres feed procedural ink in engine.js.
function portraitMesh(x,bob,skin,hair){
 const ell=(a,y,z,w,h,d,k=hair)=>ball(x+a,y,z,w,h,d,k,0,24);
 const bell=(x,r)=>Math.exp(-x*x/(r*r));
 let prev;
 for(let j=0;j<=36;j++){
  const lat=(j/36-.5)*pi,h=sin(lat),r=cos(lat);
  const row=Array.from({length:65},(_,i)=>{
   const a=(i-32)*pi/32,u=sin(a),v=cos(a),X=.103*r*u*(1+.18*Math.min(h,0)),Y=.125*h;
   const front=Math.max(v,0);
   const z=-.14+.105*r*(front**.72+Math.min(v,0))+.035*Math.min(h,0)**2+
    front*(.014*bell(X,.011)*bell(Y+.039,.019)+.004*bell(X,.022)*bell(Y+.064,.015));
   return [[x+X,1.242+Y,z],unit([u*r,h,v*r]),skin,12,X,Y];
  });
  if(j)for(let i=0;i<64;i++)for(const p of [prev[i],prev[i+1],row[i],row[i],prev[i+1],row[i+1]])vertex(...p);
  prev=row;
 }
 const long=[2,3,7].includes(person),bun=[1,4,8].includes(person);
 ell(0,1.254,-.174,.115,.139,.111);
 ell(0,1.323,-.133,.107,.073,.109);
 if(bun)ell(0,1.322,-.276,.069,.069,.066);
 if(person===4)ell(0,1.199,-.297,.057,.151,.052);
 for(const k of [-1,1]){
  ell(k*.094,1.212,-.132,.014,.026,.016,skin);
  ell(k*.1,1.183,-.119,.006,.01,.006,0xffcf79);
  ell(k*.093,1.258,-.151,.026,.092,.069);
  if(!bun)ell(k*.083,long?1.165:1.226,-.198,.04,long?.196:.123,.076);
  if(person===6)ell(k*.113,1.217,-.14,.024,.045,.041,0x353049);
  for(let i=0;i<4;i++){
   const len=.093+.012*i+(bun?0:long?.121:.042);
   ell(k*(.083+.005*i),1.313-len*.7,-.076-i*.012,.012,len,.024);
  }
 }
 // Swept fringe, tapered towards the brow.
 for(let i=-4;i<=4;i++){
  const part=person%2?1:-1;
  const at=t=>[x+(i*.019+part*(.017-.036*t))*(.7+.3*t),1.366-.104*t+.014*Math.abs(i/4)*t+.008*sin(i+person)*t,-.096+.068*sin(t*1.93)-.032*(i/4)**2];
  const width=t=>.022*(1-t*t)+.0004;
  for(let j=0;j<9;j++)rod(at(j/9),at((j+1)/9),width(j/9),hair,0,width((j+1)/9),12);
 }
}
