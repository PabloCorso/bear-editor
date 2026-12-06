# Internal level research fixtures

All 54 JSON exports recovered unchanged from commit `5edf014316` (`public/ai/internals/`). Files 1–54 correspond to `app/levels/internal-levels.ts` and bundled `QWQUU001.lev`–`QWQUU054.lev`. Exports preserve start, collision and grass polygons, objects and pictures. These are research fixtures outside public assets, not runtime dependencies. Original levels are reference material; use their construction techniques to create original designs.

For collision analysis exclude `grass: true` and pictures, use cyclic edges and even-odd containment. Effective thickness is 2 × absolute area / perimeter, not local thickness. The current AI guide contains curated translated polygon excerpts and descriptive scale references. PNGs are not restored; they remain in the historical commit and can be regenerated from JSON.
