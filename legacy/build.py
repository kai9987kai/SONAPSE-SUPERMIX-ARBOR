"""Assemble the single file from the very same controller, receipts and topology."""
from pathlib import Path
from evaluate import verify_sources
import json
root=Path(__file__).resolve().parent
def get(f):return (root/f).read_text(encoding='utf8')
def encode(x):return json.dumps(x,separators=(',',':'),ensure_ascii=True).replace('</','<\\/')
def build():
    r=json.loads(get('results/benchmark.json'))
    assert r['sha256']==verify_sources()[1], 'Benchmark is out of date'
    del r['episodes']
    r['relay']=json.loads(get('results/relay.json'))['summary']
    credits='\n\n'.join(get(f) for f in ('upstream/LICENSE','connectome_data/README.md','connectome_data/source/README.md','connectome_data/source/LICENSE_odbl-10.txt','connectome_data/source/LICENSE_dbcl-10.txt'))
    text=get('template.html')
    for k,data in dict(WEIGHTS=get('weights.json'),GRAPH=encode(json.loads(get('graph.json'))),
      ENGINE=get('engine.js'),WORLD=get('world.js'),LAB=get('lab.js'),BENCH=encode(r),NOTICES=encode(credits)).items():
        assert text.count('@@'+k+'@@')==1
        text=text.replace('@@'+k+'@@',data)
    assert text.count('</script>')==1
    return text.encode('utf8')
if __name__=='__main__':
    (root/'ARBOR-1.html').write_bytes(build())
