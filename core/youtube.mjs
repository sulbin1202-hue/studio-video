// Invoked only from explicit Publishing Hub actions. No credentials cross IPC.
import {app,safeStorage,shell,dialog} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {workspace,writeHead,readHead,stamp} from './workspace.mjs';
import {masterHash} from './delivery.mjs';
const api='https://www.googleapis.com/youtube/v3/';
const random=()=>randomBytes(32).toString('base64url');
const active=new Set();
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
async function json(url,options){
 const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(60000)});
 check(r.ok,'Google từ chối yêu cầu ('+r.status+').');
 return r.json();
}
const token=body=>json('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams(body)});
async function login(client){
 const verifier=random(),state=random();
 const server=http.createServer();
 const code=new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.on('request',(req,res)=>{
   const u=new URL(req.url,'http://127.0.0.1');
   if(u.pathname!=='/'||u.searchParams.get('state')!==state){res.writeHead(400);res.end();return}
   res.end('Return to Bin Studio.');
   resolve(u.searchParams.get('code'));
  });
 });
 let timer;
 try{
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const redirect_uri='http://127.0.0.1:'+server.address().port+'/';
  const q=new URLSearchParams({client_id:client.client_id,scope:'https://www.googleapis.com/auth/youtube',redirect_uri,response_type:'code',state,access_type:'offline',prompt:'consent',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
  await shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?'+q);
  const value=await Promise.race([code,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),180000)})]);
  check(value,'Chưa cấp quyền.');
  return token({...client,redirect_uri,code:value,code_verifier:verifier,grant_type:'authorization_code'});
 }finally{clearTimeout(timer);server.close()}
}
export async function publish({dir,p,channel,op,win}){
 const channelId=channel.youtube?.channelId;
 check(/^UC[\w-]{22}$/.test(channelId),'Cần lưu URL kênh dạng UC trong cấu hình.');
 check(!active.has(channelId),'Kênh đang bận.');
 check(safeStorage.isEncryptionAvailable(),'Không thể mã hóa trên thiết bị này.');
 const file=path.join(app.getPath('userData'),'google-'+channelId+'.bin');
 active.add(channelId);
 try{
 let client,auth;
 if(op==='connect'){
  const picked=await dialog.showOpenDialog(win,{title:'Chọn cấu hình OAuth Desktop của bạn',filters:[{name:'Google OAuth Desktop',extensions:['json']}],properties:['openFile']});
  if(picked.canceled)return {cancelled:true};
  const settings=JSON.parse(fs.readFileSync(picked.filePaths[0],'utf8')).installed;
  check(settings?.client_id&&settings?.client_secret,'Cần cấu hình Desktop.');
  client={client_id:settings.client_id,client_secret:settings.client_secret};
  auth=await login(client);
 }else{
  check(fs.existsSync(file),'Kết nối Google trước.');
  const saved=JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
  auth=await token({...saved,grant_type:'refresh_token'});
 }
 const headers={Authorization:'Bearer '+auth.access_token};
 const mine=await json(api+'channels?part=id&mine=true',{headers});
 check(mine.items?.length===1&&mine.items[0].id===channelId,'Tài khoản không khớp kênh.');
 if(op==='connect'){
  check(auth.refresh_token,'Không có quyền ngoại tuyến.');
  fs.writeFileSync(file,safeStorage.encryptString(JSON.stringify({...client,refresh_token:auth.refresh_token})));
  return {message:'Đã kết nối đúng kênh '+channelId};
 }
 const pub=p.publication,a=p.render;
 check(pub?.decision==='approved'&&pub.rights&&a&&pub.artifactId===a.artifactId&&a.basis===stamp(p)&&pub.qa?.hash===a.hash,'Cần duyệt bản cuối và quyền nội dung.');
 check(path.dirname(fs.realpathSync(a.file))===fs.realpathSync(path.join(dir,'xuat'))&&await masterHash(a.file)===a.hash,'Tệp đã đổi.');
 const upload=op==='upload';
 check(p.youtube?.status!=='UNKNOWN_OUTCOME','Cần đối soát giao dịch trước tại YouTube Studio.');
 if(upload)check(!p.youtube||p.youtube.hash!==a.hash,'Bản này đã gửi hoặc cần đối soát.');
 else check(op==='publish'&&p.youtube?.status==='private'&&p.youtube.hash===a.hash&&p.youtube.channelId===channelId,'Cần có video riêng tư cùng kênh.');
 const ask=await dialog.showMessageBox(win,{type:'warning',buttons:['Hủy',upload?'Tải riêng tư':'Công khai ngay'],defaultId:0,cancelId:0,message:upload?'Tải bản đã duyệt lên YouTube ở chế độ riêng tư?':'Bạn đã xem bản riêng tư và đồng ý công khai video này?',detail:channelId+' · '+pub.title+' · '+(upload?a.hash.slice(0,12):p.youtube.id)});
 if(ask.response!==1)return {cancelled:true};
 if(!upload){
  const remote=(await json(api+'videos?part=status,snippet&id='+encodeURIComponent(p.youtube.id),{headers})).items?.[0];
  check(remote?.snippet?.channelId===channelId&&remote.status.privacyStatus==='private'&&remote.snippet.title===pub.title,'Kiểm tra lại video trên YouTube Studio.');
 }
 const pending=workspace(dir,db=>writeHead(db,{...p,youtube:{id:upload?null:p.youtube.id,channelId,hash:a.hash,status:'UNKNOWN_OUTCOME',operation:op}},'youtube-intent'));
 let result;
 if(upload){
  const size=fs.statSync(a.file).size;
  const start=await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',{method:'POST',redirect:'error',headers:{...headers,'Content-Type':'application/json','X-Upload-Content-Type':'video/mp4','X-Upload-Content-Length':String(size)},body:JSON.stringify({snippet:{title:pub.title,description:pub.description},status:{privacyStatus:'private'}})});
  check(start.ok,'Không mở được phiên tải.');
  const target=new URL(start.headers.get('location'));
  check(target.protocol==='https:'&&target.hostname.endsWith('.googleapis.com'),'Địa chỉ tải không hợp lệ.');
  check(workspace(dir,readHead).rev===pending.rev&&await masterHash(a.file)===a.hash,'Tệp hoặc dự án đã đổi.');
  const sent=await fetch(target,{method:'PUT',redirect:'error',headers:{...headers,'Content-Length':String(size),'Content-Type':'video/mp4'},body:fs.createReadStream(a.file),duplex:'half'});
  check(sent.ok,'Chưa rõ kết quả tải. Kiểm tra YouTube Studio.');
  result=await sent.json();
 }else{
  const current=await json(api+'videos?part=status,snippet&id='+encodeURIComponent(p.youtube.id),{headers});
  const remote=current.items?.[0];
  check(remote?.snippet?.channelId===channelId&&remote.status.privacyStatus==='private','Sai video hoặc kênh.');
  check(workspace(dir,readHead).rev===pending.rev,'STALE');
  result=await json(api+'videos?part=status',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({id:p.youtube.id,status:{privacyStatus:'public'}})});
 }
 check(result.id&&result.status?.privacyStatus===(upload?'private':'public'),'Chưa xác minh được trạng thái. Đối soát thủ công.');
 return workspace(dir,db=>({rev:writeHead(db,{...pending,youtube:{...pending.youtube,id:result.id,status:result.status.privacyStatus}},'youtube-result').rev}));
 }finally{active.delete(channelId)}
}
