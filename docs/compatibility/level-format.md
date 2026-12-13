# Audit and improve LEV import/export fidelity

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/helpers/level-parser.ts, download-level.ts, elma-types.ts.

### Observed in Bear
- level-parser.ts groups objects by type and reconstructs them as start, apples, killers, flowers; original interleaving is lost.
- Missing start silently becomes (5,25); multiple starts collapse to the last; unsupported object types are dropped.
- Imported link and integrity/locked flags are not retained in EditorLevel. download-level.ts already generates a fresh revision link and clears records; do not undo that fix without evidence.
- correctVertexPrecision does not actually round coordinates; no precision fix needed on that basis.

### Investigation and acceptance
- [ ] Compare POT14 header, duplicated link bytes, integrity values/ranges, record encryption, magic markers and string encoding/length with Classic TOPOL.CPP and Smibu Level.cs; inspect elmajs serializer bytes rather than assuming library correctness.
- [ ] Test new levels and no-edit round trips of built-in/custom levels, including custom LGR, mixed object order, all apple variants, negative/fractional coordinates and picture/texture order.
- [ ] Establish whether object ordering affects Classic events/replays before changing model; preserve order if required without breaking collaboration, undo, clipboard or editing.
- [ ] Handle missing/duplicate starts and unsupported data explicitly, with clear errors or documented repair; avoid silent data loss.
- [ ] Decide whether imported ID should be retained as source metadata separately from fresh export ID; verify new revisions and top10 behavior. Investigate locked flags only for interoperability, not feature parity.
- [ ] Add binary regression tests and validate exported fixtures in Classic and Smibu. Legacy Across/LEB and replay features are out of scope unless needed to fix ordinary LEV compatibility.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
