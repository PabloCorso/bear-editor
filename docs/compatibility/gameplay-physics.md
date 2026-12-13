# Benchmark and verify Classic bike physics parity

Status: investigation draft; no runtime changes yet.

Reference: [Elasto Mania Classic](https://github.com/elastomania/elma-classic) (primary), [Smibu Elmanager](https://github.com/Smibu/elmanager) (secondary), modern EOL for current compatibility limits.

Bear areas: app/editor/play-mode/engine/physics, core/constants.ts, game/game-loop.ts.

### Investigation
No physics drift has been measured yet. Classic is the authority; Smibu is a useful independent implementation.

- [ ] Compare initial bike pose, wheel/head geometry, mass/inertia, gravity, acceleration, braking, turning, volt strength/cooldown and fixed timestep with Classic LEPTET.CPP, UTKOZES*.CPP, ADATOK and Smibu Physics.
- [ ] Test wheel collision response, contact normals, shared vertices, steep slopes, narrow pipes, very short edges, nested geometry and non-colliding grass.
- [ ] Establish a deterministic input trace harness with position, angle, velocity and event/time samples. Compare flat track, ramps, turns, braking, volt sequences and challenging internal levels at matched time steps.
- [ ] Compare finish time and pause/restart timing; separate real differences from floating-point tolerances, display interpolation and browser scheduling.
- [ ] Document measured error and fix only verified deviations with tests; do not rewrite the engine without evidence. Native replay support and camera UX are out of scope.

### Completion
Record reference commit IDs, test commands/results and any remaining uncertainties in the PR. Do not mark ready until findings are resolved or explicitly deferred. Remove this working checklist if it has no lasting documentation value.
