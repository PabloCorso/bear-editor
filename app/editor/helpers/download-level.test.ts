import { afterEach, describe, expect, it, vi } from "vitest";
import { ElmaLevel } from "../elma-types";
import { levelToBlob } from "./download-level";

describe("level export identifiers", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes the Classic checksum and random high word into both header fields", async () => {
    vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((array) => {
      (array as Uint32Array)[0] = 0xabcdef01;
      return array;
    });
    const level = new ElmaLevel();
    const bytes = await levelToBlob(level).arrayBuffer();
    const view = new DataView(bytes);
    const sin = Math.sin(view.getFloat64(11, true));
    const checksum = Math.trunc(sin * (sin + 1.0001) * 40000) & 0xffff;
    const expected = (0xabcd0000 | checksum) >>> 0;

    expect(view.getUint16(5, true)).toBe(checksum);
    expect(view.getUint32(7, true)).toBe(expected);
    expect(ElmaLevel.from(bytes).link).toBe(expected);
  });

  it("generates a new revision and clears both best-time tables on each save", async () => {
    const level = new ElmaLevel();
    const top10 = {
      single: [{ name1: "Rider", name2: "", time: 1234 }],
      multi: [{ name1: "Rider", name2: "Partner", time: 2345 }],
    };
    level.top10 = structuredClone(top10);
    const first = await levelToBlob(level).arrayBuffer();
    expect(ElmaLevel.from(first).top10).toEqual({ single: [], multi: [] });
    level.top10 = structuredClone(top10);
    const second = await levelToBlob(level).arrayBuffer();
    expect(ElmaLevel.from(first).link).not.toBe(0);
    expect(ElmaLevel.from(second).link).not.toBe(ElmaLevel.from(first).link);
    expect(ElmaLevel.from(second).top10).toEqual({ single: [], multi: [] });
  });
});
