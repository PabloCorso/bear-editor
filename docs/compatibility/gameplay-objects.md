# Verify gameplay object and gravity semantics against Classic

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/play-mode/engine/level.ts, physics/stepper.ts, physics/physics-collision.ts, level-converter.ts.

### Investigation
No gameplay mismatch is yet established; this is a focused investigation, not a claim that the engine is broken.

- [ ] Compare Classic ADATOK, LEPTET, UTKOZES, PLAY and Smibu Physics implementations with Bear play-mode engine.
- [ ] Measure apple/killer/flower collision geometry (bike parts, center/radius, contact thresholds), flower activation, zero-apple levels, multiple flowers, and all four gravity apple directions.
- [ ] Test coincident apples, conflicting gravity apples and simultaneous apple/killer/flower contact, including ordering and event priority; coordinate any required file-order fix with the format PR.
- [ ] Verify object animation and collision independence, restart and rewind reset, and completion/death timing.
- [ ] Create small reproducible LEV fixtures and deterministic input traces. Compare Classic results first, Smibu as secondary reference; record actual vs expected.
- [ ] Fix only evidenced differences; add regression tests. Do not change bike integration or rendering in this PR.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
