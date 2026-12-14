import {randomUUID as uid,createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const graph={
 brief:[],source:[],analysis:['source'],script:['analysis','brief'],speech:['script'],
 cuts:['script','analysis'],music:[],mix:['speech','music'],subtitle:['script'],picture:['cuts'],
 master:['picture','mix','subtitle'],cover:[],package:['master','cover']
};
export function dependents(changed,edges=graph){
 const visiting=new Set(),done=new Set(),result=new Set(changed);
 function visit(k){
  if(visiting.has(k)||!Object.hasOwn(edges,k))throw Error('Đồ thị phụ thuộc không hợp lệ');
  if(done.has(k))return;
  visiting.add(k);
  for(const source of edges[k]){visit(source);if(result.has(source))result.add(k)}
  visiting.delete(k);done.add(k);
 }
 Object.keys(edges).forEach(visit);
 return [...result];
}
export const impact=op=>dependents(({brief:['brief'],priority:['analysis'],mix:['mix'],cue:['mix'],removeCue:['mix'],apply:['brief','mix'],relink:['source'],effect:['picture']})[op]||[]);
export function identities(p,prev){
 // Keep old adapter IDs for the editor. UUIDs belong to the immutable snapshot.
 const old=new Map((prev?.nguon?.clips||[]).map(x=>[x.key,x]));
 const clips=(p.nguon?.clips||[]).map(c=>{
   const prior=old.get(c.key);
   const assetId=prior?.assetId||c.assetId||uid();
   if(!c.doan)return {...c,assetId};
   const doan=c.doan.map(d=>{
     const source=(prior?.doan||[]).filter(x=>x.from<d.to&&x.to>d.from);
     const exact=source.find(x=>x.from===d.from&&x.to===d.to);
     return {...d,segmentId:exact?.segmentId||d.segmentId||uid(),parents:exact?.parents||source.map(x=>x.segmentId).filter(Boolean)};
   });
   return {...c,assetId,doan};
 });
 const next={...p,nguon:{...p.nguon,clips}};
 const units=new Map();
 for(const scene of prev?.script?.scenes||[])for(const beat of scene.beats||[]){
  const key=hash([beat.say,beat.footage?.map(f=>f.id)]);
  if(!units.has(key))units.set(key,[]);
  units.get(key).push(beat.unitId);
 }
 if(p.script){
   const seen=new Set();
   next.script={...p.script,scenes:p.script.scenes.map(scene=>({...scene,beats:scene.beats.map(b=>{
    const matched=units.get(hash([b.say,b.footage?.map(f=>f.id)]))?.shift();
    let unitId=b.unitId||matched;
    if(!unitId||seen.has(unitId))unitId=uid();
    seen.add(unitId);
    return {...b,unitId};
   })}))};
 }
 return next;
}
