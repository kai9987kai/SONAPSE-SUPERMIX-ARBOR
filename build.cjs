'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const obj=name=>JSON.parse(read(name));
const safe=x=>JSON.stringify(x).replace(/<\//g,'<\\/');
function build(){
 const r=obj('results/benchmark.json');delete r.episodes;
 for(const [name,hash] of Object.entries(r.sha256))
  assert.equal(crypto.createHash('sha256').update(read(name)).digest('hex'),hash,'Stale measurements for '+name);
 const old=Buffer.from(read('legacy/ARBOR-1.html'));
 assert.equal(crypto.createHash('sha256').update(old).digest('hex'),'f335aa63b3950740fa61c9c2810396c2d67765b0af3eae30ceb78e41b2298c86');
 const notices=['legacy/upstream/LICENSE','legacy/connectome_data/README.md','legacy/connectome_data/source/README.md','legacy/connectome_data/source/LICENSE_odbl-10.txt','legacy/connectome_data/source/LICENSE_dbcl-10.txt'].map(read).join('\n\n');
 const token={STYLE:read('style.css'),GRAPH:safe(obj('legacy/graph.json')),WEIGHTS:safe(obj('legacy/weights.json')),TRAINED:safe(obj('trained.json')),BENCH:safe(r),LEGACY:safe(old.toString('base64')),CREDITS:safe(notices),ENGINE:read('legacy/engine.js'),CORE:read('v2.js'),ACTIVITY:read('activity.js'),SCENE:read('scene.js'),INTERFACE:read('interface.js')};
 const text=read('template.html').replace(/@@([A-Z]+)@@/g,(_,k)=>{assert.ok(k in token,k);return token[k];});
 assert.equal(text.split('</script>').length,2);
 new Function(text.split('<script>')[1].split('</script>')[0]);
 return text;
}
if(require.main===module){
 const text=build(),out=path.join(__dirname,'ARBOR-2.html');
 if(process.argv.includes('--verify'))assert.equal(read('ARBOR-2.html'),text);
 else fs.writeFileSync(out,text);
 console.log('Offline assembly',Buffer.byteLength(text),'bytes');
}
module.exports=build;
