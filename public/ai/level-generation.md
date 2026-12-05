# Level generation

Shared format, geometry rules and response contract: https://beareditor.com/llms.txt

## Learn from actual levels

Use https://beareditor.com/ai/references.md to find relevant or contrasting examples. Inspect a few previews for silhouettes, scale and complementary terrain; read their JSON for exact coordinates and object relationships. Prefer a supplied reference when present. Use the embedded Warm Up example when external retrieval is unavailable; do not repeatedly retry or report retrieval failures in the level output.

Adapt coherent local arrangements (adjacent edges, complementary polygons, approaches and objects together). Preserve their relative scale unless the brief calls for a change. Develop a distinct composition rather than copying an entire internal. Vary topology, dimensions and terrain detail as appropriate to the brief. A boundary, interior polygons, islands, hangs or loops are options, not required ingredients. Add objects deliberately; honor requested counts and placement.

Examples to explore: Flat Track (2), Islands in the Sky (12), Loop-de-Loop (14), Hangman (21), Animal Farm (31), Zig-Zag (33), Hang Tight (52), Hooked (53). Learn from the coordinates rather than inventing jump limits or relying on real-world motorcycle intuition.

## Terrain vocabulary

- Run-up: riding surface before a climb, jump or corner.
- Interior polygon: separate terrain inside the boundary; an island is a relatively small isolated riding surface.
- Hang: narrow terrain supporting the driving wheel while the rider and other wheel hang below.
- Loop: terrain shaped around a curved or angular turn.

## Grass

Grass polygons are decorative and have no collision. Add grass along chosen floor edges. Keep the ground polygon and output grass separately with `"grass": true`.

Use one grass polygon per continuous stretch of floor. Skip edges steeper than about 61° in the default graphics pack. Offset each edge about a third of a unit into ground, perpendicular to the edge. Join adjacent offset lines where they meet. Inset only the two ends of the stretch and list the joined points in order.

Grass follows the listed points. Make the closing edge from last vertex to first the longest and the one with the largest difference in X. If needed, split at a shared point without insetting that join. For a straight stretch, place a midpoint slightly deeper in ground to form a thin triangle.

## Other references

For a requested Elma Online level, use the read-only endpoint https://beareditor.com/api/levels/elma-online/<id> (replace <id> with the numeric level ID). Its response contains selection, start and previewUrl. Use start as pasteStart when reproducing geometry. Existing internal API routes remain supported, but prefer the static catalogue for internal references.

A preview or topology check is not a test ride. Do not include gameplay assessments or retrieval/validation reports in generated level output. Follow the output contract in llms.txt.
