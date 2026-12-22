import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {detectBeats,planTimeline,validateTimeline,validateBrief,renderTimeline,prepareSources,analyzeMusic,command,binaries} from '../src/engine.mjs';
const brief={min:60,max:120,target:90,aspect:'16:9',composition:'split',approvedSources:true,musicRights:true};
const music={beats:Array.from({length:241},(_,i)=>i*.5),duration:120,confidence:1,bpm:120,file:'music.wav',sha:'music'};
const media=Array.from({length:19},(_,i)=>({file:`source-${i}.mp4`,sha:`sha${i}`,inSec:0,outSec:7,width:i%2?1080:1920,height:i%2?1920:1080}));
test('90s music-first timeline, 16:9 FHD, no speech, actual overlaps and unique source ranges',()=>{const t=planTimeline(brief,media,music);assert.equal(t.frames,2700);assert.equal(t.width,1920);assert.equal(t.height,1080);assert(t.shots.some(s=>s.ramp>0));assert(t.shots.some(s=>s.transitionIn));assert(t.shots.some(s=>s.punch));assert(t.shots.some(s=>s.flash));assert(t.shots.some(s=>s.composition==='split'));for(const s of t.shots)assert(t.music.beats.some(b=>Math.abs(b-s.startFrame/30)<1/30));assert.equal(validateTimeline(t),true)});
test('21 seconds source cannot meet 60–120s brief',()=>assert.throws(()=>planTimeline(brief,media.slice(0,3),music),/Không đủ/));
test('unsupported AI, unapproved source, or unlicensed music cannot silently proceed',()=>{for(const b of [{requireAI:true},{approvedSources:false},{musicRights:false},{voice:true},{autoPublish:true}])assert.throws(()=>validateBrief({...brief,...b}));});
test('weak beat detection is rejected, no fake beat grid',()=>assert.throws(()=>planTimeline(brief,media,{...music,confidence:.1}),/tin cậy/));
test('silence has no beat confidence',()=>assert.equal(detectBeats(Buffer.alloc(16000*2*5)).confidence,0));
test('synthetic 120 BPM pulse timing',()=>{const sr=16000;const buf=Buffer.alloc(sr*2*12);for(let i=0;i<sr*12;i++){const t=i/sr;const x=.65*Math.sin(2*Math.PI*90*t)*Math.exp(-(t%.5)*38);buf.writeInt16LE(Math.round(x*32767),i*2);}const r=detectBeats(buf);assert(Math.abs(r.bpm-120)<2);assert(r.confidence>=.9);assert(r.beats.every(t=>Math.abs(t*2-Math.round(t*2))<.06));});
test('tampered overlap, frame count or reused source range is blocked',()=>{for(const mutate of [t=>t.frames--,t=>t.shots[1].startFrame++,t=>{t.shots[1].sha=t.shots[0].sha;t.shots[1].inSec=t.shots[0].inSec;t.shots[1].outSec=t.shots[0].outSec}]){const t=planTimeline(brief,media,music);mutate(t);assert.throws(()=>validateTimeline(t));}});
test('vertical export plan uses 1080x1920 and stays 90s',()=>{const t=planTimeline({...brief,aspect:'9:16'},media,music);assert.equal(t.width,1080);assert.equal(t.height,1920);assert.equal(t.frames,2700);});
test('real FFmpeg: mixed portrait/landscape, speed curves, flash, transition, preview and FHD frame counts', {timeout:180000},async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'renew-test-'));try{const {ffmpeg}=binaries(),f=async args=>command(ffmpeg,['-v','error','-y',...args]);const rows=[];for(let i=0;i<4;i++){const file=path.join(dir,`s${i}.mp4`);await f(['-f','lavfi','-i',`testsrc2=size=${i%2?'360x640':'640x360'}:rate=30:duration=8`,'-vf',`hue=h=${i*45}`,'-c:v','libx264','-preset','ultrafast','-threads','2',file]);rows.push({file,approved:true});}const track=path.join(dir,'track.wav');await f(['-f','lavfi','-i',"aevalsrc=0.65*sin(2*PI*90*t)*exp(-mod(t\\,0.5)*38):s=16000:d=16",track]);const m=await analyzeMusic(track),sources=await prepareSources(rows);const tl=planTimeline({...brief,min:10,max:14,target:12},sources,m);const preview=await renderTimeline(tl,path.join(dir,'preview'),{preview:true});const final=await renderTimeline(tl,path.join(dir,'final'));assert.equal(preview.report.frames,360);assert.equal(final.report.frames,360);assert.equal(final.report.width,1920);assert.equal(final.report.height,1080);assert.equal(preview.report.width,960);assert.equal(preview.report.height,540);assert(Object.values(final.report.checks).every(Boolean));assert(Object.values(preview.report.checks).every(Boolean));await fs.appendFile(rows[0].file,'changed');await assert.rejects(()=>renderTimeline(tl,path.join(dir,'stale')),/thay đổi/);}finally{await fs.rm(dir,{recursive:true,force:true});}});
test('smart keeps opening and ending intact and reduces blur',()=>{
 const clips=media.map(m=>({...m,width:1080,height:1920}));
 const t=planTimeline({...brief,composition:'smart'},clips,music);
 assert.equal(t.frames,2700);
 assert.equal(t.shots[0].composition,'ambient');
 assert.equal(t.shots.at(-1).composition,'ambient');assert.ok(t.shots.filter(x=>x.composition==='ambient').length<t.shots.length/2);
 assert.ok(t.shots.some(s=>s.composition==='split'));
 for(const [i,s] of t.shots.entries()){
   if(s.composition==='ambient')assert.equal(s.punch,false);
   else assert.equal(s.composition,'split');
 }
});
test('Gaming PC vertical plan respects selected opening and rejects unrelated files',()=>{
 const clips=media.map(m=>({...m,width:1080,height:1920,ai:[{label:'PC RGB',margin:.05,hero:.01}]}));
 clips[0].inSec=2.5;
 clips[2].ai=[{margin:-.1,label:'Shop',hero:-.04}];
 const b={...brief,aspect:'9:16',composition:'smart',pcAI:true,pinFirst:true};
 const t=planTimeline(b,clips,music);
 assert.equal(t.shots[0].inSec,2.5);
 assert.equal(t.shots[0].source,clips[0].file);
 assert.ok(t.shots.every(x=>x.source!==clips[2].file&&x.composition==='fill'&&!x.flash));
 assert.throws(()=>planTimeline(b,[clips[2]],music));
});
