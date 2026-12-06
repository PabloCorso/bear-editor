import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ElmaLevel, ObjectType } from "../elma-types";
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
  it("marks invalid geometry in the serialized topology flag", async () => {
    const level = new ElmaLevel();
    level.objects = level.objects.filter(
      (object) => object.type !== ObjectType.Exit,
    );
    const bytes = await levelToBlob(level).arrayBuffer();
    const view = new DataView(bytes);
    const sum = view.getFloat64(11, true) + view.getFloat64(27, true);
    expect(sum).toBeGreaterThanOrEqual(20961);
    expect(sum).toBeLessThan(25943);
  });

  it("keeps valid topology unflagged and null-terminates a long title", async () => {
    const level = new ElmaLevel();
    level.polygons = [{
      grass: false,
      vertices: [
        { x: -20, y: -20 }, { x: 20, y: -20 },
        { x: 20, y: 20 }, { x: -20, y: 20 },
      ],
    }];
    level.objects = level.objects.map((object) => ({
      ...object,
      position: { x: object.type === ObjectType.Start ? -5 : 5, y: 0 },
    }));
    level.name = "A".repeat(51);
    const bytes = await levelToBlob(level).arrayBuffer();
    const view = new DataView(bytes);
    const sum = view.getFloat64(11, true) + view.getFloat64(27, true);
    expect(sum).toBeGreaterThanOrEqual(11877);
    expect(sum).toBeLessThan(17748);
    expect(view.getUint8(93)).toBe(0);
    expect(ElmaLevel.from(bytes).name).toBe("A".repeat(50));
  });

  it.each(["QWQUU001.lev", "Pipo001.lev"])(
    "round-trips bundled level %s through the save serializer",
    async (fileName) => {
      const original = ElmaLevel.from(
        readFileSync(new URL(`../../assets/lev/${fileName}`, import.meta.url)),
      );
      const expected = structuredClone({
        polygons: original.polygons,
        objects: original.objects,
        pictures: original.pictures,
      });
      const saved = ElmaLevel.from(await levelToBlob(original).arrayBuffer());
      expect(saved.polygons).toEqual(expected.polygons);
      expect(saved.objects).toEqual(expected.objects);
      expect(saved.pictures).toEqual(expected.pictures);
      expect(saved.top10).toEqual({ single: [], multi: [] });
    },
  );
});
