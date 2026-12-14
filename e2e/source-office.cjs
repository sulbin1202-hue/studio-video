// Run with Electron. Isolated profile, no production preload or IPC.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bin-ui-'));
app.setPath('userData',dir);
app.disableHardwareAcceleration();
fs.cpSync(path.join(__dirname,'../ui'),path.join(dir,'ui'),{recursive:true});
const file=path.join(dir,'ui/app.js');
fs.writeFileSync(file,fs.readFileSync(file,'utf8').split('refresh().then(() =>')[0]+
  "S={channels:[{id:'ch'}],config:{}};");
const mock=`
window.errors=[];
window.onerror=(m,f,n)=>errors.push(m+' '+n);
window.onunhandledrejection=e=>errors.push(String(e.reason));
window.alert=m=>errors.push(m);
window.saved=[];
const fixture={project:{id:'p',channelId:'ch',title:'QA',step:2,log:[],nguon:{clips:[]},rev:'a'},
steps:[{n:1},{n:2}],length:{},budget:{},nguon:{clips:[],khoTotal:2}};
const files={files:[{name:'a.mp4',file:'a.mp4',size:10}]};
window.bs={onProjectChanged(){},onChatEvent(){},projects:async()=>[fixture.project],project:async()=>fixture,
nguonPickFolder:async()=>({...files,dir:'fake'}),nguonPickFiles:async()=>files,
nguonKho:async()=>[{clip:'one'},{clip:'two'}],
nguonAddKho:async(c,p,v)=>saved.push(...v),nguonAddFiles:async(c,p,v)=>saved.push(...v),
workspace:async()=>({roles:Array.from({length:8},(_,i)=>'Role '+i),jobs:[],tasks:[],rev:'a',legacy:window.old?{missing:[]}:null})};`;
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
 const desks=()=>{if(document.querySelectorAll('dialog[open] .depth .desk').length!==8)throw Error('office '+errors)};
 desks();await click('[data-op=close]');
 await click('#addFolder');await click('#pfOk');
 await click('#addFiles');await click('#pfOk');
 await click('[data-tool=kho]');await click('[data-k=one]');
 q('#modalSearch').value='two';q('#modalSearch').dispatchEvent(new Event('input'));
 await click('[data-k=two]');await click('#kOk');
 if(saved.join()!=='a.mp4,a.mp4,one,two')throw Error('selection '+saved);
 window.old=true;await click('#openStudio');desks();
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
 console.log('PASS SQLite office and folder scan');
 const w=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});
 await w.loadFile(html);
 console.log(await w.webContents.executeJavaScript('('+check.toString()+')()'));
 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
