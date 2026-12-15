// Garment profile: hem, waist, chest, shoulder and collar. Continuous seams in local metres.
function garment(x,id,coat){
 const male=id%2===0,knit=id===3||id===6,wide=male?1.08:.98;
 const profile=[[.558,.179,.142],[.615,.183,.135],[.674,.167,.131],[.721,male?.165:.139,.127],[.759,male?.163:.136,.122],[.809,.156,.135],[.881,.173,.156],[.93,.176,.151],[.994,.192,.134],[1.024,.179,.112],[1.052,.086,.091]];
 const grid=profile.map(([y,w,d],j)=>Array.from({length:41},(_,i)=>{
  const a=i*pi/20,fold=.004*sin(11*a+j*.34)*(.65+.35*cos(j*2.7));
  return [[x+sin(a)*(wide*w+fold),y+.003*cos(4*a+j),-.157+(d+fold)*cos(a)],unit([sin(a),j>8?.68:.08,cos(a)]),coat,3,0,0]
 }));
 for(let j=1;j<grid.length;j++)for(let i=0;i<40;i++){
  const a=grid[j-1],b=grid[j];for(const p of [a[i],a[i+1],b[i],b[i],a[i+1],b[i+1]])vertex(...p)
 }
 const trim=knit?0xc4a891:male?0x465776:0xb59d83;
 for(const k of [-1,1]){
  rod([x+k*.063,.718,-.041],[x+k*.129,.733,-.077],.0045,trim,3);
  if(knit)for(let j=0;j<7;j++)rod([x+k*.072,1.03+j*.005,-.151],[x+k*.064,1.033+j*.005,-.154],.004,trim,3);
 }
 if(!knit)for(const y of [.733,.79])ball(x,y,-.019,.007,.007,.004,id===1?gold:ink,4);
 if(id===3||id===7){
  // Seated drape follows the thigh rig.
  joint=5;
  for(let i=0;i<16;i++){
   const at=(n,z)=>[x+.195*sin((n/16-.5)*pi),.552+.113*cos((n/16-.5)*pi)-z*.121+.003*cos(n*2.4),z];
   quad(at(i,-.25),at(i+1,-.25),at(i+1,.182),at(i,.182),id===3?navy:0xd8c8af,3);
  }
  joint=1;
 }
}
function hands(x,k,h,skin,pen,coat){
 const wrist=[x+h,.816,.285],palm=[x+h,.806,.339];
 rod(wrist,palm,.025,skin,0,.03);
 ball(...palm,.036,.019,.049,skin,0,20);
 const finger=(p,q,r,s)=>rod(p,q,r,skin,0,s,10);
 const thumb=[x+h-k*.048,.794,.38];
 finger([x+h-k*.021,.804,.324],[x+h-k*.04,.804,.355],.013,.01);
 finger([x+h-k*.04,.804,.355],thumb,.01,.008);
 ball(...thumb,.008,.008,.008,skin);
 for(let j=0;j<4;j++){
  joint=(k<0?7:11)+j;
  const dx=(j-1.5)*.016*k,length=[.065,.074,.068,.055][j],knuckle=[x+h+dx,.806,.361];
  const mid=[x+h+dx*1.16,.804,.362+length*.55];
  const tip=[x+h+dx*1.31,.791,.362+length];
  finger(knuckle,mid,.008,.007);finger(mid,tip,.007,.0058);
  ball(...mid,.007,.007,.008,skin,0,8);ball(...tip,.006,.006,.006,skin,0,8);
  ball(tip[0],tip[1]+.004,tip[2]-.004,.004,.002,.006,0xefc7b2,0,8);
 }
 joint=k<0?3:4;
 const seam=[x+h,.815,.293];
 rod([x+h,.815,.274],seam,.036,coat,3,.033);
 rod(seam,[x+h,.815,.302],.031,cream,3,.03);
 if(pen)rod([x+h-.047,.786,.392],[x+h+.014,.925,.336],.004,ink,4);
 if(k<0)ball(x+h,.849,.278,.019,.005,.019,gold,4);
}
