"""Tiny explicit control: each port latches its cue and relays it one tick later."""
from upstream import world
from evaluate import ROOT, verify_sources, counts, file_hash
import json

def play(w, mask):
    local=[0,0,0]
    previous=[0,0,0]
    actions=[]
    while not w.end:
        obs=w.observe()
        for i in range(3):
            c=0 if mask&(1<<i) else obs[0]
            local[i]=local[i] or c or previous[(i+1)%3] or previous[(i+2)%3]
        a=world.teacher(obs,local[0] or -1)
        actions.append(a)
        w.advance(a)
        previous=local[:]
    return dict(**w.record(),actions=actions)

def run():
    commit,_ = verify_sources()
    rows=[r for r in world.smoke() if r['split'] in ('test','delayed')]
    episodes={str(m):[play(world.World(r,c,'detour'),m) for r in rows for c in world.variants(r)] for m in range(8)}
    result=dict(commit=commit,sha256=file_hash('relay_control.py'),summary={m:counts(ep) for m,ep in episodes.items()},episodes=episodes)
    print('latch relay',sum(s['wins'] for s in result['summary'].values()),'/',sum(s['total'] for s in result['summary'].values()))
    (ROOT/'results').mkdir(exist_ok=True)
    (ROOT/'results'/'relay.json').write_text(json.dumps(result,separators=(',',':'))+'\n',encoding='utf8')

if __name__=='__main__': run()
