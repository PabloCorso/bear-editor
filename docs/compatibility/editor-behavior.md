# Audit original editor workflows and missing compatibility features

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/edit-mode, helpers/level-title.ts, helpers/file-session.ts.

### Investigation
Distinguish essential level-authoring behavior from optional legacy UX. Do not copy Classic UI or Smibu features merely for parity.

- [ ] Inventory Classic EDITMENU, EDITTOOL, EDITPLAY, EDITHELP and Smibu editor commands against Bear's actual tools, menus and shortcuts.
- [ ] Verify new-level defaults, object/vertex placement, grass creation, polygon winding, move/duplicate/delete operations, picture depth/clipping defaults, save/test/reload workflows and filename/title constraints.
- [ ] Identify any operations that create valid game content unavailable in Bear; rank each as compatibility defect, useful workflow improvement, or optional legacy feature.
- [ ] Check best-times handling, locked-level behavior, Across/LEB, native replays and local multiplayer only for user value; do not add automatically.
- [ ] Check existing roadmap/changelog and open PRs to avoid duplicates. Produce reproducible examples and implement only closely related, confirmed compatibility gaps; split unrelated features into separate follow-ups.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
