import aiGuide from "../../../../public/llms.txt?raw";
import generationGuide from "../../../../public/ai/level-generation.md?raw";
import tracingGuide from "../../../../public/ai/image-to-polygons.md?raw";
import referenceSamples from "../../../../public/ai/reference-samples.txt?raw";

const referenceSections = referenceSamples
  .split(/^## /m)
  .slice(1)
  .map((section) => section.trim());

const referenceGroups = [
  referenceSections.slice(0, 3),
  referenceSections.slice(3, 6),
  referenceSections.slice(6, 9),
];

export function buildAiPrompt(request = "", random = Math.random) {
  const tracing = request === "Turn my attached image into ground polygons.";
  const references = referenceGroups.map(
    (group) => "### " + group[Math.floor(random() * group.length)],
  ).join("\n\n");
  const guide = aiGuide.replace(
    /<!-- BEGIN DESIGN REFERENCES -->[\s\S]*?<!-- END DESIGN REFERENCES -->/,
    tracing ? "Reference levels are not needed for image tracing." : references,
  );
  return [
    "Use the following Bear Editor documentation and supplied reference data. The context is included in full; do not retrieve it again.",
    guide.trim(),
    ...(tracing ? [tracingGuide.trim()] : [generationGuide.trim(), tracingGuide.trim()]),
    "Request: " + request,
  ].join("\n\n");
}
