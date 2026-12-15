// Cross sections of the head in metres. The texture supplies skin colour, not silhouette.
function portraitMesh(x,bob,skin,hair){
 const face=seats[person-1][4],male=person%2===0;
 const rings=[
 [.965,.012,.026], [.94,.036,.047],[.888,.053,.061],[.82,.065,.071],[.69,.074,.078],[.6,.079,.082],[.48,.08,.084],[.33,.081,.085],[.2,.084,.082],[.1,.077,.069],[.035,.052,.047],[.002,.025,.02]];
 const bell=(x,r)=>Math.exp(-(x*x)/(r*r));
 const point=(i,j)=>{
  const a=i*pi/64,f=j/5,l=Math.floor(f),k=f-l;
  const [v,w,d]=rings[l].map((n,b)=>n*(1-k)+rings[Math.min(l+1,rings.length-1)][b]*k);
  const u=sin(a),z=cos(a),X=w*u;
  const nose=bell(X,.013)*(.021*bell(v-.65,.046)+.011*bell(v-.56,.09));
  const eyes=-.005*bell(Math.abs(X)-.031,.017)*bell(v-.485,.049);
  const lip=.006*bell(X,.025)*bell(v-.786,.047);
  const Y=1.119+(.965-v)*.239;
  return [[x+X,Y,-.141+d*Math.pow(Math.max(0,z),.68)+nose+eyes+lip+.034*bell(v-.936,.126)],unit([u,(.46-v)*1.4,z]),0,face<2?12:14,((face%2)+.506+X*(male?4.02:3.82))/2,face<2?v:(Math.floor((face-2)/2)+v)/3]
 };
 let last;
 for(let j=0;j<=55;j++){
  const ring=Array.from({length:65},(_,i)=>point(i-32,j));
  if(j)for(let i=0;i<64;i++)for(const p of [last[i],last[i+1],ring[i+1],last[i],ring[i+1],ring[i]])vertex(...p);
  last=ring;
 }
 const ell=(a,y,z,w,h,d,k=hair)=>ball(x+a,y,z,w,h,d,k,0,26);
 ell(0,1.252,-.168,.085,.116,.095);
 ell(0,1.322,-.151,.076,.05,.064);
 if(!bob&&!male)ell(0,1.213,-.245,.056,.054,.052);
 for(const k of [-1,1]){
  ell(k*.075,1.215,-.13,.012,.026,.014,skin);
  if(!male)ell(k*.08,1.191,-.116,.006,.008,.006,0xffd38f);
  if(male){
   ell(k*.034,1.341,-.137,.045,.022,.04);
   if(person===6)ell(k*.086,1.21,-.134,.03,.048,.041,0x232637);
   if(person===6)for(let j=0;j<5;j++)ell(k*j*.016,1.354+.006*cos(j),-.093,.022,.022,.024);
  }
  if(person===3)ell(k*.087,1.155,-.164,.032,.175,.067);
  if(bob){
   ell(k*.077,1.22,-.154,.027,.119,.064);
   ell(k*.065,1.289,-.14,.03,.069,.046);
   for(let i=0;i<6;i++)ell(k*(.085+.002*i),1.213+i*.003,-.132-i*.006,.007,.089,.018,0x292326+i*0x010101);
  }
 }
}
