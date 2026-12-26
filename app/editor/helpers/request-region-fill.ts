import type { RegionFillRequest } from "./region-fill";
import type { TextureFillResult } from "./texture-fill";

/** Run the expensive geometry off the UI thread. Cancelling a request also
 * terminates its worker, so moving across regions cannot build a job queue. */
export function requestRegionFill(
  request: RegionFillRequest,
  signal: AbortSignal,
): Promise<TextureFillResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = new Worker(
      new URL("./region-fill.worker.ts", import.meta.url),
      {
        type: "module",
      },
    );
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<TextureFillResult>) => {
      cleanup();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message));
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}
