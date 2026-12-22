import {recognizePC,inspectClips,shotPreview,testGPU} from './engine.mjs';
import {pipeline} from 'node:stream/promises';
import {createWriteStream} from 'node:fs';
const previews=new Map();
import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {CAPABILITIES,command,binaries,analyzeMusic,prepareSources,planTimeline,renderTimeline,validateBrief} from './engine.mjs';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const root=path.resolve(process.env.RENEW_DATA_DIR||path.join(process.env.LOCALAPPDATA||os.homedir(),'BinStudio-Renew-Dev'));
await fs.mkdir(root,{recursive:true});const token=randomBytes(32).toString('hex');let plan=null,job=null,controller=null;let busy=false;
if(/^[0-9a-f-]{36}$/.test(process.env.RENEW_RESTORE_ID||'')){
  const id=process.env.RENEW_RESTORE_ID,dir=path.join(root,id);
  const timeline=JSON.parse(await fs.readFile(path.join(dir,'timeline.json'),'utf8'));
  plan={id,dir,timeline};
}
const port=Number(process.env.RENEW_PORT||47821);const origin=`http://127.0.0.1:${port}`;
const remote=process.env.BIN_HOST||'';
if(remote&&!/^[a-z0-9-]+[.][a-z0-9-]+[.]ts[.]net$/.test(remote))throw Error('Invalid private host');
let note='';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
const send=(res,code,obj)=>{res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));};
async function body(req){let chunks=[],n=0;for await(const b of req){n+=b.length;if(n>256*1024)throw Error('Request too large');chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
async function file(res,req,p,mime){const st=await fs.stat(p),r=req.headers.range;const base={...headers,'Content-Type':mime,'Accept-Ranges':'bytes'};let start=0,end=st.size-1;if(r){const m=/^bytes=(\d+)-(\d*)$/.exec(r);if(!m||Number(m[1])>=st.size){res.writeHead(416,{...base,'Content-Range':`bytes */${st.size}`});return res.end();}start=Number(m[1]);end=m[2]?Math.min(end,Number(m[2])):end;if(end<start){res.writeHead(416,base);return res.end();}res.writeHead(206,{...base,'Content-Range':`bytes ${start}-${end}/${st.size}`,'Content-Length':end-start+1});}else res.writeHead(200,{...base,'Content-Length':st.size});createReadStream(p,{start,end}).pipe(res);}
const save=async(p,name,obj)=>{const tmp=path.join(p,name+'.tmp');await fs.writeFile(tmp,JSON.stringify(obj,null,2));await fs.rename(tmp,path.join(p,name));};
const cleanPath=s=>String(s||'').trim().replace(/^"|"$/g,'');
const server=http.createServer(async(req,res)=>{try{const privateHost=remote&&req.headers.host===remote;if(!privateHost&&req.headers.host!==`127.0.0.1:${port}`){return send(res,403,{error:'Local host only'});}const u=new URL(req.url,origin);const p=u.pathname;if(req.method==='GET'&&['/','/app.js','/style.css'].includes(p)){return await file(res,req,path.join(publicDir,p==='/'?'index.html':p.slice(1)),p==='/'?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');}
if(p.startsWith('/media/')){if(req.method!=='GET'||u.searchParams.get('t')!==token||!job?.result||p!==`/media/${job.id}.mp4`)return send(res,403,{error:'Not authorized'});return await file(res,req,job.result.output,'video/mp4');}
if(req.headers['x-renew-token']!==token||req.headers.origin&&req.headers.origin!==(privateHost?"https://"+remote:origin))return send(res,403,{error:'Invalid local session'});
if(p==='/api/live'&&req.method==='GET')return send(res,200,{note,busy,plan:plan?.id,job:job?.id,state:job?.state,progress:job?.progress});
if(p==='/api/note'&&req.method==='POST'){
 const data=await body(req);
 if(typeof data.text!=='string'||data.text.length>300)return send(res,400,{error:'Invalid note'});
 note=data.text;return send(res,200,{note});
}
if(p==='/api/import'&&req.method==='POST'){
  if(busy)return send(res,409,{error:'Đang bận'});
  const name=path.basename(u.searchParams.get('name')||'').replace(/[^\p{L}\p{N}._ -]/gu,'_');
  if(!/\.(mov|mp4|avi|webm|mkv|m4v|wav|aac|mp3|flac|m4a)$/i.test(name)||name.length>160)throw Error('Tên tệp hoặc định dạng không hỗ trợ');
  const size=Number(req.headers['content-length']);
  if(!Number.isSafeInteger(size)||size<=0||size>8*1024**3)throw Error('Chọn tệp tối đa 8 GiB hoặc dùng đường dẫn');
  const dir=path.join(root,'imports',randomUUID());
  await fs.mkdir(dir,{recursive:true});
  const target=path.join(dir,name);
  await pipeline(req,createWriteStream(target,{flags:'wx'}));
  return send(res,200,{file:target});
}
if(p==='/api/shot'&&req.method==='GET'){
  const active=plan;
  const s=active?.timeline.shots.find(x=>x.id===u.searchParams.get('id'));
  if(!s||active.id!==u.searchParams.get('plan'))return send(res,404,{error:'Cần tải lại timeline'});
  const thumb=u.searchParams.has('thumb');
  const dest=path.join(active.dir,s.id+(thumb?'.jpg':'.mp4'));
  if(!previews.has(dest)){
    const task=thumb?command(binaries().ffmpeg,['-v','error','-y','-protocol_whitelist','file,pipe','-ss',String((s.inSec+s.outSec)/2),'-i',s.source,'-frames:v','1','-vf','scale=144:88:force_original_aspect_ratio=decrease,pad=144:88:(ow-iw)/2:(oh-ih)/2',dest]):shotPreview(s,dest,active.timeline.width>active.timeline.height);
    previews.set(dest,task.catch(e=>{previews.delete(dest);throw e}));
  }
  await previews.get(dest);
  return await file(res,req,dest,thumb?'image/jpeg':'video/mp4');
}
if(p==='/api/status'&&req.method==='GET')return send(res,200,{capabilities:CAPABILITIES,root,id:plan?.id,plan:plan?.timeline||null,job});
if(p==='/api/check'&&req.method==='GET'){const b=binaries();const versions=await Promise.all([b.ffmpeg,b.ffprobe].map(x=>command(x,['-version']).then(y=>y.toString().split('\n')[0])));return send(res,200,{versions});}
if(p==='/api/plan'&&req.method==='POST'){if(busy)return send(res,409,{error:'Đang có tác vụ'});busy=true;try{const data=await body(req);const b=validateBrief(data.brief);const sources=await prepareSources(data.sources.map(x=>({...x,file:cleanPath(x.file)})));const music=await analyzeMusic(cleanPath(data.music));if(data.manualBeats?.trim()){const v=data.manualBeats.trim().split(/[\s,;]+/).map(Number);if(v.length<4||v.some((x,i)=>!Number.isFinite(x)||x<0||x>music.duration||i>0&&x<=v[i-1]))throw Error('Beat nhập tay phải tăng dần và nằm trong file nhạc.');music.beats=v;music.manual=true;}if(b.pcAI)await recognizePC(sources);else if(b.composition==='smart')await inspectClips(sources);const timeline=planTimeline(b,sources,music);timeline.sources=sources.map(({file,inSec,outSec})=>({file,inSec,outSec}));const id=randomUUID(),dir=path.join(root,id);await fs.mkdir(dir);await save(dir,'timeline.json',timeline);previews.clear();plan={id,dir,timeline};job=null;return send(res,200,{id,timeline});}finally{busy=false;}}
if(p==='/api/render'&&req.method==='POST'){if(busy||!plan)return send(res,409,{error:'Chưa có plan hoặc đang có tác vụ'});const {preview,approved,gpu,id:requested}=await body(req);if(requested!==plan.id||busy)return send(res,409,{error:'Timeline đã thay đổi hoặc đang bận'});if(!approved)return send(res,400,{error:'Duyệt plan trước khi render'});busy=true;const current=plan;controller=new AbortController();const id=randomUUID();job={id,state:'running',preview:!!preview,progress:{stage:'starting',done:0,total:current.timeline.shots.length}};const dir=path.join(current.dir,id);send(res,202,job);try{if(gpu){try{await testGPU()}catch{throw Error('AMD AMF không khả dụng. Bỏ chọn GPU và thử lại bằng CPU.')}}const result=await renderTimeline(current.timeline,dir,{gpu:!!gpu,preview:!!preview,signal:controller.signal,onProgress:progress=>{job.progress=progress;}});job={...job,state:'completed',result,media:`/media/${id}.mp4?t=${token}`};await save(current.dir,'last-job.json',{...job,media:undefined});}catch(e){job={...job,state:controller.signal.aborted?'cancelled':'failed',error:e.message};await save(current.dir,'last-job.json',job).catch(()=>{});}finally{busy=false;controller=null;}return;}
if(p==='/api/cancel'&&req.method==='POST'){const data=await body(req);if(!controller||data.id!==job?.id)return send(res,409,{error:'Job changed'});controller.abort();return send(res,200,{requested:!!controller});}
return send(res,404,{error:'Not found'});}catch(e){if(!res.headersSent)send(res,400,{error:e.message});else res.destroy();}});
server.on('error',e=>{console.error(e.message);process.exitCode=1;});server.listen(port,'127.0.0.1',()=>{if(remote)console.log('Private laptop link: https://'+remote+'/#'+token);const url=`${origin}/#${token}`;console.log('Bin Studio Renew Dev:',url,'\nData:',root);if(!process.env.RENEW_NO_BROWSER){const cmd=process.platform==='win32'?'rundll32':process.platform==='darwin'?'open':'xdg-open';const args=process.platform==='win32'?['url.dll,FileProtocolHandler',url]:[url];const p=spawn(cmd,args,{windowsHide:true,detached:true,stdio:'ignore'});p.on('error',()=>{});p.unref();}});process.on('SIGINT',()=>{controller?.abort();server.close(()=>process.exit(0));});
