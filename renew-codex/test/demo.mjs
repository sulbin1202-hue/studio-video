import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {command,binaries,analyzeMusic,prepareSources,planTimeline,renderTimeline} from '../src/engine.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'renew-demo-'));const {ffmpeg}=binaries();
const run=async(a)=>command(ffmpeg,['-v','error','-y','-threads','2',...a]);
// Synthetic clips, deliberately mix orientations; not a product-quality demo.
const sources=[];for(let i=0;i<4;i++){const file=path.join(dir,`source-${i}.mp4`);await run(['-f','lavfi','-i',`testsrc2=size=${i%2?'360x640':'640x360'}:rate=30:duration=8`,'-vf',`hue=h=${i*45}`,'-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',file]);sources.push({file,approved:true});}
const audio=path.join(dir,'beats.wav');await run(['-f','lavfi','-i',"aevalsrc=0.65*sin(2*PI*90*t)*exp(-mod(t\\,0.5)*38):s=16000:d=16",audio]);
const m=await analyzeMusic(audio);console.log('BEATS',m.bpm,m.confidence,m.beats.slice(0,10));const media=await prepareSources(sources);const tl=planTimeline({min:10,max:14,target:12,aspect:'16:9',composition:'split',approvedSources:true,musicRights:true},media,m);console.log('PLAN',tl.frames,tl.shots.map(s=>({frames:s.frames,ramp:s.ramp,punch:s.punch,tr:s.transitionIn,composition:s.composition})));await fs.writeFile(path.join(dir,'timeline.json'),JSON.stringify(tl,null,2));const result=await renderTimeline(tl,path.join(dir,'render'),{preview:process.argv.includes('--preview'),onProgress:p=>console.log(p.stage,p.done,p.total)});console.log(JSON.stringify(result,null,2));if(process.env.RENEW_DEMO_OUT){await fs.copyFile(result.output,process.env.RENEW_DEMO_OUT);await fs.copyFile(path.join(dir,'render','qa.json'),process.env.RENEW_DEMO_OUT+'.qa.json');}console.log('Demo dir',dir);
