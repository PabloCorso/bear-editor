import { HEAD_RADIUS } from "../play-mode/engine/core/constants";
import { hexToRgb } from "../render/webgl-render-context";
import type {
  WorldRenderBikeItem,
  WorldRenderViewport,
} from "../render/world-scene";
import type { Participant } from "./types";

export const nameTagClassName =
  "absolute rounded-full border border-current px-1.25 py-px text-xs/3.5 font-medium whitespace-nowrap shadow";

export function nameTagForeground(color: string) {
  const [red, green, blue] = hexToRgb(color).map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return 1.05 / (luminance + 0.05) >= 4.5 ? "#fff" : "#000";
}

export type RiderMarker = Pick<Participant, "id" | "name" | "color"> & {
  bike: WorldRenderBikeItem;
};

// Move the tags in the canvas render loop so they follow the same pose and
// camera as the bikes, without a separate React update for each frame.
export class RiderNameTags {
  private overlay?: HTMLDivElement;
  private tags = new Map<number, HTMLSpanElement>();

  constructor(private canvas: HTMLCanvasElement) {}

  render(
    riders: RiderMarker[],
    { rect, width, height, zoom }: WorldRenderViewport,
  ) {
    if (!riders.length && !this.tags.size) return;
    const visible = new Set<number>();
    for (const { id, name, color, bike } of riders) {
      const { head } = bike.fallback;
      const x = (head.x - rect.minX) * zoom;
      const y = (head.y - rect.minY) * zoom;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      visible.add(id);
      if (!this.overlay) {
        this.overlay = document.createElement("div");
        this.overlay.className =
          "pointer-events-none absolute inset-0 overflow-hidden";
        this.overlay.setAttribute("aria-hidden", "true");
        this.canvas.after(this.overlay);
      }
      let tag = this.tags.get(id);
      if (!tag) {
        tag = document.createElement("span");
        tag.className = `${nameTagClassName} top-0 left-0 -translate-x-1/2 -translate-y-full`;
        this.overlay.append(tag);
        this.tags.set(id, tag);
      }
      if (tag.textContent !== name) tag.textContent = name;
      if (tag.dataset.color !== color) {
        tag.dataset.color = color;
        tag.style.backgroundColor = color;
        tag.style.color = nameTagForeground(color);
      }
      tag.style.transform = `translate(${x}px, ${y - HEAD_RADIUS * zoom - 6}px)`;
    }
    for (const [id, tag] of this.tags) {
      if (visible.has(id)) continue;
      tag.remove();
      this.tags.delete(id);
    }
  }

  destroy() {
    this.overlay?.remove();
    this.overlay = undefined;
    this.tags.clear();
  }
}
