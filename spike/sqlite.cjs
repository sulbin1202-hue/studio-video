const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {app}=require('electron')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bs-db-'))
app.setPath('userData',dir)
const log={runtime:process.versions.electron,node:process.versions.node,platform:process.platform,arch:process.arch,process:process.type}
async function spike(){
 const t=performance.now()
 const {DatabaseSync,backup}=require('node:sqlite')
 const file=path.join(dir,'fixture.db'), db=new DatabaseSync(file)
 log.openMs=performance.now()-t
 log.sqlite=db.prepare('SELECT sqlite_version() v').get().v
 try {require.resolve('better-sqlite3');log.better='available'} catch {log.better='absent'}
 const wav=Buffer.alloc(44+1600)
 for(const [s,i] of [['RIFF',0],['WAVEfmt ',8],['data',36]])wav.write(s,i)
 for(const [v,i] of [[wav.length-8,4],[16,16],[1,20],[1,22],[8000,24],[16000,28],[2,32],[16,34],[1600,40]])wav.writeUInt32LE(v,i)
 fs.writeFileSync(path.join(dir,'tiny.wav'),wav)
 db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN; CREATE TABLE asset(id TEXT PRIMARY KEY, uri TEXT NOT NULL); INSERT INTO asset VALUES('a','tiny.wav'); PRAGMA user_version=1; COMMIT")
 assert.equal(db.prepare('pragma journal_mode').get().journal_mode,'wal')
 const reader=new DatabaseSync(file),count=d=>d.prepare('select count(*) n from asset').get().n
 db.exec("BEGIN IMMEDIATE; INSERT INTO asset VALUES('b','test')")
 assert.equal(count(reader),1)
 assert.throws(()=>reader.exec('BEGIN IMMEDIATE'),/locked/)
 db.exec('ROLLBACK')
 assert.equal(count(db),1)
 assert.throws(()=>db.exec("INSERT INTO asset VALUES('a','dup')"),/UNIQUE/)
 db.exec('BEGIN; ALTER TABLE asset ADD COLUMN rev INTEGER DEFAULT 1; PRAGMA user_version=2; COMMIT')
 assert.equal(reader.prepare('pragma user_version').get().user_version,2)
 log.lockRollbackMigration='pass'
 const snap=path.join(dir,'snapshot.db')
 await backup(db,snap)
 db.exec("INSERT INTO asset(id,uri) VALUES('b','after')")
 assert.equal(count(reader),2)
 fs.copyFileSync(snap,path.join(dir,'restore.db'))
 const restored=new DatabaseSync(path.join(dir,'restore.db'))
 assert.equal(count(restored),1)
 assert.equal(restored.prepare('pragma integrity_check').get().integrity_check,'ok')
 assert.equal(fs.statSync(path.join(dir,restored.prepare('select uri from asset').get().uri)).size,wav.length)
 restored.close()
 log.backupRestore='pass'
 const copy=path.join(dir,'recovery.db')
 // Quiesced writer, copy database and uncheckpointed WAL, omit shared memory.
 for(const suffix of ['','-wal'])fs.copyFileSync(file+suffix,copy+suffix)
 const recovery=new DatabaseSync(copy)
 assert.equal(count(recovery),2)
 recovery.close();reader.close();db.close()
 log.walReopen='pass'
}
app.whenReady().then(spike).then(()=>finish(0),e=>{log.error=e.code||e.name;log.line=e.stack?.match(/sqlite.cjs:\d+/)?.[0];finish(1)})
function finish(code){fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(log,null,2));app.exit(code)}
