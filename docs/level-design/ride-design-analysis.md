# Internal level design: qualitative geometry and gameplay review

Reviewed all 54 recovered JSON files at commit d576c2c17f4c0cfa49125fa486b9321df70e77b8. Collision contours, start, flower, apple positions and gravity values were inspected in normalized coordinates. Large contours were subsampled for inspection in some cases; exact source JSON remains in internals/. This is a static interpretation of geometry, not a replay analysis. Descriptions of likely riding roles are hypotheses; actual routes, shortcuts, difficulty and finishability require playtesting. Some original levels contain decorative collision geometry and some features have no obvious riding role. Do not infer that every original polygon is functional.

## Findings

- Geometry is often a system of complementary surfaces, rather than independent shapes. The negative space and transitions between contours matter.
- Continuous boundary-only tracks (1, 2, 5), dominant folded boundaries (17, 29, 35), single intricate structures (40), gravity systems (11, 20, 46), repeated platforms (15, 54), and artwork (18, 31, 43, 48) represent different design approaches, not interchangeable templates.
- Start and flower can be near each other while apples enforce an excursion (1, 22, 40); some complex levels have no apples (10, 29, 34). A large canvas can contain a narrow localized riding footprint (52, 49).
- Complexity is often concentrated in one contour, in complementary pairs, or in a coherent visual motif. Polygon count and vertex count are poor proxies for riding complexity. Do not target either.
- Geometry near the intended route should enable or constrain an actual maneuver. Remote terrain can intentionally frame artwork or form optional routes; otherwise it is likely filler.
- The recent generated Horseshoe failed to supply an approach over its dominant obstacle or adequate passage underneath. Continental Drift added disconnected decorative-looking shapes and an ordinary apple without an established approach. Both illustrate why visual and numerical targets must be subordinate to ride design.

## Level-by-level observations

### 1. Warm Up

A shallow continuous floor; start between the left flower and far-right apple. The apple creates an out-and-back ride; no islands needed.

### 2. Flat Track

Right-to-left continuous floor with small irregular bumps and a rising finish. Zero apples; terrain supplies the challenge.

### 3. Twin Peaks

A low starting shelf on the right, thin intermediate surfaces and two separated apple locations; finish lies between them. A collection route rather than a simple exit.

### 4. Over and Under

Long stepped lower boundary and complementary internal strips; upper/lower approaches and a return toward the starting side.

### 5. Uphill Battle

One very wide contour, no apples; slopes and a substantial ascent define the ride. Large extent does not imply many polygons.

### 6. Long Haul

A cluster of interrelated upper and lower strips above a long base, with apples at several elevations and a low-left finish. The strips are arranged in tiers rather than uniformly scattered.

### 7. Hi-Flyer

A large bowl, high left ledge and a single overhead strip; apples above the bowl and ledge suggest momentum and elevation as the challenge.

### 8. Tag

One long thin horizontal divider within a shaped enclosure, with apples on different sides/elevations and a flower in a narrow bottom pocket. Divider changes access.

### 9. Tunnel Terror

An intricate boundary and nearby thin contours form layered narrow spaces; apples span both ends and a lower compartment.

### 10. Steppes

One elaborate thin stepped structure and a complementary enclosing floor; start and flower close together, zero apples. Geometry rather than collectibles defines the challenge.

### 11. Gravity Ride

A compact group of tracks within a large rectangular boundary. Up/right/down gravity apples and wall-like surfaces make gravity central, not incidental.

### 12. Islands in the Sky

Small angular islands form two related groups; start near center, apple far left, flower far right. The apple requires visiting the opposite side.

### 13. Hill Legend

A compound elevated strip, rising boundary features and a few small obstacles; an apple left of the start and a lower-right flower suggest a route across elevations.

### 14. Loop-de-Loop

A curved ring-like obstacle paired with a matching floor depression, plus small nearby features. The loop has a geometric partner rather than being an isolated ornament.

### 15. Serpents Tale

Repeated narrow quadrilateral platforms organized into rows, entry structure and distinctive lower floor; apples spread across the rows. Repetition is a coherent system.

### 16. New Wave

A long undulating upper strip and complementary lower shapes, with shelves and apple locations in the central and lower regions. Multiple related riding zones.

### 17. Labyrinth

A 134-vertex enclosing contour carries most of the route structure; just two internal polygons. Apples distributed along distinct lobes and passage regions.

### 18. Spiral

A spiral-shaped void integrated into the boundary, an apple near its center, and a start/flower pair on a separate left structure. Letter-shaped contours are an intentional visual exception to purely functional terrain.

### 19. Turnaround

A folded, irregular enclosing contour and a small set of complementary internal surfaces; no apples, with start and flower in different parts of the folded space.

### 20. Upside Down

Large nested/compound contours define several connected spatial regions. Multiple gravity changes are integral to the route; distinguish the receiving surface after each switch.

### 21. Hangman

A long elevated bent platform and several lower sloped surfaces; three apples are concentrated along the lower sequence rather than distributed throughout the whole bounding box.

### 22. Slalom

A thin complex serpentine internal contour alongside a complementary boundary; start and finish near one another, with apples in lower regions. The course is in the space between contours.

### 23. Quick Round

One dominant folded internal structure and surrounding boundary; apples at left and central locations, with killers restricting approaches.

### 24. Ramp Frenzy

A large irregular floor and long ramp structures plus a smaller lower cluster; one apple and distant finish. Different riding zones can have different scale.

### 25. Precarious

Tall bent shelves and small lower platforms in a compact arrangement; upper and lower apple objectives. Small features are related through approach and landing geometry.

### 26. Circuitous

A detailed enclosing contour and interlocking mid-level structures; one apple far left, start and finish on right at different elevations. The geometry encourages a circuit rather than direct descent.

### 27. Shelf Life

A highly shaped boundary and a few small shelves around its lower region. Apples distributed across several distinct pockets, not one per polygon.

### 28. Bounce Back

A dominant branching internal strip, complementary nearby strips, and lower landing surfaces. Apple positions cluster around the connected riding structure.

### 29. Headbanger

A narrow folded descending passage with several long internal contours following its direction. Zero apples; the corridor itself is the course.

### 30. Pipe

A major bent pipe-like contour, nearby curved pieces and small details form a recognizable linked structure. Start, apples and flower concentrated near that structure.

### 31. Animal Farm

Recognizable animal silhouettes, nested details and a lower connecting contour; apples across the figures and separate regions. Artwork supplies a visual concept and collection targets; not every tiny contour is a riding surface.

### 32. Steep Corner

A complex enclosing slope, small curved structures, detailed localized geometry and numerous killers. The hazards and contours constrain selected routes.

### 33. Zig-Zag

A zigzag boundary and three large related internal structures; apples in widely separated portions. Repeated angular turns create a consistent riding language.

### 34. Bumpy Journey

A dominant complex lower structure and numerous thin/detail contours. No apples despite 605 vertices; complexity is not a collectible count.

### 35. Labyrinth Pro

A 250-vertex outer contour and three long internal contours; apples span distant passage regions. Large complexity is concentrated in the route boundary.

### 36. Fruit in the Den

A deep irregular boundary creates numerous pockets and two small internal shelves; apples across distinct elevations and pockets, not proportional to polygon count.

### 37. Jaws

Repeated tooth-like shelves in a major connected contour, opposing boundary and one other structure; apples along the left-side openings and elsewhere. Shape repetition and object objectives reinforce one another.

### 38. Curvaceous

A group of curved ramps and troughs inside a plain enclosure. Apples and finish concentrate around the curves; local relationships matter more than surrounding empty sky.

### 39. Haircut

A large nested visual outline and curved lower strip with many small details, densely clustered apples and killers. The collection/hazard cluster is a specific concept, not a generic placement rule.

### 40. Double Trouble

One intricate internal structure inside a shaped outer boundary, with start and finish close and apples low down. Detailed geometry supports an excursion rather than direct finish.

### 41. Framework

Interrelated large angular outlines with small features in and around their gaps. Two apples close to one another; the overall framework dominates.

### 42. Enduro

An irregular enclosing route and curved lower structure, with three apples at separated elevations/locations. Terrain progression is more important than object count.

### 43. Hehe

A very large multi-region composition with complementary stepped structures and deliberate lettering/details. Three apples concentrated in the lower region despite 20 polygons.

### 44. Freefall

A very large enclosure with a long descent and sweeping lower arc; small triangles and other contours arranged along the descent and return regions. One apple, start and flower near top-left.

### 45. Sink

Long descending paired contours and smaller localized structures toward a deep bottom region. Three apples distributed along the descent and near the finish.

### 46. Bowling

Large interconnected regions, gravity changes, repeated small details and concentrated apple groups. High vertex count includes artwork/detail, not just traversable route complexity.

### 47. Enigma

A small collection of strips at different heights and a shaped enclosing floor; one apple and elevated flower. Killers and access to the finish shape the challenge.

### 48. Downhill

Many small contours and closely paired outlines concentrated in a long vertical progression, with lettering/details in lower regions. Only four apples despite 87 polygons.

### 49. What the Heck

A compact central cluster of spokes and curved receiving surfaces inside a very wide boundary, with apples concentrated in the cluster. Some distant contours have no obvious role from static inspection.

### 50. Expert System

A complex enclosing contour with narrow pockets and a few strategically adjacent internal shelves; ten apples across different branches and elevations.

### 51. Tricks Abound

A compact irregular boundary with several small angular bent strips and wedges; apples in separated technical regions. The shapes form a coherent family of maneuvers.

### 52. Hang Tight

A long thin lower track and a small nearby group, all concentrated in a narrow band of a much larger enclosure. The actual riding footprint is not the canvas size.

### 53. Hooked

A nested ring and small angular hooked structures inside it, with apples distributed within the cluster. Nested space creates a distinct local architecture.

### 54. Apple Harvest

A dense field of small triangular islands and 28 apples, with a contrasting larger triangle and sloping boundary. The collection field itself is the concept; repetition and many apples are appropriate here.

## Recommended generation method

Start from an experience and a coherent spatial premise. Sketch the actual supporting surfaces and directional transitions with gravity states. Construct the primary terrain, then complementary terrain where it changes the route or strengthens a deliberate visual composition. Place only purposeful objectives. Inspect the final geometry at motorcycle scale, trace a plausible route, remove filler, and revise unsupported moves. Test with an actual compatible simulator when available. Across generations evaluate architecture, route experience and scale without enforcing numerical distribution quotas.
