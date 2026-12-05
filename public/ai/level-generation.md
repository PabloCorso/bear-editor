# Level design — progressive construction

Shared format, geometry rules and final response: https://beareditor.com/llms.txt

## Change the process, not the recipe

Design like someone working in the editor. The finished level should emerge from a series of local spatial decisions, not a complete route plan followed by a single JSON dump. Do not start by outlining a large empty arena, distributing obstacles, or assigning an apple to every platform. Do not default to a left-to-right track, staircase, rectangular room, or collection of floating islands. These are valid only when the evolving design calls for them.

For an open brief, explore distinct ideas; select one with an interesting spatial relationship and develop it. Let the chosen source geometry and brief determine scale; avoid defaulting to compact layouts. Returning through earlier terrain, using the same surface in a different direction, shared approaches, asymmetry, and interacting surfaces are possibilities, not mandatory features.

## 1. Study real geometry before drawing

Use the complete reference data included in the prompt or main guide first; no external retrieval is necessary for those. For additional inspiration, open https://beareditor.com/ai/references.md, or retrieve https://beareditor.com/ai/reference-samples.txt for nine actual geometry examples in one text response. If retrieval fails, try https://raw.githubusercontent.com/PabloCorso/bear-editor/main/public/ai/references.md or https://raw.githubusercontent.com/PabloCorso/bear-editor/main/public/ai/reference-samples.txt. Individual files are mirrored at https://raw.githubusercontent.com/PabloCorso/bear-editor/main/public/ai/internals/12.json (replace 12 with the desired internal number and .json with .png for the preview). If raw retrieval fails, try the corresponding GitHub file page, for example https://github.com/PabloCorso/bear-editor/blob/main/public/ai/internals/12.json. Inspect a few contrasting previews rather than always using the same internal levels. Retrieve JSON for the arrangements that actually inspire the new design. The PNG shows composition; the JSON gives exact distances, angles, contours and object positions.

Look at a local relationship: an approach and its destination, two complementary edges, a pocket and its entrance, a turn and the surrounding clearance, or an object and the terrain used to reach it. Study these together. A fragment is a temporary design aid, not necessarily a standalone playable level. Extract local vertices and nearby objects as needed from the full reference; there is no separate fragment catalogue.

Reuse proportions and relationships where useful. Translate, adapt, extend or combine them. Do not arbitrarily stretch a maneuver, or assume a mirrored or rotated arrangement behaves identically under Elma physics. Do not copy an entire internal unchanged unless asked. For an open brief, begin with a complete internal as the initial draft, preserving its start, object placements and terrain relationships initially. Do not use a tiny fragment as a substitute for a coherent design. Preserve enough source detail to learn from the design, then make substantial original changes. If retrieval is unavailable, continue with the reference already in context; do not claim to have inspected other levels.

## 2. Work on a real mutable draft

When execution tools are available, use a data structure or file holding the evolving vertices, objects and temporary construction geometry. Give yourself operations such as add/move/delete vertex, add/remove polygon, move object and replace a local edge. These are local operations in your own code, not Bear Editor API endpoints. Preserve the draft between operations. A sketch or open chain may be useful before converting it into closed polygons.

Begin with a complete reference level to mutate unless the designer explicitly asks to build from scratch. Do not draw an arbitrary enclosing rectangle first. Pick its local scale from actual reference coordinates and the bike dimensions in llms.txt. Use a provisional sky enclosure only if needed to view the draft correctly; treat it as disposable.

## 3. Iterate in small spatial edits

Repeat this loop until the design feels complete for the brief. Do not decide the full layout upfront.

- **Observe:** inspect the current draft and identify an existing edge, pocket, surface or junction worth developing.
- **Propose:** consider a few local continuations or revisions. Where might the bike come from, go next, or return? Compare uncertain arrangements with actual reference geometry instead of inventing jump distances.
- **Edit:** implement one coherent local change in the working data. This might be a new surface, a change to an existing edge, a repositioned island, an opening, a removed obstacle, or an apple and its surrounding geometry designed together.
- **Inspect:** render the changed draft when tools permit and actually examine the result. Use equal axis scale, inspect the local region at a useful zoom and periodically inspect the whole draft. Check spatial continuity, awkward gaps, silhouettes, and the relationship to previous geometry. A render is evidence of shape and placement, not physics.
- **Revise:** if the arrangement looks weak, visually incoherent, repetitive or unsupported by reference scale, alter or discard it before extending. Revisit prior edits when a later idea improves them. Keep actual revisions in the same working draft.

Execute multiple real edit/inspect cycles for a nontrivial new level; do not generate the final geometry first and then replay cosmetic steps. Do not impose a fixed number of stages, polygons, apples or maneuvers. Stop when the brief is satisfied. With limited tools, maintain intermediate coordinate drafts and revise them before assembling the final JSON; never fabricate tool use.

## 4. Let objects and the boundary emerge

An apple is a reason to ride somewhere, turn around or choose a route, not decoration. Add it alongside the local arrangement that gives it a purpose, or omit it if the design does not benefit from it. Avoid sprinkling apples at equal intervals or adding a killer simply to increase difficulty. Respect explicitly requested objects and counts.

Consider how required destinations relate to approaches, departures and return routes, including the flower. Reuse an existing section when it improves the level, without imposing a bias toward small levels. Refine the starting area and finish together with their surrounding terrain.

The outer sky boundary should follow the developing composition, with intentional room around riding surfaces. Modify it as needed or close it at the end. Avoid an arbitrary oversized frame, redundant vertices, and unintended pockets. Remember outside all polygons is ground and nesting alternates sky and ground; do not accidentally turn a riding area into solid ground.

## 5. Finalize the same draft

Inspect the final overall silhouette and local junctions. Remove geometry and objects that serve no purpose. Independent polygons and gaps are ordinary design elements, not broken terrain. Inspect contours at useful zoom; preserve intentional curves, sharp edges and local detail rather than simplifying everything into primitive shapes. Choose a title based on the actual composition, not separation of polygons. Compute polygon parity and nearest-edge clearance for the start and every required object, using code when available. Check topology, nesting and coordinate limits. Preserve a usable departure from the starting area; static clearance alone does not establish that the bike can exit. Fix failures before output. Compare uncertain local arrangements with actual references. If a section cannot be justified geometrically, simplify it or revise it; do not claim that geometric checks establish rideability. Without a physics test, finishability is unknown.

Generate the final preview and measured statistics from the same finalized data that is serialized to JSON. Keep intermediate drawings, reference selection, deliberation and revisions out of the user-facing output unless requested. Follow the final output contract in llms.txt.

## Grass

Grass is optional decoration and does not collide. Add it after collision geometry is settled. Keep it separate with `"grass": true`. For a continuous floor stretch, skip edges steeper than about 61° in the default graphics pack; offset the edges roughly a third of a unit into ground, join neighboring offsets and inset the ends. The closing edge should be longest and have the largest X difference. Split at shared points if needed; a straight stretch can use a slightly deeper midpoint to form a thin triangle.

## Other references

For a requested Elma Online level use https://beareditor.com/api/levels/elma-online/<id> (replace <id> with its numeric ID). The response contains selection, start and previewUrl. Use start as pasteStart when reproducing geometry.
