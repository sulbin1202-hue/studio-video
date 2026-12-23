import {identities} from './dependencies.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID as uid,createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const database=dir=>path.join(dir,'studio.sqlite');
export const roles=['Chiến lược','Footage','Biên kịch','Đạo diễn','Dựng phim','Âm thanh','Kiểm định','Xuất bản'];
const schema=`
CREATE TABLE head(owner TEXT PRIMARY KEY, rev TEXT NOT NULL);
CREATE TABLE revisions(seq INTEGER PRIMARY KEY, rev TEXT UNIQUE, parent TEXT, at INTEGER, kind TEXT, snapshot TEXT NOT NULL);
CREATE TABLE jobs(id TEXT PRIMARY KEY, role INTEGER, type TEXT, base TEXT, status TEXT, started INTEGER, updated INTEGER, result TEXT);
CREATE TABLE attempts(id TEXT PRIMARY KEY, job TEXT, started INTEGER, kind TEXT, estimate TEXT, status TEXT, usage TEXT);
CREATE TABLE events(seq INTEGER PRIMARY KEY, rev TEXT, job TEXT, role INTEGER, kind TEXT, at INTEGER);
CREATE TABLE notes(id TEXT PRIMARY KEY, rev TEXT, master TEXT, role INTEGER, decision TEXT, second REAL, text TEXT, at INTEGER);
CREATE TABLE artifacts(id TEXT PRIMARY KEY, rev TEXT, job TEXT, file TEXT, hash TEXT, bytes INTEGER, deps TEXT, created INTEGER);
CREATE TABLE exams(id TEXT PRIMARY KEY, week TEXT, role INTEGER, score INTEGER, at INTEGER);
CREATE TABLE tasks(id TEXT PRIMARY KEY, role INTEGER, text TEXT, status TEXT, rev TEXT, updated INTEGER);
PRAGMA user_version=1;`;
export function workspace(dir,fn,init=false){
 const file=database(dir);
 if(!init&&!fs.existsSync(file))throw Error('Cần tạo bản sao 2.0 trước.');
 if(init&&fs.existsSync(file))throw Error('Dự án đã tồn tại.');
 const db=new DatabaseSync(file);
 try{
 db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN IMMEDIATE');
 if(init)db.exec(schema);
 if(db.prepare('pragma user_version').get().user_version!==1)throw Error('Schema chưa tương thích.');
 const result=fn(db);
 db.exec('COMMIT');
 return result;
 }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
 finally{db.close()}
}
export function readHead(db){
 const row=db.prepare('SELECT snapshot FROM revisions JOIN head USING(rev)').get();
 return row?JSON.parse(row.snapshot):null;
}
export function event(db,rev,kind,job=null,role=null){
 db.prepare('INSERT INTO events(rev,job,role,kind,at) VALUES(?,?,?,?,?)').run(rev,job,role,kind,Date.now());
}
export function stamp(p){
 return digest([p.priority,p.script?.scenes,p.settings,p.tl,p.voice,p.nguon?.clips?.map(x=>[x.key,x.file,x.dur]),p.mix,...(p.sample?[p.sample.hash]:[])]);
}
export function writeHead(db,input,kind='edit'){
 const prev=readHead(db);
 if(prev&&(prev.id!==input.id||prev.channelId!==input.channelId||prev.ownerId!==input.ownerId||prev.rev!==input.rev))throw Error('STALE: dự án đã đổi, mở lại trước khi ghi.');
 const p={...identities(input,prev),version:2,ownerId:prev?.ownerId||uid(),rev:uid()};
 if(p.render&&p.render.basis!==stamp(p))p.render=null;
 if(prev&&p.publication?.decision==='approved'&&(!p.reviewAt||!p.approvedAt))p.publication=null;
 if(p.render?.artifactId!==prev?.render?.artifactId)p.publication=null;
 db.prepare('INSERT INTO revisions(rev,parent,at,kind,snapshot) VALUES(?,?,?,?,?)').run(p.rev,prev?.rev??null,Date.now(),kind,JSON.stringify(p));
 db.prepare('INSERT INTO head VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET rev=excluded.rev').run(p.ownerId,p.rev);
 event(db,p.rev,kind,p.activeJob?.id??null,p.activeJob?.role??null);
 return p;
}
export function record(dir,p,init=false){
 return workspace(dir,db=>{
   const prev=readHead(db);
   const job=p.activeJob||prev?.activeJob;
   if(!p.busy&&job) p={...p,activeJob:null};
   const next=writeHead(db,p,init?'create':p.busy?'begin':job?'finish':'edit');
   if(job&&p.busy&&!prev.activeJob){
     db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?,NULL)').run(job.id,job.role,job.type,prev.rev,'PENDING',Date.now(),Date.now());
     event(db,next.rev,'PENDING',job.id,job.role);
   }else if(job&&!p.busy){
     const unknown=db.prepare("SELECT id FROM attempts WHERE job=? AND status='UNKNOWN_OUTCOME'").get(job.id);
     const state=unknown?'UNKNOWN_OUTCOME':p.error?(/STALE/.test(p.error)?'STALE':'FAILED'):'COMMITTED';
     db.prepare('UPDATE jobs SET status=?,updated=?,result=? WHERE id=?').run(state,Date.now(),next.rev,job.id);
     event(db,next.rev,state,job.id,job.role);
     if(state==='COMMITTED'&&p.lastEmployee?.job===job.id)
       db.prepare("UPDATE tasks SET status='READY_FOR_REVIEW',updated=? WHERE id=?").run(Date.now(),p.lastEmployee.task);
     if(state==='COMMITTED'&&p.render?.artifactId&&p.render.artifactId!==prev.render?.artifactId){
       const a=p.render;
       db.prepare('INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?)').run(a.artifactId,next.rev,job.id,a.file,a.hash,fs.statSync(a.file).size,JSON.stringify({basis:a.basis,engine:'2.0.0',inputs:a.inputs}),Date.now());
     }
   }
   return next;
 },init);
}
export function phase(dir,p,status){
 if(!p.ownerId)return;
 workspace(dir,db=>{
   const current=readHead(db);
   if(current.rev!==p.rev||current.activeJob?.id!==p.activeJob.id)throw Error('STALE');
   db.prepare('UPDATE jobs SET status=?,updated=? WHERE id=?').run(status,Date.now(),p.activeJob.id);
   event(db,p.rev,status,p.activeJob.id,p.activeJob.role);
 });
}
export async function trackCall(dir,p,c,call){
 if(!p.ownerId)return call();
 const id=uid();
 workspace(dir,db=>{
   if(readHead(db).rev!==p.rev)throw Error('STALE');
   db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?,?,NULL)').run(id,p.activeJob.id,Date.now(),c.kind||'voice',JSON.stringify({model:c.model,chars:(c.text||c.prompt||'').length,...(c.skills?.length?{skills:c.skills}:{})}),'UNKNOWN_OUTCOME');
 });
 const r=await call();
 workspace(dir,db=>db.prepare('UPDATE attempts SET status=?,usage=? WHERE id=?').run(r?.ok?'RECEIVED':r?.status?'FAILED':'UNKNOWN_OUTCOME',JSON.stringify({status:r?.status,usage:r?.usage??null}),id));
 return r;
}
export function dashboard(db){
 const p=readHead(db);
 return {rev:p.rev,owner:p.ownerId,now:Date.now(),jobs:db.prepare('SELECT * FROM jobs ORDER BY started DESC LIMIT 50').all(),
 history:db.prepare('SELECT seq,rev,at,kind FROM revisions WHERE kind!=? ORDER BY seq DESC LIMIT 60').all('begin'),
 events:db.prepare('SELECT * FROM events ORDER BY seq DESC LIMIT 40').all(),
 notes:db.prepare('SELECT * FROM notes ORDER BY at DESC LIMIT 80').all(),
 tasks:db.prepare('SELECT * FROM tasks ORDER BY updated DESC LIMIT 80').all(),
 ledger:db.prepare('SELECT * FROM attempts ORDER BY started DESC LIMIT 60').all(),
 masters:db.prepare('SELECT * FROM artifacts ORDER BY created DESC LIMIT 30').all(),roles};
}
export function backupProject(dir){
 const file=path.join(dir,'snapshots',uid()+'.sqlite');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const db=new DatabaseSync(database(dir),{readOnly:true});
 try{db.prepare('VACUUM INTO ?').run(file)}finally{db.close()}
 const check=new DatabaseSync(file,{readOnly:true});
 try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Snapshot lỗi');return path.basename(file)}finally{check.close()}
}
