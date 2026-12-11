# Roadmap

Planned features and feedback for Bear Editor.

## Feedback

- @Tarogato Maybe we could use regular UI icons here? Seeing in-game objects at the top confused me at first.
- @Tarogato I think the default picture layering might be reversed. When two pictures have the same depth, I’d expect the new one to go behind the existing one. We should check how Elma Classic does it.

- Consider showing all bounds by default in the visibility options.
- @Tarogato suggests showing grass textures by default.

- @Tarogato prefers right-button drag to pan the camera and the mouse wheel to zoom. Explore adding right-drag panning while keeping a stationary right-click for the canvas context menu. Consider a preference for mouse-wheel zoom since the wheel currently pans, and preserve two-finger trackpad pan and pinch-to-zoom.

- @Tarogato i concern that being able to move polys by edge without selection could interfere with grabbing pictures and masks
  - hotkeys to toggle select only poly / only pic / only mask / only fans / grass / object

- **Grid size input loses focus when clicked.** @Tarogato reports that clicking the field immediately leaves it unfocused, making it hard to type a value. Consider smaller steps for the `+` and `-` buttons so precise adjustments need less typing.

- @Insguy found it confusing that the button says “Open room” when joining an existing room. Use “Join room” when joining and “Open room” when creating a room.

- @Insguy would like Ctrl + mouse wheel to zoom in and out at least twice as fast.
- @Insguy would prefer continuous arrow-key panning like in SLE, or much faster steps. The arrow keys took time to get used to because they’re far from the other shortcuts. Middle-button drag also pans, but their middle mouse button is broken.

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

- **Chrome button hover flicker — investigate later.** Reproduced on Chrome 155 / macOS 26.6.2 (Apple M2), including Incognito; not reproduced in Safari. Continuous canvas redraws trigger it even in a standalone WebGL/Canvas 2D page; pausing redraws or hiding the canvas stops it. Frozen sprite frames still flicker. Button primitives, transitions, toolbar opacity, paint containment, WebGL alpha and antialiasing changes did not resolve it. Disabling Skia Graphite left Chrome's GPU unavailable after crashes, so it is not a confirmed fix. All editor experiments reverted; cause unresolved.

## Other

- Custom lev folder management with preview thumbnails.
- History playback: scrub backward and forward through the existing undo/redo history with a slider, or press play to replay edits sequentially for fun. Could also help show who changed what in multiplayer editing.
