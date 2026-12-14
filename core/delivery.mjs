import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {probe,runFfmpeg} from './media.mjs';
import {approvalState} from './gates.mjs';
import {stamp} from './workspace.mjs';

export async function masterHash(file){
 const hash=createHash('sha256');
 for await(const chunk of fs.createReadStream(file))hash.update(chunk);
 return hash.digest('hex');
}
export async function inspectMaster(p,dir,bin,logo){
 const a=p.render;
 if(!a?.artifactId||stamp(p)!==a.basis||approvalState(p,{logo}).review!=='valid')throw Error('Cần duyệt tổng và render lại.');
 const root=fs.realpathSync(path.join(dir,'xuat'));
 if(path.dirname(fs.realpathSync(a.file))!==root||await masterHash(a.file)!==a.hash)throw Error('Bản xuất khác dấu đã lưu.');
 const info=await probe({bin,file:a.file});
 const decode=await runFfmpeg({bin,args:['-nostdin','-v','error','-xerror','-i',a.file,'-map','0:v:0','-map','0:a?','-f','null','-'],cwd:root}).done;
 if(!decode.ok||!(info.dur>0)||Math.abs(info.dur-a.sec)>0.6)throw Error('Không giải mã được hoặc sai độ dài.');
 return {id:a.artifactId,hash:a.hash,duration:info.dur,at:Date.now()};
}
export async function packagePrivate(p,dir){
 const a=p.render, pub=p.publication;
 if(!a||!pub||pub.decision!=='approved'||pub.qa?.hash!==a.hash||pub.artifactId!==a.artifactId||stamp(p)!==a.basis)throw Error('Cần duyệt bản cuối này.');
 if(!pub.rights)throw Error('Thiếu xác nhận quyền sử dụng.');
 const root=path.join(dir,'publishing'),id=randomUUID(),stage=path.join(root,id+'.partial');
 fs.mkdirSync(stage,{recursive:true});
 const file=path.join(stage,'master.mp4');
 await fs.promises.copyFile(a.file,file,fs.constants.COPYFILE_EXCL);
 if(await masterHash(file)!==a.hash)throw Error('Sai hash bản sao.');
 const metadata={title:pub.title,description:pub.description,privacyStatus:'private',sha256:a.hash,artifactId:a.artifactId,rev:p.rev};
 fs.writeFileSync(path.join(stage,'youtube.json'),JSON.stringify(metadata,null,2));
 fs.writeFileSync(path.join(stage,'description.txt'),metadata.title+'\n\n'+metadata.description);
 if(a.thumb&&fs.existsSync(a.thumb))fs.copyFileSync(a.thumb,path.join(stage,'cover.jpg'));
 fs.renameSync(stage,path.join(root,id));
 return path.join(root,id);
}
