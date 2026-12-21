"""Validate the kit. --rerun repeats the measured evaluation without touching receipts."""
import argparse,hashlib,json,subprocess,sys,tempfile,shutil
from pathlib import Path
import compile_graph,build,train,evaluate
ROOT=Path(__file__).resolve().parent

def check_hashes():
    for line in (ROOT/'SHA256SUMS').read_text().splitlines():
        h,name=line.split('  ',1)
        if evaluate.file_hash(name)!=h: raise RuntimeError('Checksum mismatch '+name)
    print('SHA256SUMS passed',flush=True)

def check(replay):
    if not __debug__: raise RuntimeError('Run without -O')
    if (ROOT/'SHA256SUMS').exists(): check_hashes()
    r=json.loads((ROOT/'results/benchmark.json').read_text())
    assert evaluate.verify_sources()[1]==r['sha256']
    assert compile_graph.compile_graph(ROOT/'connectome_data/source')==json.loads((ROOT/'graph.json').read_text())
    assert build.build()==(ROOT/'ARBOR-1.html').read_bytes()
    assert train.fit()==(ROOT/'weights.json').read_bytes()
    assert all(entry['split'] in ('test','delayed') for entry in r['manifest'])
    assert sum(len(rows) for modes in r['episodes'].values() for rows in modes.values())==3936
    for k in ['single','duo','trio','reset','trio_blind','trio_blind_mute','mask7']:
        expect=48 if k in ['reset','trio_blind_mute','mask7'] else 96
        assert r['summary'][k]['detour']['wins']==expect
    assert json.loads(subprocess.check_output(['node','example.cjs'],cwd=ROOT))==json.loads((ROOT/'results/example.json').read_bytes())
    for script in ['test_engine.cjs','test_ui.cjs']:
        subprocess.run(['node',script],cwd=ROOT,check=True)
    subprocess.run([sys.executable,'-B','upstream/world.py'],cwd=ROOT,check=True)
    subprocess.run([sys.executable,'-B','connectome_data/verify.py'],cwd=ROOT,check=True)
    if replay:
        with tempfile.TemporaryDirectory() as td:
            dest=Path(td)/'kit'
            shutil.copytree(ROOT,dest,ignore=shutil.ignore_patterns('results','__pycache__'))
            for script in ['compile_graph.py','train.py','evaluate.py','relay_control.py']:
                subprocess.run([sys.executable,'-B',script],cwd=dest,check=True)
            new=json.loads((dest/'results/benchmark.json').read_bytes())
            for k in ['manifest','summary','episodes','options','sha256']:
                if new[k]!=r[k]:raise RuntimeError('Fresh evaluation mismatch '+k)
            assert json.loads((dest/'results/relay.json').read_bytes())==json.loads((ROOT/'results/relay.json').read_bytes())
            print('PASS fresh Python WAYFINDER replay and all relay controls')
            result=json.loads(subprocess.check_output(['node','parity.cjs'],cwd=dest))
            assert result==json.loads((ROOT/'results/parity.json').read_bytes())
            print('PASS JS mirror parity',result)
    print('PASS kit verification')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--rerun',action='store_true',help='Also re-run the held-out and parity tests')
    check(p.parse_args().rerun)
