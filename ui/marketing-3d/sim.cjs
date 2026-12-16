// H7-ANIM-01 · Headless loader: runs the real office scripts with a stub WebGL/DOM so tests
// can build the real geometry, bake the navigation grid and step the life director.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function stub(){const f=function(){return P};const P=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>1:k==='then'?undefined:k==='decode'?()=>Promise.resolve():P,set:()=>true,apply:()=>P,construct:()=>P});return P}
const FILES=['textures.js','scene.js','navigation.js','animation.js','events.js','board.js','interior.js','engine.js','tailor.js','models.js','characters.js','behavior.js','studio.js'];
module.exports=function office(extra=''){
 const S=stub();
 const ctx={document:S,Image:function(){return S},location:{hash:''},requestAnimationFrame(){},matchMedia:()=>({matches:false}),
  localStorage:{getItem(){return null},setItem(){}},console,Promise,performance:{now:()=>0},structuredClone,module:undefined,$:()=>S,tourMode:false};
 ctx.window=ctx;vm.createContext(ctx);
 const src=FILES.map(f=>fs.readFileSync(path.join(__dirname,f),'utf8')).join('\n;\n')+`
;buildNav([opaque,transparent]);
globalThis.api={NAV,walkers,directOffice,updateCharacters,toggleDemoMeeting,demoMeetingActive,director,RES,normalize,SPOTS,deskSeat,seedRandom,walkable,findPath,charVertices:()=>{const m=buildCharacters();return (m.opaque.length+m.fur.length)/16}};
`+extra;
 vm.runInContext(src,ctx,{filename:'office.js'});
 return ctx.api;
};
