# Audit Classic picture, texture, grass and LGR rendering parity

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/render, app/components/lgr-assets*, app/editor/edit-mode/scene, app/editor/play-mode/scene.

### Investigation
Prior layering fixes exist; PR #71 already addresses grass as a level and placement texture, and #72 addresses LGR startup. Avoid duplicating those changes.

- [ ] Compare Classic rendering and LGRFILE/SPRITE/PICLIST/GYURU code with Bear render and Smibu Rendering.
- [ ] Build reference scenes for equal and unequal depths, picture vs masked texture order, object/rider layering, all clipping modes and texture world alignment.
- [ ] Verify nested polygon ground/sky fills, grass slope selection, segment seams and grass clipping; verify all nine apple animation variants.
- [ ] Test default and custom LGRs: transparency modes, palette, mask dimensions, sprite anchors, case sensitivity, missing assets and fallback behavior; verify sky/ground selection after #71.
- [ ] Capture screenshots in Classic, Smibu and Bear at matched viewport/scale; allow intentional editor overlays and modern visual improvements.
- [ ] Fix confirmed semantic differences with fixture/screenshot tests; keep startup performance work and physics out of scope.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
