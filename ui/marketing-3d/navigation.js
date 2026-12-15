// H7-ANIM-01 · Navigation. Pure logic (no WebGL/DOM) so test.cjs can run it in node.
// Occupancy grid baked from the real scene triangles, A* with line-of-sight smoothing,
// agent-agent avoidance with wait → replan. Units: metres, yaw 0 = facing +Z.
const NAV={x0:-8.95,z0:-4.3,x1:8.95,z1:7.4,cell:.1,w:0,h:0,solid:null,clear:null,radius:.23};
function navIndex(x,z){
 const i=Math.floor((x-NAV.x0)/NAV.cell),j=Math.floor((z-NAV.z0)/NAV.cell);
 return i<0||j<0||i>=NAV.w||j>=NAV.h?-1:j*NAV.w+i;
}
function navCenter(c){return [NAV.x0+(c%NAV.w+.5)*NAV.cell,NAV.z0+(Math.floor(c/NAV.w)+.5)*NAV.cell]}
// meshes: objects with {data:Float32Array,length} in the engine vertex layout (16 floats).
// extra: [cx,cz,halfX,halfZ] rectangles added by hand (none needed when geometry is complete).
function buildNav(meshes,extra=[]){
 NAV.w=Math.ceil((NAV.x1-NAV.x0)/NAV.cell);NAV.h=Math.ceil((NAV.z1-NAV.z0)/NAV.cell);
 const solid=NAV.solid=new Uint8Array(NAV.w*NAV.h);
 const mark=(ax,az,bx,bz)=>{
  const i0=Math.max(0,Math.floor((ax-NAV.x0)/NAV.cell)),i1=Math.min(NAV.w-1,Math.floor((bx-NAV.x0)/NAV.cell));
  const j0=Math.max(0,Math.floor((az-NAV.z0)/NAV.cell)),j1=Math.min(NAV.h-1,Math.floor((bz-NAV.z0)/NAV.cell));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)solid[j*NAV.w+i]=1;
 };
 for(const mesh of meshes){
  const d=mesh.data;
  for(let k=0;k+47<mesh.length;k+=48){
   const mat=d[k+9];
   if(mat===7||mat===5||mat===13||mat===6)continue; // shadows, signs, skyline, sky
   let ylo=1e9,yhi=-1e9,xlo=1e9,xhi=-1e9,zlo=1e9,zhi=-1e9;
   for(let v=0;v<3;v++){
    const o=k+v*16,x=d[o],y=d[o+1],z=d[o+2];
    if(y<ylo)ylo=y;if(y>yhi)yhi=y;if(x<xlo)xlo=x;if(x>xhi)xhi=x;if(z<zlo)zlo=z;if(z>zhi)zhi=z;
   }
   if(yhi<.07||ylo>1.45)continue;
   if(xhi-xlo>6||zhi-zlo>6)continue; // floor/sky slabs
   mark(xlo,zlo,xhi,zhi);
  }
 }
 for(const [cx,cz,hx,hz] of extra)mark(cx-hx,cz-hz,cx+hx,cz+hz);
 // Grid edge counts as wall.
 for(let i=0;i<NAV.w;i++){solid[i]=1;solid[(NAV.h-1)*NAV.w+i]=1}
 for(let j=0;j<NAV.h;j++){solid[j*NAV.w]=1;solid[j*NAV.w+NAV.w-1]=1}
 const clear=NAV.clear=new Uint8Array(NAV.w*NAV.h);
 const r=Math.ceil(NAV.radius/NAV.cell),offs=[];
 for(let dj=-r;dj<=r;dj++)for(let di=-r;di<=r;di++)if(Math.hypot(di,dj)*NAV.cell<=NAV.radius+.001)offs.push([di,dj]);
 for(let j=0;j<NAV.h;j++)for(let i=0;i<NAV.w;i++){
  let ok=1;
  for(const [di,dj] of offs){
   const a=i+di,b=j+dj;
   if(a<0||b<0||a>=NAV.w||b>=NAV.h||solid[b*NAV.w+a]){ok=0;break}
  }
  clear[j*NAV.w+i]=ok;
 }
 return NAV;
}
function walkable(x,z,blocked){
 const c=navIndex(x,z);
 return c>=0&&NAV.clear[c]===1&&!(blocked&&blocked.has(c));
}
function nearestClear(x,z,blocked,max=1.6){
 if(walkable(x,z,blocked))return [x,z];
 const s=navIndex(x,z);if(s<0)return null;
 const si=s%NAV.w,sj=Math.floor(s/NAV.w),R=Math.ceil(max/NAV.cell);
 let best=null,bd=1e9;
 for(let dj=-R;dj<=R;dj++)for(let di=-R;di<=R;di++){
  const i=si+di,j=sj+dj;if(i<0||j<0||i>=NAV.w||j>=NAV.h)continue;
  const c=j*NAV.w+i;if(!NAV.clear[c]||blocked?.has(c))continue;
  const [cx,cz]=navCenter(c),d=Math.hypot(cx-x,cz-z);
  if(d<bd){bd=d;best=[cx,cz]}
 }
 return best;
}
// Exact: visits every grid cell the segment touches (Amanatides–Woo traversal).
function lineClear(ax,az,bx,bz,blocked){
 const C=NAV.cell;
 let i=Math.floor((ax-NAV.x0)/C),j=Math.floor((az-NAV.z0)/C);
 const ei=Math.floor((bx-NAV.x0)/C),ej=Math.floor((bz-NAV.z0)/C);
 const dx=bx-ax,dz=bz-az,si=Math.sign(dx),sj=Math.sign(dz);
 const tdx=si?C/Math.abs(dx):Infinity,tdz=sj?C/Math.abs(dz):Infinity;
 const fx=(ax-NAV.x0)/C-i,fz=(az-NAV.z0)/C-j;
 let tx=si>0?(1-fx)*tdx:si<0?fx*tdx:Infinity,tz=sj>0?(1-fz)*tdz:sj<0?fz*tdz:Infinity;
 const ok=(i,j)=>i>=0&&j>=0&&i<NAV.w&&j<NAV.h&&NAV.clear[j*NAV.w+i]===1&&!(blocked&&blocked.has(j*NAV.w+i));
 for(let n=0;n<4000;n++){
  if(!ok(i,j))return false;
  if(i===ei&&j===ej)return true;
  if(Math.abs(tx-tz)<1e-12){if(!ok(i+si,j)||!ok(i,j+sj))return false;tx+=tdx;tz+=tdz;i+=si;j+=sj}
  else if(tx<tz){tx+=tdx;i+=si}else{tz+=tdz;j+=sj}
 }
 return false;
}
// Binary heap A* over clear cells, 8-connected without corner cutting.
function findPath(ax,az,bx,bz,blocked){
 if(!NAV.clear)return null;
 const s0=nearestClear(ax,az,blocked),g0=nearestClear(bx,bz,blocked);
 if(!s0||!g0)return null;
 const start=navIndex(...s0),goal=navIndex(...g0),W=NAV.w;
 const g=new Float32Array(NAV.w*NAV.h).fill(Infinity),from=new Int32Array(NAV.w*NAV.h).fill(-1),closed=new Uint8Array(NAV.w*NAV.h);
 const heap=[],gi=goal%W,gj=Math.floor(goal/W);
 const h=c=>{const dx=Math.abs(c%W-gi),dz=Math.abs(Math.floor(c/W)-gj);return Math.max(dx,dz)+.4142*Math.min(dx,dz)};
 const push=(c,f)=>{heap.push([f,c]);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}};
 const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}return top};
 g[start]=0;push(start,h(start));
 const ok=c=>NAV.clear[c]===1&&!(blocked&&blocked.has(c));
 let found=false;
 while(heap.length){
  const [,c]=pop();if(closed[c])continue;closed[c]=1;
  if(c===goal){found=true;break}
  const i=c%W,j=Math.floor(c/W);
  for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
   if(!di&&!dj)continue;
   const a=i+di,b=j+dj;if(a<0||b<0||a>=W||b>=NAV.h)continue;
   const n=b*W+a;if(!ok(n)||closed[n])continue;
   if(di&&dj&&(!ok(j*W+a)||!ok(b*W+i)))continue;
   const cost=g[c]+(di&&dj?1.4142:1);
   if(cost<g[n]){g[n]=cost;from[n]=c;push(n,cost+h(n))}
  }
 }
 if(!found)return null;
 const cells=[];for(let c=goal;c!==-1;c=from[c])cells.push(navCenter(c));
 cells.reverse();
 // String pulling.
 const pts=[[ax,az]];
 let anchor=[ax,az];
 if(!walkable(ax,az,blocked)){pts.push(s0);anchor=s0}
 for(let k=1;k<cells.length;k++){
  if(!lineClear(anchor[0],anchor[1],cells[k][0],cells[k][1],blocked)){pts.push(cells[k-1]);anchor=cells[k-1]}
 }
 const last=[bx,bz];
 const end=cells[cells.length-1];
 if(walkable(bx,bz,blocked)&&lineClear(anchor[0],anchor[1],bx,bz,blocked))pts.push(last);
 else{pts.push(end);if(walkable(bx,bz,blocked)&&lineClear(end[0],end[1],bx,bz,blocked))pts.push(last)}
 // Drop duplicates.
 return pts.filter((p,k)=>!k||Math.hypot(p[0]-pts[k-1][0],p[1]-pts[k-1][1])>.02);
}
function rotateTo(a,b,s){return a+Math.max(-s,Math.min(s,Math.atan2(Math.sin(b-a),Math.cos(b-a))))}
function angleDiff(a,b){return Math.atan2(Math.sin(b-a),Math.cos(b-a))}
const AGENT_GAP=.5,WALK_SPEED=.95;
// Move one agent along agent.route. Returns 'walking' | 'arrived' | 'blocked'.
function stepAgent(a,dt,all){
 if(!a.route||!a.route.length)return 'arrived';
 const [tx,tz]=a.route[0],dx=tx-a.x,dz=tz-a.z,d=Math.hypot(dx,dz);
 if(d<.03){if(!all.some(o=>o!==a&&Math.hypot(o.x-tx,o.z-tz)<AGENT_GAP)){a.x=tx;a.z=tz}a.route.shift();return a.route.length?'walking':'arrived'}
 const heading=Math.atan2(dx,dz),turn=angleDiff(a.yaw,heading);
 a.yaw=rotateTo(a.yaw,heading,dt*6.5);
 const align=Math.max(0,Math.cos(turn));
 // Ease in/out: slow near the final point.
 const remaining=a.route.reduce((s,p,k)=>s+(k?Math.hypot(p[0]-a.route[k-1][0],p[1]-a.route[k-1][1]):d),0);
 const want=WALK_SPEED*align*align*Math.min(1,.35+remaining*1.4);
 a.speed+=(want-a.speed)*Math.min(1,dt*6);
 let s=Math.min(d,a.speed*dt);
 const nx=a.x+dx/d*s,nz=a.z+dz/d*s;
 // Yield to whoever is ahead.
 let blocker=null;
 for(const o of all){
  if(o===a)continue;
  const ox=o.x-a.x,oz=o.z-a.z,od=Math.hypot(ox,oz);
  const after=Math.hypot(o.x-nx,o.z-nz);
  if(after<AGENT_GAP&&after<od+1e-6){blocker=o;break}
 }
 if(blocker){a.speed=0;a.wait=(a.wait||0)+dt;a.blocker=blocker;return 'blocked'}
 a.wait=0;a.blocker=null;
 a.x=nx;a.z=nz;a.dist+=s;
 return 'walking';
}
// Blocked set of grid cells around other agents (used when replanning after a long wait).
function agentCells(a,all,r=.42){
 const set=new Set();
 for(const o of all){
  if(o===a)continue;
  const R=Math.ceil(r/NAV.cell),c=navIndex(o.x,o.z);if(c<0)continue;
  const ci=c%NAV.w,cj=Math.floor(c/NAV.w);
  for(let dj=-R;dj<=R;dj++)for(let di=-R;di<=R;di++)if(Math.hypot(di,dj)*NAV.cell<=r){
   const i=ci+di,j=cj+dj;if(i>=0&&j>=0&&i<NAV.w&&j<NAV.h)set.add(j*NAV.w+i);
  }
 }
 // Never block the agent's own cell.
 const own=navIndex(a.x,a.z);set.delete(own);
 return set;
}
if(typeof module!=='undefined')module.exports={NAV,buildNav,findPath,walkable,nearestClear,lineClear,stepAgent,agentCells,rotateTo,angleDiff};
