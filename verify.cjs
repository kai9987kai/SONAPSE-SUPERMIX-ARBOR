'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=__dirname,read=f=>fs.readFileSync(path.join(root,f)), digest=x=>crypto.createHash('sha256').update(x).digest('hex');
function verifyFiles(dir,listing){
 for(const line of read(listing).toString().trim().split(/\r?\n/)){
  const m=/^([a-f0-9]{64})  (.+)$/.exec(line);
  assert.ok(m,'Malformed manifest line');assert.equal(digest(read(path.join(dir,m[2]))),m[1],m[2]);
 }
}
if(fs.existsSync(path.join(root,'SHA256SUMS')))verifyFiles('.','SHA256SUMS');
verifyFiles('legacy','legacy/SHA256SUMS');
console.log('PASS original kit integrity');
const run=(script,...args)=>execFileSync(process.execPath,[script,...args],{cwd:root,stdio:'inherit'});
run('build.cjs','--verify');run('fit.cjs','--verify');run('test_v2.cjs');run('test_lab.cjs','--stub');
const report=JSON.parse(read('results/benchmark.json'));
const kit=require('./bench.cjs');
assert.deepEqual(report.seeds,kit.seeds);
for(const c of kit.conditions){
 const rows=report.episodes[c.id],s=report.summary.find(s=>s.id===c.id);
 assert.deepEqual(c.opts,s.opts);assert.equal(rows.length,48);
 assert.equal(rows.filter(r=>r.outcome==='success').length,s.wins);
 assert.equal(rows.reduce((a,r)=>a+r.correct,0),s.correct);
 assert.equal(rows.reduce((a,r)=>a+r.points,0),s.points);
}
console.log('PASS 20 summaries and 960 stored episodes');
if(process.argv.includes('--rerun')){
 const actual=JSON.stringify(kit.evaluate())+'\n';
 assert.equal(digest(actual),digest(read('results/benchmark.json')));
 console.log('PASS full benchmark reproduced',digest(actual));
}
if(process.argv.includes('--legacy')){
 const python=process.env.PYTHON||(process.platform==='win32'?'python':'python3');
 execFileSync(python,['-B','verify.py','--rerun'],{cwd:path.join(root,'legacy'),stdio:'inherit'});
}
