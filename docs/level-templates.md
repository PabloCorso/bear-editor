# Bear Templates

Open **Main menu → Templates → New or open template**. To bring in a level or
its selected elements, use **Create from level or selection**. A Bear Template
is a versioned JSON `.bear` file, not a replacement for `.lev`.

## Author

- Draw a block boundary using two points, or create a block with automatic
  bounds. Import a `.lev` to bring in existing geometry.
- Select a block and choose **Edit geometry** to focus its local coordinate
  system in the normal editor. Apply the block to return to the template.
  All other definitions are isolated from the active block while editing.
- Add a connection by choosing both endpoints on the block. The outward
  marker must point away from the block's enclosed air. Edit its direction,
  type, endpoints and outward orientation in the inspector. Connections
  are not Elma objects.
- Configure compatible connection types and template variables in Settings.
  Define text placeholders and conditional geometry in the block inspector.
  Conditional groups use equality against the merged template/instance values.
- **Test block** compiles a standalone temporary level. If there is no
  authored start or flower, compilation tries to place them in free air.
  The source block is unchanged.

## Assemble

Switch to Assemble. Drag a definition from the list onto the canvas, or
use its button to place an instance (also works with touch). Drag an instance
near another compatible opening to snap; the connection graph is retained.
Connected sections move together. Detach an instance to change its rotation
or mirror it. Instance variables override template defaults.

The generator uses the same representation. Add a sequence of steps, choose
allowed block variants for each step, and optionally provide per-step values.
A seed produces deterministic candidate selection. Generation uses bounded
backtracking and leaves an editable assembly.

**Quiz example** opens an original three-definition template with two question
steps and conditional killers. Choose Generator → Generate assembly, then
Playtest or Generate level. The example is a demonstration, not a verified
playable challenge. The template must be saved separately from generated levels.

Generate level opens an independent ordinary editing workspace. The source
template remains in memory and can be returned to using Template. The regular
LEV serializer handles saving, and the explicit Download .lev action downloads
the current generated level.

## Architecture and limitations

Template documents, undo/redo, definition positions, instances, connections,
conditional elements and generation are owned by `app/template-editor`.
A focused block and compiled level use a fresh existing EditorProvider and
the shared EditorWorkspace; the normal EditorStore has no template state.
The authoring/assembly overview uses the existing WebGL world renderer.
The game receives ordinary compiled level data only.

Compilation reconstructs each block's alternating enclosed air contours via
polygon clipping XOR, then unions those air regions within each connected
section. It checks the inward/outward side of each port and rejects a failed
join or existing topology findings. The LEV format and serializer are
unchanged. This models connections between closed air regions that meet at
matching edges; arbitrary open outlines and partial overlapping modules
are not supported. Overlap detection uses conservative transformed bounds.

- Focused geometry editing is isolated, not an in-place multi-block editing
  overlay. The overview retains independent authoring positions. Other blocks
  are not rendered during focus.
- Port edits use two canvas points or numeric endpoints. Snapping is applied
  on release; there is no live snap preview. Quarter-turn rotations and
  horizontal mirrors are supported for geometry; blocks with pictures or
  textures are translation-only because LEV does not encode artwork transforms.
- Text becomes polygon contours using the built-in Quantico font and is
  collision geometry. Placeholder preview is an approximation. Custom fonts,
  arbitrary transformations and guaranteed text placement are not supported.
- The generator creates linear sequences with optional transition or
  turnaround variants; arbitrary branching graph generation is deferred.
  It validates placement bounds and port direction/type/dimensions, not
  physical playability. Conditional geometry may still fail topology.
- The template is in-memory until explicitly downloaded; no folder persistence,
  template collaboration, or native Save As handle is introduced.
- The overview supports drag or touch placement, panning and zoom controls.
  It does not support multi-touch pinch gestures or individual geometry
  selection; use Edit geometry for existing editor interactions.
