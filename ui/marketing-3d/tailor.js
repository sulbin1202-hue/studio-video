// Garment profile: hem, waist, chest, shoulder and collar. Continuous seams in local metres.
function garment(x,id,coat){
 const wide=.98;
 const profile=[[.558,.179,.142],[.615,.183,.135],[.674,.167,.131],[.721,.139,.127],[.759,.136,.122],[.809,.156,.135],[.881,.173,.156],[.93,.176,.151],[.994,.192,.134],[1.024,.179,.112],[1.052,.086,.091]];
 const grid=profile.map(([y,w,d],j)=>Array.from({length:41},(_,i)=>{
  const a=i*pi/20,fold=.004*sin(11*a+j*.34)*(.65+.35*cos(j*2.7));
  return [[x+sin(a)*(wide*w+fold),y+.003*cos(4*a+j),-.157+(d+fold)*cos(a)],unit([sin(a),j>8?.68:.08,cos(a)]),coat,18,sin(a)*wide*w,y]
 }));
 for(let j=1;j<grid.length;j++)for(let i=0;i<40;i++){
  const a=grid[j-1],b=grid[j];for(const p of [a[i],a[i+1],b[i],b[i],a[i+1],b[i+1]])vertex(...p)
 }
 {
  // Seated drape follows the thigh rig.
  joint=15;
  for(let i=0;i<16;i++){
   const at=(n,z)=>[x+.195*sin((n/16-.5)*pi),.552+.113*cos((n/16-.5)*pi)-z*.121+.003*cos(n*2.4),z];
   const corners=[at(i,-.25),at(i+1,-.25),at(i+1,.182),at(i,.182)];
   joint=15;quad(...corners,navy,3);
   joint=16;quad(...corners.map(([x,y,z])=>[x,y-.002,z]),navy,3);
  }
  joint=1;
 }
}
function hands(x,k,h,skin,pen,coat){
 const wrist=[x+h,.816,.285],palm=[x+h,.806,.339];
 rod(wrist,palm,.025,skin,0,.03);
 ball(x+h,.811,.314,.028,.022,.032,skin);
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
 if(k<0){rod([x+h,.815,.261],[x+h,.815,.284],.037,ink,4);ball(x+h,.851,.272,.016,.005,.016,gold,4)}
}
