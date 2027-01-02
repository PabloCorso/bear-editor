# Changelog

All notable changes to this project will be documented in this file.

## 2027-01-02

- Preview in-game graphics from Display options or Shift + I without changing editor display or layer preferences ([#156](https://github.com/PabloCorso/bear-editor/issues/156)) @Tarogato.

- Continue existing pipes by snapping to their ends and automatically merge overlapping polygons with Pipe and Brush ([#131](https://github.com/PabloCorso/bear-editor/issues/131)) @iCS.
- Reset picture, texture and color placement settings to the active LGR defaults without changing placed artwork ([#145](https://github.com/PabloCorso/bear-editor/issues/145)) @Tarogato.
- Use consistent arrow steppers for numeric inputs in editor toolbars and settings ([#216](https://github.com/PabloCorso/bear-editor/pull/216)).
- Duplicate selections by one grid unit when Snap to grid is enabled ([#119](https://github.com/PabloCorso/bear-editor/issues/119)).
- Move the grid with Ctrl/Cmd + right- or middle-drag, align it to a selection, or reset its origin ([#115](https://github.com/PabloCorso/bear-editor/issues/115)).
- Smooth or simplify selected polygon vertices from Transform, and mirror selections with M or Shift + M ([#114](https://github.com/PabloCorso/bear-editor/issues/114)).
- Select the picture above or behind in stacking order using the Select menu or Alt/Option + brackets ([#126](https://github.com/PabloCorso/bear-editor/issues/126)) @Tarogato @Leek.
- Match Classic object layering in the editor and improve custom LGR apple animation and grass rendering in play mode ([#107](https://github.com/PabloCorso/bear-editor/issues/107)).
- Keep the active polygon tool when opening or closing the polygon tools menu ([#209](https://github.com/PabloCorso/bear-editor/pull/209)).
- Add QuickGrass and Clear grass shortcuts, and apply AutoGrass to a single continuous surface with Ctrl/Cmd + Click ([#192](https://github.com/PabloCorso/bear-editor/issues/192), [#194](https://github.com/PabloCorso/bear-editor/issues/194)) @Sla.
- Fix flickering lines along textured grass while zooming and panning.
- Choose whether pictures and textures are selected by their default bounds, rectangular border or top-left point ([#207](https://github.com/PabloCorso/bear-editor/pull/207)).
- Match Classic playtesting behavior for simultaneous flower and killer contacts and finish-time precision ([#105](https://github.com/PabloCorso/bear-editor/issues/105)).
- Improve level opening and folder permission handling, with clearer errors and a reconnect option in Settings ([#196](https://github.com/PabloCorso/bear-editor/issues/196)) @Sla.
- Improve editor responsiveness and playtest frame pacing, and speed up in-session restarts ([#191](https://github.com/PabloCorso/bear-editor/issues/191)) @Sla.
- Add an optional playtesting setting to show collected apples at reduced opacity ([#189](https://github.com/PabloCorso/bear-editor/issues/189)) @Sla.
- Resize and rotate the last placed shape directly in the Shapes tool without changing the saved shape or switching tools ([#198](https://github.com/PabloCorso/bear-editor/issues/198)) @Sla.
- Pan the canvas by holding and dragging the middle mouse button without switching tools ([#190](https://github.com/PabloCorso/bear-editor/issues/190)) @Sla.
- Draw ellipses from their center, choose a placement anchor per shape, and simplify Shapes ([#175](https://github.com/PabloCorso/bear-editor/issues/175)) @Sla.
- Show Shapes in a responsive grid, resize custom shapes containing objects and pictures, and simplify editing and deleting saved shapes.
- Improve performance and prevent mobile crashes when placing complex custom shapes; render fully textured grass previews and large grass polygons using reusable GPU sprite batches.

## 2026-12-26

- Rename Replace to Convert to and improve artwork selection, live previews and texture mask preservation ([#141](https://github.com/PabloCorso/bear-editor/issues/141)) @Tarogato @insguy.
- Alternate multiple pictures, textures and colors in Line and Draw modes, with an option to reverse their stacking order ([#158](https://github.com/PabloCorso/bear-editor/issues/158)) @Tarogato.
- Support legacy ground/sky rendering for hidden passages in play mode, with an experimental Bug line tool and polygon order controls in the editor ([#88](https://github.com/PabloCorso/bear-editor/pull/88)).
- Prevent accidental browser text selection and image dragging in editor controls while preserving editable fields and copy/paste ([#179](https://github.com/PabloCorso/bear-editor/pull/179)).
- Use H for Shapes, Shift+H for Hand and L for Level properties.
- Set artwork placement anchors using 1–5.
- Open topology check with Shift+C ([#173](https://github.com/PabloCorso/bear-editor/issues/173)) @Sla.
- Group image import and export under Images and add an AI guide for tracing images into polygons.
- Open the previous or next level in the configured folder using Page Up and Page Down ([#118](https://github.com/PabloCorso/bear-editor/issues/118)) @Sla.
- Add U, D, I and E shortcuts for polygon Boolean tools and apply them directly to two selected polygons ([#111](https://github.com/PabloCorso/bear-editor/issues/111)).
- Keep collaboration rooms open without an inactivity timeout; ended room names can be reused ([#142](https://github.com/PabloCorso/bear-editor/issues/142)) @Tarogato.
- Fix reversed Up and Down arrow-key movement for selections ([#176](https://github.com/PabloCorso/bear-editor/issues/176)) @Sla.
- Use O to return to the last used object tool; Space cycles Apple, Killer and Flower ([#154](https://github.com/PabloCorso/bear-editor/issues/154)) @insguy.
- Alt-click a polygon edge or vertex to select the polygon and its contents; Shift-click picks objects behind images ([#174](https://github.com/PabloCorso/bear-editor/issues/174)) @Sla.
- Add Single, Line and Draw modes for pictures, textures and colors, with adjustable spacing and offset for strokes.
- Choose the center or a corner as the artwork placement anchor ([#113](https://github.com/PabloCorso/bear-editor/issues/113)) @Tarogato.
- Fill whole polygons or areas defined by selected vertices, with automatic clipping and independent spill controls.
- Improve texture and color fill efficiency with fewer masks and faster previews ([#130](https://github.com/PabloCorso/bear-editor/issues/130)) @Tarogato.
- Add Grass mode for textures and colors with adjustable height, end inset and distance.
- Simplify the active tool information bar and show toggle states more clearly.

## 2026-12-19

- Preview new pictures, textures, colors and objects with their actual appearance, layering, clipping and visibility settings. Dim multiplayer previews without blending artwork.

- Group consecutive distance or clipping changes to the same selection into a single undo step in standalone editing.

- Match Classic polygon intersection checks and preserve winding when exporting touching polygons.

- Hide missing LGR assets in pickers by default, sort extended catalogs independently, and use the first available picture, texture and apple as tool icons ([#146](https://github.com/PabloCorso/bear-editor/issues/146)) @Tarogato.
- Fix missed right-clicks when editing vertices with rapid left and right clicks ([#153](https://github.com/PabloCorso/bear-editor/issues/153)) @insguy.
- Sort extended LGR textures alphabetically while keeping grass last in classic texture catalogs ([#140](https://github.com/PabloCorso/bear-editor/issues/140)) @Tarogato.
- Allow selecting and moving clipped pictures by their bounds ([#125](https://github.com/PabloCorso/bear-editor/issues/125)) @Tarogato.
- Fix starting play mode while holding Right Shift as a riding control, including turn and throttle together ([#152](https://github.com/PabloCorso/bear-editor/issues/152)) @insguy.
- Preserve the selection when right-clicking or long-pressing outside it ([#157](https://github.com/PabloCorso/bear-editor/issues/157)) @Tarogato.
- Add Layers to hide and lock elements by type or picture distance, with quick isolation and persistent selection filtering @Tarogato.
- Fix grid size input losing focus in Canvas options ([#136](https://github.com/PabloCorso/bear-editor/issues/136)) @Tarogato.

- Toggle bounds and outlines with B without changing selection or visibility preferences; Brush and Draw now use Shift + B and Shift + D ([#165](https://github.com/PabloCorso/bear-editor/issues/165)) @Tarogato.

- Simplify and reorganize the Shortcuts dialog, and fix Ctrl/Cmd + Shift + Z for redo.
- Inline distance and clipping controls for pictures, textures and colors @Tarogato.
- Add brake and Escape aliases and configurable play mode shortcuts @insguy.
- Filter selections by object, picture, texture and color subtype, with asset previews.
- Import internal and Elma Online levels directly from the main menu and improve shared level links.
- Support extended LGR assets and warn when a custom LGR is missing.
- Use Leek's corrected default LGR and allow grass as a regular texture or as ground and sky.
- Fix polygon winding compatibility with Elasto Mania.
- Improve the mobile header toolbar and prevent zooming when focusing inputs.
- Move level details into Level properties and improve the visibility icon.
- Add better error pages with recovery actions.
- Automatically publish desktop updates and show available updates on macOS.

## 2026-12-12

- Improve canvas navigation with right-drag panning, configurable scroll behavior and zoom speed, and continuous arrow-key panning @Tarogato @Insguy.
- Load level graphics up to 53% sooner on cold starts in benchmarks.
- Add live multiplayer editing (beta).
- Swap in-game objects for helmet avatars @Tarogato.
- Show Join room on invites @Insguy.
- New pictures at the same depth go behind existing ones @Tarogato.
- Show all five bounds by default, including texture bounds suggested by @Tarogato.
- Show grass textures by default @Tarogato.

## 2026-11-14

- Unify Picture, Texture and Color tools with Place / Fill modes and shared LGR pickers.
- Fill polygons with adaptive masked textures or repeated ordinary picture/color tiles, with hover previews.
- Replace selection anchors with objects, pictures, textures, color tiles or copied groups.
- Convert selected LGR pictures into editable polygon silhouettes, optionally filled with texture.

## 2026-11-07

- Image to polygon support via AI prompts library @ofta

## 2026-10-31

- Add a configurable canvas grid and snap to grid under Level options → Grid. Hold Alt for free placement and movement.
- Select by edge enclosed by selected vertices instead of selection the whole polygon @Infe.
- Move selections with the arrow keys; hold Shift for larger steps.
- Deselect with modifier + click @finman.
- Add smooth tool.
- Add boolean polygon tools: union, difference, intersection, and exclusive.
- Add precise measurements to Resize & Rotate
- Improve topology checks, issue navigation and repair previews
- Add level properties dialog with statistics and saved times
- Add picture/texture preferences for selection and bounds visibility.
- Add Text tool.
- Add built-in shapes.
- Import image.
- Improve history and undo/redo functionality.
- Add play mode rewind and save captured ride positions as test starts.
- Add reusable custom polygon shapes.
- Add picture selection preferences for outline or rectangle boundaries, interior/border/anchor clicks, and anchor-based area selection.
- Add freehand Lasso alongside Marquee in the Select tool menu.
- Add Frame, Draw and Brush tools.
- Add session test starts and pick one when entering play mode.
- Add tool settings and reset.
- Add PNG export.
- Add skew and improve selection mirroring.

## 2026-10-24

- Add Cut & Connect with live terrain previews and adjustable width (C).
- Add LGR folder support.
- Update toolbars interaction, close panel after selection to reduce clutter.
- Add fancy boosted Default.lgr by default and color pictures tool.
- Refine pictures/textures/colors tools.
- Add a saved preference to check topology after saving, enabled by default. Issues open the existing panel without blocking the save.
- Add Shapes with ellipse, rectangle, star, and reusable custom polygon shapes.
- Add Import image… for session reference images with move, resize, rotate, opacity, lock, and visibility controls.
- Expand topology checks with EOL limits, exact issue markers and navigation, object and LGR diagnostics, size guides, and undoable repair previews.
- Improve auto grass corners logic.
- Add pipe tool.
- Add mirror selection.
- Add previous/next lev in folder.
- Add default level title setting.
- Improve vertex tool and auto grass visuals and guidance.
- Add resize & rotate selection.
- Improve choose lev folder setting.

## 2026-04-06

- Add picture properties for distance and clipping.
- Add custom LGR support in level properties.
- Show boundary outlines when enabled above pictures and textures for better visibility.

## 2026-17-05

- @Labs reported that the invisible grass in the sky was confusing, so now polygon lines are visible by default to make it clearer. Split grass and ground bounds into separate visibility options.
- Simplified preference settings.

## 2026-15-05

- Migrated editor and play mode from Canvas 2D to WebGL to improve performance drastically on big levels or levels with many pictures.
- Grass rendering improvements.
- Add zoom textures setting.

## 2026-01-04

- Add mobile play mode.
- Add setting to change from Internal or SLE vertex creation style, thanks to `@Andry` for the feedback.

## 2026-29-03

- Add base play mode, thanks to `@amarshalov` for sharing elma core for web code from hide editor.
- Add base topology checks.

## 2026-03-21

- Use clipboard so that can copy/paste works cross tabs.
- Change default level including Smibu and Internal editor defaults.

## 2026-03-10

- Align vertex creation with Internal Level Editor.
- Keep Smibu Level Editor vertex creation style from edges behind mod+click.
- Add copy/paste and erase options from the select tool.
- Improve toolbars positioning and responsiveness on mobile.

## 2026-03-09

- Add "always show all vertices" kind of option `@roope`
- Improved vertex tool icons.
  - "took 10 seconds to figure out grass vertex tool" `@roope`

- Add basic texture and visibility options.
- Add visual cues for when the click for selecting things.
- Undo state can get out of sync with objects and overlay render.

## 2026-03-03

- Improve zoom controls and add pinch/touchpad zooming.
- Add selection and zoom gestures on mobile.

## 2026-02-08

- Feedback from @Isty. Remove apple gravity shortcut which conflict with select tool on S (gravity down).
- Edit apple properties on right click.
- Add grass variant to vertex tool (G shortcut).

## 2025-12-11

- Improved LGR support and added picture tool (only default distance and clipping for now).
- Update toolbars positioning, controls are back to the left side.
- Added base undo/redo feature.
- Added hand tool for panning the view.

## 2025-12-01

- Updated on feedback from `@insguy`:
  - Instead of canceling add polygon on changing tool, add it.
  - Not clear save and save as do same thing for me (just download lev) - clarified in UI (Chrome only supports file pickers).
  - Increased zoom out/in steps to reduce number of clicks.
  - Changed P (Polygon) to V (Vertex) V is more intuitive and easier to reach.
- Add default LGR support for current kuski, apples, killers and exit objects drawings.

## 2025-11-27

- First Battle by `@insguy` using the level editor: https://elma.online/battles/209393
- Fixed vertex being truncated on download, making close vertices end up with the same coordinates causing internal errors.
- Thanks to `@Markku` for identifying and reporting this issue.

## 2025-11-26

- File session now tracks file handles using [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API)
- Supports save/save-as via the picker with permission checks, and falls back to download when pickers are unavailable.
- Save flow now requests write permission and gracefully falls back to download when saving to disk is blocked.
- Canvas resizing is now batched and preserves the bitmap to avoid flicker while keeping the view fitted to the container.
- Chat/OpenAI toggle controls are hidden to declutter the editor UI when the feature is not in use.

## 2025-11-25

- Hid the chat button for now to declutter the editor UI.
- Updated the file session flow to align picker prompts and save handling.

## 2025-11-24

- Renamed a few editor pieces for consistency and merged AI tool work from PR #1.
- Applied a handful of polish fixes around layout and interactions.

## 2025-08-21

- Initial tests with AI assistant integration for level editing. Here is a horse made with AI:
  ![AI Horse](./docs/ai-horse.png)

## 2025-08-03

- ToolRegistry introduced for polygon, selection, and object tools.
- Built-in levels dialog with search/filter and classic desktop-focused sidebar layout.
- Large EditorEngine refactor for utility-driven event handling, camera ops, and rendering.
- Removed mobile support until the editor is more mature as it adds too much complexity at the moment.

## 2025-08-02

- Finished polygon-on-click behavior using vertex proximity
- Download and import level support.
- Hand tool with keyboard/mouse/touch panning.

- Camera panning corrected, sprite positioning tweaked, and selection deletion enabled.
- Sidebar enhanced with shortcuts, search, and better tool display; improved camera/selection handling.
- Debug mode in EditorEngine for polygon orientation, with clearer sidebar title.

## 2025-08-01

- Base level editor scaffolded (create-react-router initial commit plus core editor setup).
