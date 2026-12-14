import test from 'node:test'
import assert from 'node:assert/strict'
import {sourceGapIssues,coverageHash,preRenderIssues,scriptIssues,scriptHash,approveScope} from '../core/gates.mjs'
import {skipRead,applyRead,acceptGaps} from '../core/doc.mjs'
import {setLength} from '../core/settings.mjs'
import {reviewChecks} from '../core/edit.mjs'
const p={step:3,nguon:{clips:[{key:'f',dur:479,kind:'file'}]},log:[],script:{scenes:[{beats:[]}]},settings:{length:{min:10,max:15}}}
const read=()=>applyRead(p,[{clips:[{key:'f',doan:Array.from({length:80},(_,i)=>({from:i*6,to:i*6+5}))}],kho:[],story:''}])
test('QA02 skip and blanket',()=>{
 const s=skipRead(read())
 assert.equal(sourceGapIssues(s).length,1)
 assert.ok(acceptGaps(s,'all',{hashOf:coverageHash}).error)
 const reasons=s.read.coverage.gaps.map(g=>({...g,reason:'waiting'}))
 const a=acceptGaps(s,reasons,{hashOf:coverageHash})
 assert.deepEqual(sourceGapIssues(a),[])
})
test('QA03 exact union',()=>assert.equal(read().read.coverage.covered,400))
test('QA03 no cap',()=>{
 const make=d=>applyRead({...p,nguon:{clips:Array.from({length:201},(_,i)=>({kind:'file',key:'f'+i,dur:i===200?d:10}))}},[{clips:[],kho:[],story:''}]).read.coverage
 assert.equal(make(10).gaps.length,201)
 assert.notEqual(coverageHash(make(10)),coverageHash(make(11)))
})
test('QA07 invalid cut',()=>{
 for(const out of [1,0,NaN,Infinity])assert.ok(preRenderIssues({...p,tl:{clips:[{seg:'s',in:1,out}]}},{library:[{id:'s'}],fileOf:()=>'/fake',srcDur:()=>5}).some(x=>x.code==='source-bounds'))
})
test('QA08 per beat',()=>{
 const checks=reviewChecks({clips:[{in:0,out:1,beat:0},{in:1,out:8,beat:1}],beats:[{i:0,start:0,dur:4},{i:1,start:4,dur:4}],subs:[]},{script:p.script,segIndex:new Map(),project:p})
 assert.equal(checks.find(x=>x.code==='av-mismatch').ok,false)
})
test('D1 major override and ABA brief',()=>{
 const approve=sec=>approveScope(p,'script',scriptIssues(p,{lengthOk:false,totalSec:sec}),{hash:scriptHash(p),exceptions:{length:'owner'}})
 assert.equal(approve(165).ok,false)
 assert.equal(approve(598).project.exceptions[0].reason,'owner')
 assert.notEqual(scriptHash(setLength(setLength(p,{min:3,max:4}),p.settings.length)),scriptHash(p))
})

import {profilePaths,scopedData} from '../core/profile.mjs'
import {renderJobs} from '../core/edit.mjs'
test('QA01 fake stable path injection',()=>{
 const paths=profilePaths('dev',{appData:'fake',userData:'stable'})
 assert.equal(scopedData(paths,{dataDir:'stable'},'dev').dataDir,'dev')
 assert.equal(paths.update,false)
})
test('QA brief cinematic & required tracks',()=>{
 const run=requirements=>reviewChecks({clips:[{in:0,out:30,beat:0}],beats:[{i:0,start:0,dur:30}],subs:[]},{script:p.script,segIndex:new Map(),project:{settings:{length:{min:0.5,max:1},format:'cinematic',requirements}}}).filter(x=>x.kind==='blocker'&&!x.ok).map(x=>x.code)
 assert.deepEqual(run({}),[])
 assert.deepEqual(run({voice:true,subtitle:true,logo:true,music:true}).sort(),['no-logo','no-music','subtitle-required','voice-missing'])
})
test('C3 filter and config change',()=>{
 const name=w=>renderJobs({clips:[{in:0,out:4,beat:0,seg:'a'}],beats:[{i:0,start:0,dur:4}],subs:[]},{fileOf:()=>'/fake',w}).parts[0].file
 assert.notEqual(name(1280),name(720))
})
