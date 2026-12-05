import { describe, expect, it } from "vitest";
import { buildAiPrompt } from "./ai-prompt";

describe("AI prompt context", () => {
  it("includes three complete reference layouts without network access", () => {
    const prompt = buildAiPrompt("Make a cool level.", () => 0);
    const sections = [...prompt.matchAll(/^### (\d+)\.[^\n]*\n\n?(\{[^\n]+\})$/gm)];
    expect(sections.map((match) => Number(match[1]))).toEqual([3, 21, 38]);
    for (const section of sections) {
      const level = JSON.parse(section[2]);
      expect(level.pasteStart).toHaveLength(2);
      expect(level.polygons.length).toBeGreaterThan(0);
      expect(level.flowers.length).toBeGreaterThan(0);
    }
    expect(prompt).toContain("Work on a real mutable draft");
    expect(prompt).toContain("Request: Make a cool level.");
  });
  it("rotates references and excludes them for image tracing", () => {
    expect(buildAiPrompt("", () => 0.99)).toContain("### 53. Hooked");
    const tracing = buildAiPrompt("Turn my attached image into ground polygons.");
    expect(tracing).not.toContain("### 12. Islands in the Sky");
    expect(tracing).toContain("Image to polygons");
  });
});
