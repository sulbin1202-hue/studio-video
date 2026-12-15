// Portable, offline build. Source PNGs remain editable; no package installation.
const fs=require('node:fs'),path=require('node:path');
process.chdir(__dirname);
const output=['faces','skyline','materials','staff'].map((name,i)=>'const asset'+i+"='data:image/png;base64,"+fs.readFileSync('originals/'+name+'.png').toString('base64')+"';").join('\n');
fs.writeFileSync('assets.js',output);
const page=fs.readFileSync('index.html','utf8').replace(/<script src="([\w.-]+)"><\/script>/g,(_,file)=>'<script>'+fs.readFileSync(file,'utf8')+'</script>').replace("default-src 'self';","default-src 'self';script-src 'unsafe-inline';");
fs.writeFileSync('Bin-Office.html',page);
