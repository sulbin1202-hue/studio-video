const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path');
const temp=fs.mkdtempSync(path.join(require('os').tmpdir(),'bin-phaseB-'));app.setPath('userData',temp);
app.whenReady().then(async()=>{
 const w=new BrowserWindow({show:false,width:1280,height:836,useContentSize:true,webPreferences:{backgroundThrottling:false,offscreen:true}});
 const wc=w.webContents;
 wc.on('paint',()=>{});
 wc.setFrameRate(60);
 wc.on('console-message',(e,...a)=>console.log(e.message||a[1]));
 const js=s=>wc.executeJavaScript(s);
 await w.loadFile(path.join(__dirname,process.argv.includes('--source')?'index.html':'Bin-Office.html'));
 await js("window.readyScene.then(()=>true)");await new Promise(r=>setTimeout(r,250));
 console.log(await js("gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)"));
 const info=await app.getGPUInfo('basic');
 console.log(info.gpuDevice.map(x=>x.deviceString),app.getGPUFeatureStatus().webgl);
 if(process.argv.includes('--measure')){
 await js("demo();document.querySelector('#sheet').hidden=true");
 const data={baselineMB:0,device:info.gpuDevice.map(x=>x.deviceString),webgl:await js("gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)"),tests:[]};
 const sample=()=>{const p=app.getAppMetrics();return {cpu:p.reduce((a,b)=>a+b.cpu.percentCPUUsage,0),mb:p.reduce((a,b)=>a+b.memory.workingSetSize,0)/1024,gpuPID:p.find(x=>x.type==='GPU')?.pid}};
 fs.writeFileSync("office-pid.txt",String(sample().gpuPID));data.baselineMB=sample().mb;console.log(sample());await js('measure(8,0)');
 for(const q of [0,1,2,3,0]){
 const stats=[];const started=new Date().toTimeString();const timer=setInterval(()=>stats.push(sample()),1000);
 let result=await js('measure(8,'+q+')');clearInterval(timer);
 result.started=started;result.cpu=stats.reduce((a,b)=>a+b.cpu,0)/stats.length;result.peakMB=Math.max(...stats.map(x=>x.mb));console.log(result);data.tests.push(result);
 fs.writeFileSync(path.join(__dirname,'office-benchmark.json'),JSON.stringify(data,null,2));
 }
 }else{
 await js(`(()=>{
 const baseline=screen.map(a=>a.slice());
 for(const [i,[x,y]] of baseline.entries()){
 drag=[0,0,0,0];canvas.onpointerup({clientX:0,clientY:0,offsetX:x,offsetY:y});
 if(selectedRole!==i+1)throw Error('pick '+i);
 }
 window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
 if(selected!==0)throw Error('reset');
 const prior=target[5];canvas.onwheel({preventDefault(){},deltaY:-120});
 if(target[5]>=prior)throw Error('zoom');choose(0);
 })()`);
 console.log('PASS pick, zoom, reset');
 await js(`document.querySelector('#quality').selectedIndex=2;resize()`);
 await js(`(()=>{
 const q=document.querySelector('#quality');
 for(let i=0;i<4;i++){q.selectedIndex=i;q.onchange();if(canvas.width!==levels[i][1])throw Error('Quality')}
 document.querySelector('#defaults').click();if(q.value!=='Medium')throw Error('Reset');
 document.querySelector('#flat').click();if(!document.body.classList.contains('flat'))throw Error('2d');document.querySelector('#flat').click();
 const a=BinOffice.connect('A');a.receive({projectId:'A',sequence:1,online:true,title:'QA-A'});
 const b=BinOffice.connect('B');if(a.receive({projectId:'A',sequence:2,online:true})||office.title==='QA-A')throw Error('Stale');
 b.close();q.selectedIndex=2;resize();
 })()`);
 console.log('PASS 4 presets, reset, 2D, project isolation');
 await js(`(()=>{
  const test=BinOffice.connect('fixture');
  test.receive({projectId:'fixture',sequence:1,online:true,rev:'f',jobs:[{role:3,status:'RUNNING',type:'kich-ban'}]});
  if(office.rows[2].state!=='WRITING')throw Error('writing');
  test.receive({projectId:'fixture',sequence:2,online:true,rev:'f',jobs:[{role:3,status:'CANCELLED'}]});
  poseRig(performance.now());if(blends[8]!==0)throw Error('motion after cancellation');
  test.close();
 })()`);
 console.log('PASS bridge and stop');
 if(process.argv.includes('--tour')){
  await w.loadFile(path.join(__dirname,'index.html'),{hash:'demo'});
  await js("window.readyScene.then(()=>true)");
  await js("document.querySelector('#hold').click()");
  for(const i of [13,29,61]){
   await js("(()=>{let el=document.querySelector('#playhead');el.value="+i+";el.dispatchEvent(new Event('input'))})()");
   await new Promise(r=>setTimeout(r,2400));
   if(await js("gl.getError()!==0"))throw Error('tour WebGL');
   fs.writeFileSync(path.join(__dirname,'view'+i+'demo.jpg'),(await wc.capturePage()).resize({width:960}).toJPEG(90));
  }
 }else {
 await js(String.raw`(()=>{
  const test=BinOffice.connect('sample');
  test.receive({projectId:'sample',sequence:1,online:true,title:'La\u0306 \u0301p đặt PC tại Memoryzone',jobs:[]});
  choose(2);target[3]=.93;redrawBoard();document.querySelector('#sheet').hidden=false;
  if(document.querySelector('#sheet h2').textContent!=='Lắp đặt PC tại Memoryzone')throw Error('Vietnamese title');
 })()`);
 await new Promise(r=>setTimeout(r,2200));
 fs.writeFileSync(path.join(__dirname,'view-panel.jpg'),(await wc.capturePage()).resize({width:960}).toJPEG(90));
 await js("BinOffice.connect('empty').close()");
 for(const i of [0,2,3,5,1,4,6,7,8,9,10,11,12,13,14,15,16,17,18]){
 await js("document.querySelector('#sheet').hidden=true");
 await js(i===18?"demo(true);document.querySelector('#sheet').hidden=true":i===17?"demo();focusPerson(5)":i===16?'choose(0);document.querySelector("#light").click()':'choose('+i+')');
 await new Promise(r=>setTimeout(r,2000));
 if(await js("gl.getError()!==0"))throw Error("GL error "+i);
 const pic=await wc.capturePage();fs.writeFileSync(path.join(__dirname,'view'+i+'.jpg'),pic.resize({width:960}).toJPEG(89));
 console.log(i,await js('JSON.stringify([pose,gl.getError()])'));
 }}}
 app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
