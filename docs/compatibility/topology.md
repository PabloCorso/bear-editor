# Align topology validation with Classic and modern EOL

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/helpers/level-topology.ts, level-limits.ts, polygon-helpers.ts, topology-repair.ts.

### Observed in Bear
- Classic ED_CHECK.CPP rejects a left-wheel start center inside ground; Bear checks edge coincidence and head clearance but not that explicit containment rule.
- Some non-finite positions are skipped; establish whether they can reach serialization.
- Classic checks 5,000 total vertices, Bear targets modern EOL limits (20,000 vertices). Do not lower modern limits globally.
- Bear normalizes winding even for invalid geometry; Smibu preserves invalid winding.

### Investigation and acceptance
- [ ] Compare Classic ED_CHECK.CPP, TOPOL.CPP, GYURU.CPP, modern EOL and Smibu validation: polygon/object/graphic caps, exact boundary thresholds, grass inclusion, zero-area/short/duplicate edges, intersections including shared endpoints, start clearance, object bounds and texture bounds.
- [ ] Add fixtures for a start fully inside solid ground, grass-only geometry, nested/concave rings, NaN/Infinity, touching and crossing polygons, and limit boundary values.
- [ ] Verify whether a Classic-only warning is appropriate versus an EOL-blocking error; retain current EOL support and avoid false positives for valid advanced levels.
- [ ] Verify correct topology header flags on export, including incomplete validation; avoid automatically mutating invalid geometry unless required and documented.
- [ ] Add tests and verify topology panel and exported LEV in actual game. Keep general serializer changes in the format PR.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
