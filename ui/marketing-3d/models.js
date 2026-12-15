// Procedural hamster heads. Separate facial meshes use the existing GPU rig.
// Forward is +Z. The eye and jaw groups share the neck transform.
const hamsterFur=[0xd8a34a,0x96613b,0xf6f3ed,0x8d949c,0xe68942,0xe9d1a3,0x393b40,0x63402e];
function portraitMesh(x,bob,skin,hair){
 const fur=hamsterFur[person-1], muzzle=person===6?0xf5f2eb:0xf3dfc5;
 const ell=(a,y,z,w,h,d,k=fur,s=16)=>ball(x+a,y,z,w,h,d,k,0,s);
 joint=2;
 ell(0,1.242,-.14,.154,.142,.134,fur,24);
 for(const k of [-1,1]){
  ell(k*.117,1.354,-.17,.061,.071,.037,fur);
  ell(k*.119,1.357,-.139,.042,.049,.013,0xd69a99);
  ell(k*.087,1.19,-.039,.078,.067,.064,muzzle,20);
  if(person===7)ell(k*.089,1.27,-.047,.059,.068,.029,k===1?0xf6f2ea:fur);
  joint=17;
  ell(k*.074,1.278,-.018,.026,.036,.019,0x241d24);
  ell(k*.074-.007,1.29,-.001,.007,.009,.004,0xffffff,10);
  joint=2;
  for(let i=0;i<3;i++){
   const y=1.185+i*.014;
   rod([x+k*.091,y,.012],[x+k*(.202+i*.006),y+(i-1)*.021,.019],.0019,0x674c42,0,.0009,8);
  }
 }
 ell(0,1.214,.036,.028,.018,.019,0x77404c);
 joint=18;
 ell(0,1.163,.029,.033,.018,.014,0x6c3941);
 for(const k of [-1,1])box(x+k*.009,1.171,.042,.016,.025,.009,0xfff9ed);
 joint=2;
}
