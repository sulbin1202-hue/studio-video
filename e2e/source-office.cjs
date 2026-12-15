// Run with Electron. Isolated profile, no production preload or IPC.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bin-ui-'));
app.setPath('userData',dir);
// Use hardware WebGL2 when available.
fs.cpSync(path.join(__dirname,'../ui'),path.join(dir,'ui'),{recursive:true});
const file=path.join(dir,'ui/app.js');
fs.writeFileSync(file,fs.readFileSync(file,'utf8').split('refresh().then(() =>')[0]+
  "S={channels:[{id:'ch'}],config:{}};");
const mock=`
window.errors=[];
window.onerror=(m,f,n)=>errors.push(m+' '+n);
window.onunhandledrejection=e=>errors.push(String(e.reason));
window.alert=m=>errors.push(m);
window.saved=[];window.operations=[];
const fixture={project:{id:'p',channelId:'ch',title:'QA',employeeResults:{demo:{proposal:'Draft'}},step:2,log:[],nguon:{clips:[]},rev:'a'},
steps:[{n:1},{n:2}],length:{min:10,max:15},budget:{},nguon:{clips:[],khoTotal:2}};
const files={files:[{name:'a.mp4',file:'a.mp4',size:10}]};
window.bs={onProjectChanged(){},onChatEvent(){},projects:async()=>[fixture.project],project:async()=>fixture,
nguonPickFolder:async()=>({...files,dir:'fake'}),nguonPickFiles:async()=>files,
nguonKho:async()=>[{clip:'one'},{clip:'two'}],
nguonAddKho:async(c,p,v)=>saved.push(...v),nguonAddFiles:async(c,p,v)=>saved.push(...v),
workspace:async a=>{\n window.operations.push(a.op);
 if(a.op==='assign'){window.assigned=[a.role,a.text];return {}}
 return ({roles:['Chiến lược','Footage','Biên kịch','Đạo diễn','Dựng phim','Âm thanh','Kiểm định','Xuất bản'],jobs:window.active||[],tasks:window.old?[]:[{id:"demo",role:1,status:"READY_FOR_REVIEW"}],rev:fixture.project.rev,legacy:window.old?{missing:[]}:null})}};`;
fs.writeFileSync(path.join(dir,'ui/mock.js'),mock);
const html=path.join(dir,'ui/index.html');
fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace('<script src="md.js">','<script src="mock.js"></script><script src="md.js">'));
async function check(){
 const q=s=>document.querySelector(s);
 const click=async s=>{
   if(!q(s)||q(s).disabled)throw Error(s+' unavailable '+window.errors);
   q(s).click();await new Promise(r=>setTimeout(r,25));
 };
 await click('[data-tool=office]');await click('#toolProjects button');
 for(let n=0;n<120&&!q('#ws-studio')?.contentWindow?.officeSelection;n++)await new Promise(r=>setTimeout(r,100));
 const frame=q('#ws-studio')?.contentWindow;
 if(!frame?.officeSelection)throw Error('Missing embedded office '+q('#ws-talk')?.textContent+' '+errors);
 const before=operations.length;
 q('#ws-text').value='KEEP';
 await click('[data-op=tour]');
 const getTour=()=>q('.bs-tour iframe')?.contentWindow;
 for(let n=0;n<160&&!getTour()?.document.querySelector('#hold');n++)await new Promise(r=>setTimeout(r,100));
 const movie=getTour(),m=s=>movie.document.querySelector(s);
 if(!m('#hold'))throw Error('tour not mounted');
 await movie.readyScene;
 const jump=async n=>{m('#playhead').value=n;m('#playhead').dispatchEvent(new movie.Event('input'));await new Promise(r=>setTimeout(r,520))};
 await jump(23);
 if(!m('#caption').textContent.includes('Họp')||m('#markers').querySelectorAll('span:not([hidden])').length!==8)throw Error('meeting');
 await jump(29);
 if(m('#envelope').hidden||!m('#caption').textContent.includes('→'))throw Error('handoff');
 m('#hold').click();await new Promise(r=>setTimeout(r,140));
 const paused=m('#playhead').value;await new Promise(r=>setTimeout(r,320));
 if(m('#playhead').value!==paused)throw Error('pause');
 await jump(75);if(m('#hold').textContent!=='Xem lại')throw Error('end');
 m('#hold').click();await new Promise(r=>setTimeout(r,300));
 if(+m('#playhead').value>=2)throw Error('replay');
 await click('.bs-tour button');
 await new Promise(r=>setTimeout(r,120));
 if(q('.bs-tour')||q('#ws-text').value!=='KEEP'||window.assigned||operations.slice(before).some(op=>op!=='pulse'))throw Error('demo leaked '+operations.slice(before));
 q('#ws-text').value='';
 console.log('PASS offline demo, meeting, handoff, pause, replay, stop, draft preservation');
 frame.document.querySelectorAll('nav button')[3].click();
 if(!q('#ws-recipient h3').textContent.includes('Gia Hân'))throw Error('recipient');
 q('#ws-text').value='test-Gia-Han';
 frame.document.querySelectorAll('nav button')[2].click();
 if(q('#ws-text').value)throw Error('draft leak');
 frame.document.querySelectorAll('nav button')[3].click();
 if(q('#ws-text').value!=='test-Gia-Han')throw Error('lost draft');
 await click('[data-op=assign]');
 if(window.assigned?.[0]!==5||window.assigned[1]!=='test-Gia-Han')throw Error('wrong role');
 window.assigned=null;
 for(let n=0;n<120&&!q('#ws-studio')?.contentWindow?.officeSelection;n++)await new Promise(r=>setTimeout(r,100));
 if(!q('#ws-studio')?.contentWindow?.officeSelection)throw Error('office remount');
 console.log('PASS modern office, recipient, drafts, assignment and remount');
 await click('[data-op=compact]');
 const desks=()=>{if(document.querySelectorAll('dialog[open] .crew-list button').length!==8)throw Error('office '+errors+' '+[...document.querySelectorAll('dialog')].map(d=>d.open+':'+d.innerText.slice(0,140)))};
 desks();
 const room=q('#ws-room'),rect=room.getBoundingClientRect();
 window.snapshot=room.toDataURL();
 room.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width*357/1080,clientY:rect.top+rect.height*315/500}));
 await new Promise(r=>setTimeout(r,60));
 if(!q('.crew-list .chosen').textContent.includes('Thảo Vy'))throw Error('hit test '+q('.crew-list .chosen').textContent);
 await click('[data-op=hello]');
 if(!q('#ws-talk').textContent.includes('Chào Bin'))throw Error('hello');
 await click('[data-op=motion]');
 await click('[data-op=toggle]');
 if(document.querySelectorAll('.desk').length!==8)throw Error('2D');
 await click('[data-op=toggle]');
 await click('.crew-list button');
 await click('[data-op=handoff]');
 if(window.assigned||!q('#ws-text').value.includes('Draft'))throw Error('handoff');
 await click('[data-op=assign]');
 if(window.assigned?.[0]!==2)throw Error('assign '+errors);
 window.active=[{role:2,status:'RUNNING',type:'test'}];fixture.project.rev='b';
 await new Promise(r=>setTimeout(r,2400));
 if(!q('#ws-talk')?.textContent.includes('RUNNING'))throw Error('job refresh '+errors);
 const start=q('#ws-room').toDataURL();
 window.jobSnapshot=start;
 await new Promise(r=>setTimeout(r,1200));
 if(start===q('#ws-room').toDataURL())throw Error('animation');
 window.active=[];fixture.project.rev='c';
 await new Promise(r=>setTimeout(r,2200));
 if(!q('#ws-talk')?.textContent.includes('Đang nghỉ'))throw Error('idle');
 await click('[data-op=close]');
 await click('#addFolder');await click('#pfOk');
 await click('#addFiles');await click('#pfOk');
 await click('[data-tool=kho]');await click('[data-k=one]');
 q('#modalSearch').value='two';q('#modalSearch').dispatchEvent(new Event('input'));
 await click('[data-k=two]');await click('#kOk');
 if(saved.join()!=='a.mp4,a.mp4,one,two')throw Error('selection '+saved);
 window.old=true;await click('#openStudio');await click('dialog[open] [data-op=compact]');desks();
 if(errors.length)throw Error(errors.join());
 return 'PASS office, folder, files, filtered library, legacy preview';
}
app.whenReady().then(async()=>{
 const {createStudio}=await import('../core/studio.mjs');
 const {saveChannel,blankChannel}=await import('../core/channels.mjs');
 const {operate}=await import('../core/operations.mjs');
 const {scanFolder}=await import('../core/nguon.mjs');
 const channelId=saveChannel(dir,blankChannel('QA')).channel.id;
 const studio=createStudio({config:()=>({dataDir:dir,legacyStudioDir:dir})});
 const {id,rev}=studio.create({channelId,idea:'QA'}).project;
 const info=await operate({data:dir,studio},{op:'info',channelId,id,rev});
 if(info.roles.length!==8||info.rev!==rev)throw Error('dashboard');
 fs.mkdirSync(path.join(dir,'fake'));
 fs.writeFileSync(path.join(dir,'fake','test.mp4'),'fake');
 if(scanFolder(path.join(dir,'fake')).length!==1)throw Error('folder');
 await operate({data:dir,studio},{op:'assign',channelId,id,rev,role:3,text:'Test draft'});
 const after=await operate({data:dir,studio},{op:'info',channelId,id,rev});
 if(!after.tasks.some(t=>t.role===3&&t.text==='Test draft'&&t.status==='PENDING'))throw Error('real queue');
 console.log('PASS SQLite office and folder scan');
 const w=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{backgroundThrottling:false,offscreen:true}});
 w.webContents.on('console-message',e=>console.log(e.message?.slice(0,220)));
 await w.loadFile(html);
 console.log(await w.webContents.executeJavaScript('('+check.toString()+')()'));
 if(process.argv.includes('--snapshot')){
  fs.writeFileSync(path.join(dir,'qa.png'),Buffer.from((await w.webContents.executeJavaScript('window.snapshot')).split(',')[1],'base64'));
  fs.writeFileSync(path.join(dir,'job.png'),Buffer.from((await w.webContents.executeJavaScript('window.jobSnapshot')).split(',')[1],'base64'));
  console.log(dir);
 }
 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
