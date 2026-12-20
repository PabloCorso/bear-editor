# Roadmap

Planned features and feedback for Bear Editor.

## Feedback

- if place sky clipped picture completely in ground... cannot move it. Can hit DEL key to remove, but cannot grab and move @Tarogato

### Selection

- Cycle through overlapping pictures, textures, objects and vertices by clicking repeatedly, prioritizing the topmost visible item and avoiding cycling when dragging. @Tarogato
- Keyboard shortcuts and/or context menu options to select the next object above or below. @Leek @Tarogato
- Select other items sharing the same picture, texture, color, size or type. @Leek @barryp @Tarogato
- Option to invert the colors of selected items to make their selection and visible areas clearer. @Tarogato

### Layers

- Work with individual layers based on picture distance to simplify complex masking and artwork. @insguy @barryp @Tarogato
- Select multiple layers at once by dragging or Shift-clicking a range. @Tarogato
- Select all items of a particular picture or texture within a layer, not just toggle their visibility. @insguy
- Ctrl-click a layer or its subcategories to select the corresponding items directly. @insguy
- Avoid an intermediate layers menu; show all options directly and move secondary actions into an overflow menu. @Tarogato
- Improve the interaction between layer visibility filters and placing new pictures or textures, so newly placed items don't unexpectedly become invisible. @Tarogato

### Artwork

- Improve fill to avoid placing unnecessary masks (feedback based on SLE's fill behavior). @Tarogato

### Earlier feedback

- @Tarogato i concern that being able to move polys by edge without selection could interfere with grabbing pictures and masks
  - hotkeys to toggle select only poly / only pic / only mask / only fans / grass / object

- Continuable pipes: automatically join a new pipe when it starts close enough to an existing pipe. @iCS
- When selecting overlapping polygons could have Merge option or polygon Boolean operations at selection menu with clear quick shortcuts for merging.

## Planned features

- More vertex tool options or new polygon tools
  - Experimental
    - Text number sequence tool.
    - Roller coaster tool

- Further topology repair options
  - Explore previewed simplification, polygon-operation repairs and object relocation where the intended result is clear.

- Faster loads
  - Investigate the initial HTML response delay, then evaluate a static or prerendered editor shell or HTML caching.
  - Use the existing `elmajs` ESM build to enable tree shaking, with browser and SSR validation.

## Known issues

- **Grid size input loses focus when clicked.** @Tarogato reports that clicking the field immediately leaves it unfocused, making it hard to type a value. Consider smaller steps for the `+` and `-` buttons so precise adjustments need less typing.

- **Chrome button hover flicker — investigate later.** Reproduced on Chrome 155 / macOS 26.6.2 (Apple M2), including Incognito; not reproduced in Safari. Continuous canvas redraws trigger it even in a standalone WebGL/Canvas 2D page; pausing redraws or hiding the canvas stops it. Frozen sprite frames still flicker. Button primitives, transitions, toolbar opacity, paint containment, WebGL alpha and antialiasing changes did not resolve it. Disabling Skia Graphite left Chrome's GPU unavailable after crashes, so it is not a confirmed fix. All editor experiments reverted; cause unresolved.

## Other

- Custom lev folder management with preview thumbnails.
- History playback: scrub backward and forward through the existing undo/redo history with a slider, or press play to replay edits sequentially for fun. Could also help show who changed what in multiplayer editing.
