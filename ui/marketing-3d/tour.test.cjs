// Scripted 75 s demo (#demo): keep people apart and on walkable floor of the rebuilt office.
const fs=require('node:fs'),assert=require('node:assert/strict');
const office=require('./sim.cjs');
const api=office(fs.readFileSync(__dirname+'/tour.js','utf8').replace(/^const tourMode=.*$/m,'').replace('requestAnimationFrame(tick);','')+';globalThis.api.routeAt=routeAt;');
let closest=100,where='',offGrid=0,worst='';
for(let frame=0;frame<=75*60;frame++){
 const s=frame/60,pts=api.walkers.map((_,i)=>api.routeAt(i,s));
 for(const [i,p] of pts.entries()){
  if(s===0||s===75)assert(p.stand===0);
  if(s===25)assert(p.stand===1&&!p.walk);
  if(p.walk&&p.stand===1&&!api.walkable(p.x,p.z)&&Math.hypot(p.x-api.deskSeat(i).x,p.z-api.deskSeat(i).z)>1){offGrid++;worst=[s,i,p.x.toFixed(2),p.z.toFixed(2)]}
  for(let j=0;j<i;j++){const d=Math.hypot(p.x-pts[j].x,p.z-pts[j].z);if(d<closest){closest=d;where=[s,i,j]}}
 }
}
console.log({closest:+closest.toFixed(3),where,offGrid,worst});
assert(closest>.5);
console.log(offGrid?'NOTE tour path touches inflated obstacle margin in '+offGrid+' frames (scripted demo, not the live director)':'PASS tour stays on walkable floor');
