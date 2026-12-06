# Local scale and spacing analysis

Dataset: all 54 recovered internal level JSON files. Grass and pictures excluded. Ground contours identified by odd containment depth (first vertex point-in-polygon test). For each such contour, size is the larger of its axis-aligned bounding-box dimensions. Nearest-contour distance is the minimum vertex-to-segment distance in both directions to any other collision contour, assuming non-crossing edges; includes enclosing and nested contours, so it is not necessarily a traversable gap. Apple distance is center-to-nearest-collision-edge distance. Quantiles use sorted values at floor((n-1)*p). Counts and quantiles are pooled within each group of 18 levels, not per-level averages.

| Internals | Ground contours | Size Q1 / median / Q3 | Nearest contour Q1 / median / Q3 | Apples | Apple distance Q1 / median / Q3 |
|---|---:|---|---|---:|---|
| 1–18 | 87 | 4.20 / 5.96 / 12.72 | 1.97 / 2.59 / 2.92 | 48 | 0.77 / 1.49 / 2.42 |
| 19–36 | 113 | 3.72 / 9.97 / 20.68 | 0.47 / 1.69 / 2.57 | 68 | 0.60 / 0.84 / 1.23 |
| 37–54 | 223 | 3.20 / 6.60 / 15.45 | 0.21 / 0.94 / 2.41 | 133 | 0.67 / 0.88 / 1.14 |

All distances in world units. 423 internal ground contours and 249 apples measured. Very small distances may describe decorative collision details or nested features rather than usable passages. No physics or route simulation was performed. The guide's suggested local 2–4 unit ordinary separations are design heuristics, not measured traversable clearances. Overall level dimensions were deliberately removed as a generation starting point. No unit conversion change is implied by this analysis.
