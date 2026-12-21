"""Offline ridge fit, without NumPy. The teacher only sees observation history."""
from pathlib import Path
import hashlib, json, subprocess
from upstream import world
from evaluate import verify_sources
ROOT=Path(__file__).resolve().parent

def solve(xs,ys,reg=.15):
    n=len(xs[0])
    z=[[float(reg if i==j else 0) for j in range(n+3)] for i in range(n)]
    for x,y in zip(xs,ys,strict=True):
        for i,a in enumerate(x):
            for j,b in enumerate(x):
                z[i][j]+=a*b
            z[i][n+y]+=a
    # Gauss-Jordan with partial pivoting, three right hand sides.
    for i in range(n):
        k=max(range(i,n),key=lambda k:abs(z[k][i]))
        z[i],z[k]=z[k],z[i]
        d=z[i][i]
        if abs(d)<1e-13: raise ValueError('singular')
        z[i]=[a/d for a in z[i]]
        for j in range(n):
            if i!=j:
                z[j]=[a-z[j][i]*b for a,b in zip(z[j],z[i])]
    return [[round(r[n+i],10) for r in z] for i in range(3)]

def fit():
    verify_sources()
    runs,ys=[],[]
    for row in world.manifest():
        if row['split']!='train': continue
        for mode in ('clean','train_push'):
            for cue in world.variants(row):
                w=world.World(row,cue,mode)
                frames=[]
                bit=0
                while not w.end:
                    obs=w.observe()
                    frames.append(obs)
                    bit=obs[0] or bit
                    a=world.teacher(obs,bit)
                    ys.append(a)
                    w.advance(a)
                runs.append({'options':{},'frames':frames})
    result=subprocess.check_output(['node','encode.cjs'],input=json.dumps(runs),cwd=ROOT,text=True)
    xs=[v for run in json.loads(result) for v in run]
    weights=solve(xs,ys)
    print(f'{len(runs)} train trajectories, {len(ys)} observations, {len(xs[0])} features, {sum(map(len,weights))} coefficients')
    return (json.dumps(weights,separators=(',',':'),allow_nan=False)+'\n').encode()

if __name__=='__main__':
    output=fit()
    (ROOT/'weights.json').write_bytes(output)
    print('weights.json SHA-256',hashlib.sha256(output).hexdigest())
