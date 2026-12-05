# Image to polygons

Shared JSON format and geometry constraints: https://beareditor.com/llms.txt

Trace the supplied image using ground polygons that separate ground and sky. Preserve aspect ratio, orientation, outlines, curves, holes, gaps between shapes and recognizable details. Use narrow polygons for strokes and simplify incidental detail without losing the silhouette. Respect the designer's requested scale and placement.

Center the artwork at (0, 0) and scale its longest dimension to about 20 world units unless specified otherwise. Both image and editor coordinates increase downward: worldX = (pixelX - imageWidth / 2) * scale; worldY = (pixelY - imageHeight / 2) * scale.

Remember that outside all polygons is ground, and nested non-grass polygons alternate sky and ground. Trace boundaries accordingly. Avoid crossing edges and zero-area polygons. Keep distinct shapes and intended holes; do not merge separated features. Inspect the result against the source image when possible.

Return complete pasteable JSON in a fenced json code block, under **Copy into Bear Editor**. Omit pasteStart and level objects unless requested. If showing a preview, render the actual final geometry using the flat colors and equal scale in llms.txt. End at the closing code fence.
