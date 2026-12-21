'use strict';
const fs=require('node:fs'), {Network}=require('./engine.js'), graph=require('./graph.json');
const out=[];
for (const run of JSON.parse(fs.readFileSync(0,'utf8'))) {
  const net=new Network(graph,run.options);
  out.push(run.frames.map(obs=>net.encode(obs)));
}
process.stdout.write(JSON.stringify(out));
