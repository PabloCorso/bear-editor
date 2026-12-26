import { generateRegionFill, type RegionFillRequest } from "./region-fill";

self.addEventListener("message", (event: MessageEvent<RegionFillRequest>) => {
  try {
    self.postMessage(generateRegionFill(event.data));
  } catch {
    self.postMessage({
      placements: [],
      error: "Could not fill this area.",
    });
  }
});
