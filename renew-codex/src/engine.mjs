import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
export const FPS=30;
export const CAPABILITIES=Object.freeze({musicDriven:true,beatDetection:'onset + periodicity; confidence gated',speedRamp:true,punchZoom:true,flash:true,transitions:['fade','slideleft','slideright','zoomin'],composition:['fill','split','ambient'],preview:'real render',aiFootageRecognition:'local CLIP · Gaming PC',aiPlanning:false,voice:false,publishing:false,smartSubjectTracking:false});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const round=(x,n=3)=>Number(x.toFixed(n));
const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[Math.floor(b.length/2)]:0};
const sec=f=>round(f/FPS,6);
export function command(bin,args,{signal,input,maxBytes=32*1024*1024}={}){return new Promise((resolve,reject)=>{const p=spawn(bin,args,{windowsHide:true,signal,stdio:[input?'pipe':'ignore','pipe','pipe']});if(input){p.stdin.on('error',reject);p.stdin.end(input)}let chunks=[],n=0,err='';p.stdout.on('data',b=>{n+=b.length;if(n>maxBytes){p.kill();reject(Error('Tool output exceeded limit'));}else chunks.push(b)});p.stderr.on('data',b=>err=(err+b.toString()).slice(-10000));p.on('error',reject);p.on('close',(code)=>code===0?resolve(Buffer.concat(chunks)):reject(Error(`${path.basename(bin)} exit ${code}: ${err.slice(-2000)}`)));});}
const local = await fs.readFile(new URL('../tools.local.json',import.meta.url),'utf8')
  .then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {}});
export const binaries=()=>({ffmpeg:process.env.RENEW_FFMPEG||local.ffmpeg||'ffmpeg',ffprobe:process.env.RENEW_FFPROBE||local.ffprobe||'ffprobe'});
export async function probe(file,{signal}={}){const real=await fs.realpath(file),st=await fs.stat(real);if(!st.isFile())throw Error('Không phải file: '+file);if(!/\.(mp4|mov|mkv|webm|avi|m4v|mts|m2ts|mp3|wav|m4a|aac|flac|ogg|opus|aif|aiff)$/i.test(real))throw Error('Định dạng file chưa hỗ trợ: '+path.basename(real));const j=JSON.parse(await command(binaries().ffprobe,['-v','error','-protocol_whitelist','file,pipe','-show_format','-show_streams','-of','json',real],{signal}));const v=j.streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic),a=j.streams.find(s=>s.codec_type==='audio');const duration=Number(j.format.duration),videoDuration=Number(v?.duration);if(!Number.isFinite(duration)||duration<=0)throw Error('Không đọc được thời lượng: '+path.basename(real));const rotation=Number(v?.side_data_list?.find(x=>x.rotation!==undefined)?.rotation||v?.tags?.rotate||0);let width=v?.width||0,height=v?.height||0;const sar=String(v?.sample_aspect_ratio||'1:1').split(':').map(Number);if(sar[0]>0&&sar[1]>0)width=Math.round(width*sar[0]/sar[1]);if(Math.abs(rotation)%180===90)[width,height]=[height,width];return{file:real,duration,videoDuration:Number.isFinite(videoDuration)&&videoDuration>0?Math.min(duration,videoDuration):duration,width,height,rotation,audio:!!a,video:!!v,mtime:st.mtimeMs,size:st.size};}
export async function fingerprint(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex')}
// Detect low-frequency onsets, then measure the periodicity of the actual onset intervals.
// No invented grid: weak detection is rejected and the operator can supply verified timestamps.
export function detectBeats(pcm,sr=16000){const hop=Math.round(sr*.01),energy=[];for(let i=0;i+hop*2<=pcm.length;i+=hop*2){let sum=0;for(let j=i;j<i+hop*2;j+=2){const x=pcm.readInt16LE(j)/32768;sum+=x*x;}energy.push(Math.sqrt(sum/hop));}const flux=energy.map((e,i)=>Math.max(0,e-(energy[Math.max(0,i-3)]||0)));const candidates=[];for(let i=3;i<flux.length-3;i++){const local=flux.slice(Math.max(0,i-50),Math.min(flux.length,i+51));const floor=median(local);const peak=Math.max(...flux.slice(i-2,i+3));if(flux[i]===peak&&flux[i]>Math.max(.008,floor*3.5)&&energy[i]>.012){const t=i*.01;if(candidates.length&&t-candidates.at(-1).time<.24){if(flux[i]>candidates.at(-1).strength)candidates[candidates.length-1]={time:t,strength:flux[i]};}else candidates.push({time:t,strength:flux[i]});}}const diffs=candidates.slice(1).map((b,i)=>b.time-candidates[i].time).filter(d=>d>=.24&&d<=1.5);let best={period:0,confidence:0};for(let p=.30;p<=1.05;p+=.005){let hits=0;for(const d of diffs){const n=Math.max(1,Math.round(d/p));if(Math.abs(d-n*p)<=.045&&n<=3)hits++;}const score=(hits/Math.max(1,diffs.length))*(1-.08*Math.min(1,Math.abs(p-median(diffs))/.12));if(score>best.confidence)best={period:p,confidence:score};}return{beats:candidates.map(b=>round(b.time)),bpm:best.period?round(60/best.period,1):null,confidence:round(candidates.length>=8?best.confidence:0),method:'measured bass onsets; not a downbeat classifier'};}
export async function analyzeMusic(file,{signal}={}){const m=await probe(file,{signal});if(!m.audio)throw Error('Nhạc không có audio');const pcm=await command(binaries().ffmpeg,['-v','error','-protocol_whitelist','file,pipe','-i',m.file,'-t',String(Math.min(m.duration,180)),'-vn','-af','lowpass=f=180','-ac','1','-ar','16000','-f','s16le','pipe:1'],{signal});return{...detectBeats(pcm),duration:m.duration,file:m.file,sha:await fingerprint(m.file)};}
export function validateBrief(b){const min=Number(b.min),max=Number(b.max),target=Number(b.target);if(![min,max,target].every(Number.isFinite)||min<5||max>120||min>target||target>max)throw Error('Thời lượng cần nằm trong 5–120 giây, min ≤ target ≤ max.');if(!['16:9','9:16'].includes(b.aspect))throw Error('Chỉ hỗ trợ 16:9 và 9:16.');if(!['smart','split','fill','ambient'].includes(b.composition))throw Error('Chọn bố cục trước.');if(!b.approvedSources||!b.musicRights)throw Error('Xác nhận footage đúng brief và quyền dùng nhạc trước.');if(b.requireAI||b.voice||b.autoPublish)throw Error('R1 chưa có AI planner, giọng đọc hoặc publishing.');return{min,max,target,aspect:b.aspect,composition:b.composition,slow:b.slow===true,pinFirst:b.pinFirst===true,pcAI:b.pcAI===true,approvedSources:true,musicRights:true,idea:String(b.idea||'').slice(0,1500),motion:b.motion!==false};}
// Build a frame-based timeline. Transitions start on measured beats. The previous shot
// extends into the overlap; no duration loss is hidden by padding or repeated ranges.
export function planTimeline(brief,media,music){const b=validateBrief(brief);if(music.confidence<.55&&!music.manual)throw Error('Không đủ tin cậy để tự khớp nhịp. Chọn nhạc có nhịp rõ hoặc cung cấp mốc beat đã kiểm chứng.');const beats=[...new Set(music.beats.filter(x=>Number.isFinite(x)&&x>=0&&x<=music.duration).map(x=>Math.round(x*FPS)))].sort((a,b)=>a-b);const end=beats.filter(x=>x>=Math.ceil(b.min*FPS)&&x<=Math.floor(b.max*FPS)&&x<=Math.floor(music.duration*FPS)).sort((a,c)=>Math.abs(a-b.target*FPS)-Math.abs(c-b.target*FPS))[0];if(!end)throw Error('Không có beat kết thúc trong khoảng thời lượng yêu cầu.');const bounds=[0];let at=0,i=0;while(end-at>FPS*2.7){const desired=at+Math.round(FPS*[1.65,2.15,1.2,2.45,1.4][i++%5]);const choices=beats.filter(x=>x>=at+FPS*.65&&x<=at+FPS*3&&end-x>=FPS*.65);const next=choices.sort((a,c)=>Math.abs(a-desired)-Math.abs(c-desired))[0];if(!next)throw Error('Khoảng nhạc không có đủ mốc beat tin cậy.');bounds.push(next);at=next;}bounds.push(end);if(b.pinFirst&&b.pcAI&&!(media[0]?.ai?.filter(p=>p.margin>0).length>=media[0]?.ai?.length/2))throw Error('CLIP chưa xác nhận được nguồn mở đầu');
if(b.pcAI)media=media.filter(m=>m.ai?.length&&m.ai.filter(p=>p.margin>0).length>=m.ai.length/2);
if(!media.length)throw Error('Không có đủ khung hình Gaming PC phù hợp.');
const pool=media.map(m=>({...m,cursor:Math.ceil(m.inSec*FPS)/FPS}));const shots=[];let last=-1;for(let k=0;k<bounds.length-1;k++){const slot=bounds[k+1]-bounds[k];const nextSlot=bounds[k+2]===undefined?0:bounds[k+2]-bounds[k+1];const overlap=nextSlot&&k%5===2&&b.motion?Math.min(8,Math.floor(slot/3),Math.floor(nextSlot/3)):0;const frames=slot+overlap;const outSec=frames/FPS;const speed=b.motion?[1,.9,1.15,1,1.05][k%5]:1;const needed=outSec*speed*(b.slow ? 0.72 : 1);const available=pool.map((m,j)=>({m,j})).filter(({m})=>m.outSec-m.cursor>=needed+.04);if(!available.length)throw Error(`Không đủ đoạn hình đã xác nhận cho shot ${k+1}/${bounds.length-1}. Không tự lặp hoặc đóng băng hình. Hãy bổ sung source/đổi brief.`);if(b.pcAI&&!media.every(m=>m.ai?.length))throw Error('Chưa nhận diện đủ nguồn bằng CLIP');if(b.composition==='smart'||b.pcAI) rankCandidates(available,shots,k,needed,bounds.length-2,pool);
if(k===0&&b.pinFirst){
 const first=available.find(item=>item.m.sha===pool[0]?.sha&&item.j===0);
 if(!first)throw Error('Đoạn mở đầu quá ngắn');
 available.splice(0,available.length,{...first,offset:0});
}
const {m,j,offset=0}=(b.composition==='smart'||b.pcAI)?available[0]:available.sort((x,y)=>(x.j===last)-(y.j===last)||((x.j-last+pool.length)%pool.length)-((y.j-last+pool.length)%pool.length))[0];const start=round(m.cursor+offset,6),finish=round(start+needed,6);m.cursor=finish+.05;last=j;const portrait=m.width<m.height;const cross=b.aspect==='16:9'?portrait:m.width>m.height;const sample=sampleAt(m,start+needed/2);
const smart=b.composition==='smart';
const composition=!cross?'fill':!smart?b.composition:
  k===0||k===bounds.length-2||k%4===0?'ambient':'split';shots.push({id:`S${String(k+1).padStart(3,'0')}`,source:m.file,product:aiAt(m,start+needed/2)?.label,sha:m.sha,inSec:start,outSec:finish,startFrame:bounds[k],frames,transitionIn:k&&shots[k-1].overlapOut?{type:k%2?'fade':'slideleft',frames:shots[k-1].overlapOut}:null,overlapOut:overlap,composition,ramp:b.motion&&k%3===1?.24:0,punch:!(b.pcAI&&k===0)&&!(smart&&composition==='ambient')&&b.motion&&k%3===0,flash:b.motion&&!b.pcAI&&k%5===3,purpose:k===0?'Hook':k===bounds.length-2?'Hero ending':'Rhythm / detail'});}const tl={version:1,brief:b,fps:FPS,width:b.aspect==='16:9'?1920:1080,height:b.aspect==='16:9'?1080:1920,frames:end,music:{file:music.file,sha:music.sha,confidence:music.confidence,bpm:music.bpm,manual:!!music.manual,beats:beats.map(sec)},shots};validateTimeline(tl);return tl;}
export function validateTimeline(t){if(t.version!==1||t.fps!==FPS||!Number.isInteger(t.frames)||!t.shots?.length||![[1920,1080],[1080,1920]].some(([w,h])=>t.width===w&&t.height===h))throw Error('Timeline không hợp lệ');let end=0;const used=new Map();for(const [i,s] of t.shots.entries()){const overlap=s.transitionIn?.frames||0;if(!Number.isInteger(s.frames)||s.frames<=0||!Number.isInteger(s.startFrame)||!Number.isInteger(overlap)||overlap<0||s.startFrame!==end-overlap||!(s.outSec>s.inSec)||s.inSec<0||!['fill','split','ambient'].includes(s.composition)||s.ramp<0||s.ramp>.4||s.transitionIn&&!CAPABILITIES.transitions.includes(s.transitionIn.type)||overlap>=s.frames||overlap!==(i?t.shots[i-1].overlapOut:0))throw Error('Shot/transition không hợp lệ: '+s.id);const prev=used.get(s.sha)||[];if(prev.some(r=>s.inSec<r[1]-1e-5&&s.outSec>r[0]+1e-5))throw Error('Source range bị lặp: '+s.id);prev.push([s.inSec,s.outSec]);used.set(s.sha,prev);end=s.startFrame+s.frames;}if(end!==t.frames||t.frames/FPS<t.brief.min||t.frames/FPS>t.brief.max)throw Error('Thời lượng timeline không khớp brief');return true;}
export async function prepareSources(rows,{signal}={}){if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('Chọn 1–100 đoạn nguồn.');const media=[];for(const r of rows){if(!r.approved)throw Error('Có source chưa xác nhận đúng nội dung.');const m=await probe(r.file,{signal});if(!m.video)throw Error('Source không có video: '+r.file);const inSec=Number(r.inSec||0),outSec=r.outSec===''||r.outSec==null?m.videoDuration:Number(r.outSec);if(!Number.isFinite(inSec)||!Number.isFinite(outSec)||inSec<0||outSec>m.videoDuration+.001||outSec-inSec<.7)throw Error('Điểm cắt source không hợp lệ: '+path.basename(m.file));const sha=await fingerprint(m.file);if(media.some(x=>x.sha===sha&&inSec<x.outSec&&outSec>x.inSec))throw Error('Đoạn nguồn trùng nội dung / overlap.');media.push({...m,inSec,outSec,sha});}return media;}
// Explicitly composed canvas. "split" shows complete portrait on one side and a detail crop
// on the other. "ambient" is opt-in, never falsely called subject-aware reframing.
function compositionFilter(mode,w,h){if(mode==='fill')return `[v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1[comp]`;if(mode==='ambient')return `[v]split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},scale=trunc(iw/8)*2:trunc(ih/8)*2,boxblur=6:2,scale=${w}:${h},eq=brightness=-0.12[bg];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[comp]`;const horizontal=w>h;const panel=horizontal?Math.round(w*.36/2)*2:Math.round(h*.38/2)*2;const aw=horizontal?panel:w,ah=horizontal?h:panel,bw=horizontal?w-panel:w,bh=horizontal?h:h-panel;return `[v]split[a][b];[a]scale=${aw}:${ah}:force_original_aspect_ratio=decrease,pad=${aw}:${ah}:(ow-iw)/2:(oh-ih)/2:color=0x141c24,setsar=1[left];[b]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},setsar=1[right];[left][right]${horizontal?'hstack':'vstack'},setsar=1[comp]`;}
function shotFilter(s,w,h){const d=s.frames/FPS,source=s.outSec-s.inSec;const u=`(PTS-STARTPTS)*TB/${source}`;const ramp=`(${u}+${s.ramp}*sin(2*PI*${u})/(2*PI))`;const timing=`setpts='${d}*${ramp}/TB'`;let f=`[0:v]trim=duration=${source},${timing},fps=${FPS},setsar=1[v];${compositionFilter(s.composition,w,h)};[comp]eq=contrast=1.045:saturation=1.055`;if(s.punch)f+=`,zoompan=z='1+0.065*exp(-on/5)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${w}x${h}:fps=${FPS}`;if(s.flash)f+=`,eq=brightness='0.22*exp(-t*30)':eval=frame`;return f+`,trim=end_frame=${s.frames},setpts=PTS-STARTPTS,format=yuv420p[out]`;}
const cpuEnc=['-c:v','libx264','-preset','veryfast','-crf','19','-threads','2','-pix_fmt','yuv420p'];
async function ff(args,signal){return command(binaries().ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y','-filter_threads','1','-filter_complex_threads','1','-protocol_whitelist','file,pipe',...args],{signal});}
async function countFrames(file,signal){const x=await command(binaries().ffprobe,['-v','error','-select_streams','v:0','-count_packets','-show_entries','stream=nb_read_packets','-of','default=nw=1:nk=1',file],{signal});return Number(x.toString().trim());}
export async function renderTimeline(t,dir,{preview=false,gpu=false,signal,onProgress=()=>{}}={}){validateTimeline(t);await fs.mkdir(dir,{recursive:true});const w=preview?t.width/2:t.width,h=preview?t.height/2:t.height;const files=new Map();for(const s of t.shots){if(!files.has(s.source)){const m=await probe(s.source,{signal});if(await fingerprint(m.file)!==s.sha)throw Error('Source đã thay đổi, cần lập plan lại.');files.set(s.source,m);}if(s.outSec>files.get(s.source).videoDuration+.001)throw Error('Shot vượt biên nguồn.');}if(await fingerprint(t.music.file)!==t.music.sha)throw Error('Nhạc đã thay đổi, cần lập plan lại.');const enc=gpu?gpuEnc:cpuEnc;
const parts=[];let index=0,done=0,failure;
async function worker(){
while(index<t.shots.length&&!failure){
const i=index++,s=t.shots[i];
try{signal?.throwIfAborted();onProgress({stage:'shots',done,total:t.shots.length});const file=path.join(dir,`shot-${i}.mp4`);await ff(['-ss',String(s.inSec),'-t',String(s.outSec-s.inSec),'-i',s.source,'-filter_complex',shotFilter(s,w,h),'-map','[out]','-an','-frames:v',String(s.frames),...enc,file],signal);const n=await countFrames(file,signal);if(n!==s.frames)throw Error(`Shot ${s.id}: nguồn chỉ render được ${n}/${s.frames} frame; không padding giả.`);parts[i]=file;done++}catch(e){failure??=e}}}
await Promise.all([worker(),worker()]);if(failure)throw failure;
onProgress({stage:'transitions',done,total:done});const groups=[];let a=0;while(a<parts.length){let b=a+1;while(b<parts.length&&t.shots[b].transitionIn)b++;const dst=path.join(dir,`group-${groups.length}.mp4`);if(b===a+1)groups.push(parts[a]);else{const f=[];for(let j=a;j<b;j++)f.push(`[${j-a}:v]setpts=PTS-STARTPTS,fps=${FPS}[v${j-a}]`);let len=t.shots[a].frames,prev='v0';for(let j=a+1;j<b;j++){const ov=t.shots[j].transitionIn.frames,next=`x${j-a}`;f.push(`[${prev}][v${j-a}]xfade=transition=${t.shots[j].transitionIn.type}:duration=${sec(ov)}:offset=${sec(len-ov)}[${next}]`);prev=next;len+=t.shots[j].frames-ov;}await ff([...parts.slice(a,b).flatMap(p=>['-i',p]),'-filter_complex',f.join(';'),'-map',`[${prev}]`,'-an','-frames:v',String(len),...enc,dst],signal);if(await countFrames(dst,signal)!==len)throw Error('Transition frame count mismatch');groups.push(dst);}a=b;}onProgress({stage:'mux',done:parts.length,total:parts.length});const list=path.join(dir,'concat.txt');await fs.writeFile(list,groups.map(p=>`file '${path.basename(p)}'`).join('\n'));const tmp=path.join(dir,'pending.mp4'),output=path.join(dir,preview?'preview.mp4':'final.mp4');await ff(['-f','concat','-safe','1','-i',list,'-i',t.music.file,'-map','0:v:0','-map','1:a:0','-map_metadata','-1','-map_chapters','-1','-write_tmcd','0','-c:v','copy','-af',`atrim=duration=${sec(t.frames)},afade=t=out:st=${Math.max(0,sec(t.frames)-.35)}:d=0.35`,'-c:a','aac','-b:a','192k','-t',String(sec(t.frames)),'-movflags','+faststart',tmp],signal);onProgress({stage:'QA',done,total:done});const m=await probe(tmp,{signal}),frames=await countFrames(tmp,signal);const checks={frameCount:frames===t.frames,resolution:m.width===w&&m.height===h,duration:Math.abs(m.duration-t.frames/FPS)<=.15,audio:m.audio};if(Object.values(checks).some(v=>!v))throw Error('QA failed: '+JSON.stringify({checks,frames,m}));const decoded=await command(binaries().ffmpeg,['-v','error','-xerror','-progress','pipe:1','-i',tmp,'-fps_mode','passthrough','-f','null','-'],{signal});
const decodedFrames=Number([...decoded.toString().matchAll(/^frame=(\d+)/gm)].at(-1)?.[1]);
if(decodedFrames!==t.frames)throw Error('QA: decoded frame mismatch '+decodedFrames+'/'+t.frames);for(const [source] of files){if(await fingerprint(source)!==t.shots.find(s=>s.source===source).sha)throw Error('Source thay đổi trong lúc render; không commit file.');}if(await fingerprint(t.music.file)!==t.music.sha)throw Error('Nhạc thay đổi trong lúc render; không commit file.');signal?.throwIfAborted();await fs.rename(tmp,output);const report={encoder:enc[1],checks:{...checks,decodes:true},frames,duration:m.duration,width:w,height:h,sha:await fingerprint(output),creativeAcceptance:'PENDING_OWNER',limitations:[...(t.brief.pcAI?['CLIP estimates PC categories, not SKU verification']:['No semantic source verification']),'No automatic AI editorial planning','Beat confidence does not certify musical accents','No motion blur or subject tracking']};await fs.writeFile(path.join(dir,'qa.json'),JSON.stringify(report,null,2));onProgress({stage:'done',done:parts.length,total:parts.length});return{output,report};}
const gpuEnc=['-c:v','h264_amf','-quality','speed','-rc','cqp','-qp_i','19','-qp_p','21','-pix_fmt','yuv420p'];
export async function testGPU(){
  await ff(['-f','lavfi','-i','testsrc2=s=1920x1080:r=30','-frames:v','15',...gpuEnc,'-f','null','-']);
}
export async function inspectClips(media){
  for(const m of media){
    const raw=await command(binaries().ffmpeg,['-v','error','-protocol_whitelist','file,pipe','-ss',String(m.inSec),'-t',String(Math.min(125,m.outSec-m.inSec)),'-i',m.file,'-an','-vf','fps=1,scale=16:16,format=gray','-f','rawvideo','pipe:1']);
    m.samples=[];
    for(let i=0;i+256<=raw.length;i+=256){
      const pixels=raw.subarray(i,i+256);
      let edge=0,detail=0;
      for(let j=16;j<256;j++){
        const v=Math.abs(pixels[j]-pixels[j-16]);
        detail+=v;if(j<64||j>=208)edge+=v;
      }
      m.samples.push({pixels,detail:detail/240,edge:edge/96});
    }
  }
}
function sampleAt(m,time){
  return m.samples?.[Math.min(m.samples.length-1,Math.floor(time-m.inSec))];
}
function rankCandidates(items,shots,k,needed,last,pool){
  const prev=shots.at(-1);
  const recent=shots.slice(-4);
  for(const item of items){
    const m=item.m,p=sampleAt(m,m.cursor+needed/2);
    const before=pool.find(x=>x.file===prev?.source);
    const q=before&&sampleAt(before,(prev.inSec+prev.outSec)/2);
    const delta=p&&q?p.pixels.reduce((sum,v,i)=>sum+Math.abs(v-q.pixels[i]),0)/256:0;
    item.score=(prev?.source===m.file?-500:0)-(recent.some(s=>s.source===m.file)?100:0)
      +Math.min(50,delta)+(p?Math.min(26,p.detail)-Math.max(0,p.edge-24)*(k===0||k===last?2:0.5):0)
      +Math.min(12,m.outSec-m.cursor);
    if(m.ai?.length){
      let best=-Infinity;
      const maxOffset=k===0?Math.min(4,m.outSec-m.cursor-needed-.04):0;
      for(let off=0;off<=maxOffset;off+=.5){
        const segment=[0,.33,.67,.98].map(x=>aiAt(m,m.cursor+off+needed*x));
        const score=(k===0&&segment.every(x=>x.label==='PC RGB')?150:0)+Math.min(...segment.map(x=>x.margin))*500
          +segment.reduce((sum,x)=>sum+x.hero,0)*(k===0?500:k===last?250:0)
          -(segment.some(x=>x.margin<0)?120:0)-off*2
          +segment.reduce((sum,x)=>sum+Math.min(.16,x.rgb||0)*130-(x.glare||0)*45,0)*(k===0?1:.08);
        if(score>best){best=score;item.offset=off}
      }
      if(k===0)item.score=best;else item.score+=best-10*recent.filter(s=>s.product===aiAt(m,m.cursor+needed/2)?.label).length-18*shots.filter(s=>s.source===m.file).length;
    }
  }
  items.sort((a,b)=>b.score-a.score);
}
export async function shotPreview(s,file,wide){
  await ff(['-ss',String(s.inSec),'-t',String(s.outSec-s.inSec),'-i',s.source,'-filter_complex',shotFilter(s,wide?480:270,wide?270:480),'-map','[out]','-an','-frames:v',String(s.frames),...cpuEnc,'-movflags','+faststart',file]);
}
function aiAt(m,t){
  return m.ai?.[Math.min(m.ai.length-1,Math.max(0,Math.floor((t-m.inSec)*2)))];
}
export async function recognizePC(media){
  const scan=fileURLToPath(new URL('../local-clip/scan.py',import.meta.url));
  const input=JSON.stringify(media.map(({file,inSec,outSec})=>({file,inSec,outSec})));
  const result=JSON.parse(await command(local.python||'python',['-I','-B',scan,binaries().ffmpeg],{input}));
  if(result.length!==media.length||result.some(rows=>!rows.length))throw Error('CLIP không đọc được khung hình');
  media.forEach((m,i)=>m.ai=result[i]);
}
