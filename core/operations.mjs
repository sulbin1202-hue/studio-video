import {filmOp,filmView} from './animation/film.mjs';
import {impact} from './dependencies.mjs';
import {addFiles} from './nguon.mjs';
import {training,weekly} from './academy.mjs';
import {wantsSilent} from './yeu-cau.mjs';
import {productionOf} from './production.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID as uid} from 'node:crypto';
import {workspace,readHead,writeHead,dashboard,backupProject,event,record,digest,roles} from './workspace.mjs';
import {getProject,projectPath} from './projects.mjs';
import {inspectMaster,packagePrivate} from './delivery.mjs';
import {DatabaseSync} from 'node:sqlite';
const requireValue=(ok,msg)=>{if(!ok)throw Error(msg)};
const text=(v,max=500)=>String(v??'').trim().slice(0,max);
const roleOf=n=>{requireValue(Number.isInteger(n)&&roles[n-1],'Sai vai');return n};
const visible=dir=>fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>/^[a-f0-9-]{36}\.sqlite$/.test(f)):[];
function migrate(p,dir,commit){
 const missing=(p.nguon?.clips||[]).filter(x=>x.kind==='file'&&!fs.existsSync(x.file||'')).map(x=>x.key);
 const report={sources:p.nguon?.clips?.length||0,missing,heads:p.script?.scenes?.length||0};
 if(!commit||missing.length)return report;
 requireValue(!p.busy,'Cần dừng công việc trước khi sao chép.');
 const target=p.id.slice(0,37)+'-v2-'+uid().slice(0,10);
 const dest=path.join(path.dirname(dir),target),stage=dest+'.partial';
 fs.mkdirSync(stage);
 fs.copyFileSync(path.join(dir,'du-an.json'),path.join(stage,'legacy-backup.json'));
 const prior={...p,render:p.render||null};
 const proposal={...p,id:target,title:p.title+' · 2.0',busy:'',error:'',posted:{},spend:[],activeJob:null,
   legacy:{id:p.id,priorMaster:prior.render,previousSpend:p.spend,posted:p.posted},approval:{},approvedAt:0,reviewAt:0,render:null,publication:null,exceptions:[]};
 const copy=record(stage,proposal,true);
 requireValue(workspace(stage,db=>digest(readHead(db))===digest(copy)),'Sai dữ liệu bản sao');
 backupProject(stage);
 fs.renameSync(stage,dest);
 return {...report,target};
}
export async function operate({data,studio,open,bin,publish},a){
 requireValue([a.channelId,a.id].every(x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/.test(x)),'Mã dự án sai');
 const p=getProject(data,a.channelId,a.id);
 requireValue(p&&p.id===a.id&&p.channelId===a.channelId,'Sai dự án');
 const dir=projectPath(data,p);
 if(!p.ownerId){
  requireValue(a.op==='info'||a.op==='clone','Dự án cũ');
  requireValue(!studio.isBusy(a.channelId,a.id),'Dự án đang chạy');
  return {roles,legacy:migrate(p,dir,a.op==='clone'&&a.confirm===true)};
 }
 if(a.op==='pulse')return workspace(dir,db=>({rev:readHead(db).rev,now:Date.now(),jobs:db.prepare('SELECT * FROM jobs ORDER BY started DESC LIMIT 20').all()}));
 if(a.op==='info')return {segments:studio.sourceMap(studio.ctxFor(a.channelId,p)),...workspace(dir,db=>{weekly(db,p);return dashboard(db)}),backups:visible(path.join(dir,'snapshots'))};
 requireValue(p.rev===a.rev&&!p.busy&&!studio.isBusy(a.channelId,a.id),'Dự án đang chạy hoặc đã đổi, mở lại.');
 if(['connect','upload','publish'].includes(a.op))return publish({p,dir,channel:studio.ctxFor(p.channelId,p).channel,op:a.op});
 if(a.op==='film-render'||a.op==='film-cancel')throw Error('Dùng nút dựng phim.');
 if(a.op==='impact')return {affected:impact(a.change)};
 if(a.op==='backup')return {file:backupProject(dir)};
 if(a.op==='package'){
  const folder=await packagePrivate(p,dir);
  requireValue(workspace(dir,readHead).rev===p.rev,'Bản xuất đã đổi.');
  await open(folder);
  return {packaged:true};
 }
 let qa;
 if(a.op==='approve'){
  requireValue(a.rights===true&&text(a.title,100),'Xác nhận tiêu đề và quyền sử dụng');
  const ctx=studio.ctxFor(p.channelId,p);
  qa=await inspectMaster(p,dir,bin(ctx.engineDir),studio.logoOf(ctx));
 }
 let restore;
 if(a.op==='restore'){
  const folder=path.join(dir,'snapshots');
  requireValue(visible(folder).includes(a.file),'Không tìm thấy bản sao');
  const db=new DatabaseSync(path.join(folder,a.file),{readOnly:true});
  try{requireValue(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','Snapshot lỗi');restore=readHead(db)}finally{db.close()}
  requireValue(restore?.ownerId===p.ownerId&&!restore.busy,'Snapshot không thuộc dự án này');
  backupProject(dir);
 }
 return workspace(dir,db=>{
  requireValue(readHead(db).rev===p.rev,'STALE');
  const now=Date.now(),role=a.role?roleOf(a.role):null;
  const log=()=>event(db,p.rev,a.op,null,role);
  if(a.op==='exam')return training(db,roleOf(a.role));
  if (a.op==='assign'){
   requireValue(role&&text(a.text),'Cần chọn vai và nội dung');
   // Góp ý bằng chữ không đổi được kiểu video: hỏi anh có muốn đổi thẳng dự án không, trước khi tốn lượt AI.
   if(a.asked!==true&&productionOf(p).voice&&wantsSilent(a.text))return {offer:'silent'};
   db.prepare('INSERT INTO tasks VALUES(?,?,?,?,?,?)').run(uid(),role,text(a.text),'PENDING',p.rev,now);log();return {};
  }
  if(a.op==='task'){
   requireValue(['PAUSED','CANCELLED','PENDING','REVIEWED'].includes(a.status),'Trạng thái sai');
   requireValue(db.prepare("UPDATE tasks SET status=?,updated=? WHERE id=? AND status NOT IN ('REVIEWED','CANCELLED')").run(a.status,now,a.task).changes,'Việc đã đóng');
   log();return {};
  }
  if(a.op==='reconcile'){
   requireValue(a.confirm===true&&['CHARGED','NOT_CHARGED'].includes(a.status),'Cần xác nhận');
   requireValue(db.prepare("UPDATE attempts SET status=? WHERE id=? AND status='UNKNOWN_OUTCOME'").run(a.status,a.attempt).changes,'Sai giao dịch');log();return {};
  }
  if(a.op==='note'||a.op==='reject'||a.op==='approve'){
   requireValue(p.render?.artifactId&&role&&text(a.text)&&Number.isFinite(a.second)&&a.second>=0&&a.second<=p.render.sec,'Cần bản xuất, thời điểm và nhận xét hợp lệ.');
   const verdict=a.op==='approve'?'approved':a.op==='reject'?'rejected':a.keep?'keep':'fix';
   db.prepare('INSERT INTO notes VALUES(?,?,?,?,?,?,?,?)').run(uid(),p.rev,p.render.artifactId,role,verdict,a.second,text(a.text),now);
   log();
   if(a.op==='note')return {};
   return {rev:writeHead(db,{...p,publication:{decision:verdict,artifactId:p.render.artifactId,at:now,qa,rights:a.rights===true,title:text(a.title,100),description:text(a.description,4500)}},a.op).rev};
  }
  if(a.op==='film')return filmView(p,data,db);
  let next;
  if(String(a.op).startsWith('film-')){
   const r=filmOp(p,a,{dataDir:data,db});log();
   return r.next?{rev:writeHead(db,r.next,a.op).rev,film:true}:r.result;
  }
  if(a.op==='revision'||a.op==='restore'){
   const old=restore||JSON.parse(db.prepare('SELECT snapshot FROM revisions WHERE rev=?').get(a.target)?.snapshot||'null');
   requireValue(old?.ownerId===p.ownerId&&!old.busy,'Không thể phục hồi');
   next={...old,rev:p.rev,publication:null,youtube:p.youtube,posted:p.posted,spend:p.spend,approvedAt:0,reviewAt:0,approval:{},exceptions:[],error:'',updatedAt:now};
  }else if(a.op==='brief'){
   requireValue(['Preserve','Balanced','Condensed','Short-form','Custom'].includes(a.mode),'Chế độ sai');
   const creative={goal:text(a.goal),audience:text(a.audience),style:text(a.style),mode:a.mode};
   next={...p,settings:{...p.settings,creative,briefRevision:(p.settings?.briefRevision||0)+1}};
  }else if(a.op==='priority'){
   requireValue(typeof a.segment==='string'&&['Must Keep','Should Keep','Optional','Redundant','Unusable'].includes(a.value),'Mức ưu tiên sai');
   next={...p,priority:{...p.priority,[a.segment]:a.value},reviewAt:0};
  }else if(a.op==='brollFile'){
   requireValue(a.chosen&&text(a.text),'Cần ghi tên nhà cung cấp và nguồn gốc video');
   next=addFiles(p,[a.chosen]);
   requireValue(next!==p,'Video đã có hoặc định dạng sai');
   const clip=next.nguon.clips.at(-1);
   clip.mota='[AI B-roll] '+text(a.text);
   clip.synthetic=true;
   next={...next,step:2,read:null,orderAt:0,approvedAt:0,reviewAt:0,nguon:{...next.nguon,confirmedAt:0}};
  }else if(a.op==='effect'){
   requireValue(p.tl?.clips?.some(c=>c.uid===a.target)&&['clean','warm','mono','contrast','fade'].includes(a.value),'Chưa có clip hợp lệ');
   next={...p,reviewAt:0,tl:{...p.tl,clips:p.tl.clips.map(c=>c.uid===a.target?{...c,effect:a.value}:c)}};
  }else if(a.op==='template'){
   next={...p,templates:[...(p.templates||[]),{id:uid(),at:now,title:text(a.text,80)||p.title,settings:p.settings,mix:p.mix}]};
  }else if(a.op==='apply'){
   const t=p.templates?.find(t=>t.id===a.target);requireValue(t,'Không có mẫu');
   // Độ dài anh đặt cho dự án là khóa: mẫu không được ghi đè (H1-05).
   next={...p,settings:{...t.settings,length:p.settings?.length,briefRevision:(p.settings?.briefRevision||0)+1},mix:t.mix};
  }else if(a.op==='mix'){
   requireValue(Number.isFinite(a.gain)&&a.gain>=0&&a.gain<=2,'Sai mức âm');
   next={...p,mix:{normalize:!!a.normalize,gain:a.gain,original:!!a.original,sfx:p.mix?.sfx||[]}};
  }else if(a.op==='cue'){
   requireValue(a.chosen&&Number.isFinite(a.second)&&a.second>=0,'Sai âm thanh');
   next={...p,mix:{...p.mix,sfx:[...(p.mix?.sfx||[]),{id:uid(),file:a.chosen,second:a.second}]}};
  }else if(a.op==='removeCue'){
   next={...p,mix:{...p.mix,sfx:(p.mix?.sfx||[]).filter(x=>x.id!==a.target)}};
  }else throw Error('Thao tác không hỗ trợ');
  if(['mix','cue','removeCue','apply'].includes(a.op))next={...next,reviewAt:0,approval:{...next.approval,review:null}};
  return {rev:writeHead(db,next,a.op).rev};
 });
}
