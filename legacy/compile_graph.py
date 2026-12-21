"""Lossless row-to-route conversion for the bundled unit-weight multiplex."""
from pathlib import Path
import json
here = Path(__file__).resolve().parent
def compile_graph(src):
    nodes = (src/'celegans_connectome_nodes.txt').read_text().strip().splitlines()[1:]
    labels = []
    for row in nodes:
        number, label = row.split()
        assert int(number)==len(labels)+1 and label not in labels
        labels.append(label)
    arcs = []
    for row in (src/'celegans_connectome_multiplex.edges').read_text().strip().splitlines():
        l, a, b, w = map(int, row.split())
        assert 1<=l<=3 and 1<=a<=len(labels) and 1<=b<=len(labels) and w==1
        arcs.append([a-1, b-1, l-1])
    assert len(labels)==279 and len(arcs)==5863
    return dict(labels=labels, arcs=arcs, layers=['ElectrJ','MonoSyn','PolySyn'],
                notice='C. elegans multiplex. Adapted database under ODbL 1.0 and DbCL 1.0. See connectome_data/source/README.md and licences.')
if __name__=='__main__':
    g=compile_graph(here/'connectome_data/source')
    (here/'graph.json').write_text(json.dumps(g,separators=(',',':'))+'\n')
