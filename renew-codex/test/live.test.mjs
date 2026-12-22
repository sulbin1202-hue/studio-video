import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import http from 'node:http';
test('two clients share notes and reject unauthorized commands',async t=>{
 const host='bin.example.ts.net', port=48972;
 const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,RENEW_NO_BROWSER:'1',RENEW_PORT:String(port),BIN_HOST:host,RENEW_DATA_DIR:process.cwd()}});
 t.after(()=>child.kill());
 const [line]=await once(child.stdout,'data');
 const token=String(line).match(/#([a-f0-9]{64})/)[1];
 function call(path,remote,data,key=token){
 return new Promise((resolve,reject)=>{
 const req=http.request({hostname:'127.0.0.1',port,path:'/api/'+path,method:data?'POST':'GET',headers:{'X-Renew-Token':key,...remote?{Host:host,Origin:'https://'+host}:{}}},res=>{
 let str='';res.on('data',x=>str+=x);res.on('end',()=>resolve([res.statusCode,JSON.parse(str)]));
 });req.on('error',reject);req.end(JSON.stringify(data));
 });
 }
 assert.equal((await call('live',true,null,'bad'))[0],403);
 for(const remote of [true,false]){
 const text='hello '+remote;
 assert.equal((await call('note',remote,{text}))[0],200);
 assert.equal((await call('live',!remote))[1].note,text);
 }
 assert.equal((await call('cancel',true,{id:'stale'}))[0],409);
});
