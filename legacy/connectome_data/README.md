# C. elegans multiplex data and integrity check

This work uses the **CoMuNeLab C. elegans Multiplex Connectome**. The database, including repacked topology tables distributed with this project, is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Individual contents are under the [Database Contents License 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). The source folder includes both licence texts and the original attribution notice. Keep these with the data.

## Scope and origin

The complete selected dataset has 279 labelled nodes in three layers. The underlying study analysed 279 nonpharyngeal neurons. This graph covers a subset of the animal's nervous system. It supplies wiring records only. Software states, signs, delays, signal processing and behaviour are modelling choices.

- [CoMuNeLab source, revision 9d6d48a](https://github.com/CoMuNeLab/C-elegans-Multiplex-Connectome/tree/9d6d48af4eb6acef31ad9999e22fbd27c2ce210b)
- [Kai's SONAPSE-ONEIRIS copy, revision c56db8f](https://github.com/kai9987kai/SONAPSE-ONEIRIS/tree/c56db8fe2608a09ee3699bb5efa363a37af41dfa/datasets/celegans)
- Chen, Hall & Chklovskii (2006), [Wiring optimization can relate neuronal structure and function](https://doi.org/10.1073/pnas.0506806103), PNAS 103, 4723–4728.
- De Domenico, Porter & Arenas (2015), [MuxViz](https://doi.org/10.1093/comnet/cnu038), Journal of Complex Networks 3, 159–176.

Six original files were copied from SONAPSE-ONEIRIS without edits. All six Git blob IDs matched CoMuNeLab at the revisions above. The three data files are in the upstream Dataset directory. The two licence texts and source README are at the upstream root.

## Read the records

The edge file has four whitespace-separated integers per row and no header. They encode layer ID, first node ID, second node ID and weight. The two label tables have headers. Source IDs start at 1. All weights are 1. Retain layer identity when a pair occurs in multiple layers.

| ID | Layer | Rows | Rows with reverse present, including self | Unique unordered pairs, including self |
|---|---|---:|---:|---:|
| 1 | Electrical | 1,031 | 1,031 | 517 |
| 2 | Chemical monadic | 1,639 | 1,502 | 888 |
| 3 | Chemical polyadic | 3,193 | 2,980 | 1,703 |

The source description calls the data undirected with one orientation stored. The actual files contain many reverse pairs and some unmatched orientations. For a reproducible computational interpretation, use each of the 5,863 rows once, from its first node to its second node. This convention leaves the rows intact without inferring biological directionality or inventing missing reverse edges. There are 4,577 distinct ordered pairs across the layers, including three electrical self-loops at RIBL, RIBR and VA08. The rows do not measure synaptic efficacy or anatomical multiplicity.

Run `python verify.py` in this folder to check all six SHA-256 digests and recalculate the structural statistics in [audit.json](audit.json) offline. The union of the three layers is strongly connected when traversed in file orientation.
