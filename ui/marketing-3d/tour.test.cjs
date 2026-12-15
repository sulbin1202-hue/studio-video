const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=['scene.js','navigation.js','tour.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n');
vm.runInNewContext(src+`
let closest=100,where='',invalid=0;
for(let frame=0;frame<=75*60;frame++){
 const s=frame/60;
 const pts=seats.map((_,i)=>routeAt(i,s));
 for(const [i,p] of pts.entries()){
  if(s===0||s===75)assert(p.stand===0);
  if(s===25)assert(p.stand===1&&!p.walk);
  for(const [x,z,dx,dz,owner] of bounds)if(i!==owner&&Math.hypot(Math.max(0,Math.abs(x-p.x)-dx),Math.max(0,Math.abs(z-p.z)-dz))<.222)invalid++;
  for(let j=0;j<i;j++){
   const d=Math.hypot(p.x-pts[j].x,p.z-pts[j].z);
   if(d<closest){closest=d;where=[s,i,j]}
  }
 }
}
console.log({closest,where,invalid});assert(closest>.51);assert(!invalid);
`,{requestAnimationFrame(){},tick(){},location:{hash:''},console,assert})
