# Writing llms.txt

[llms.txt](../public/llms.txt) gives external AI the context to answer Bear Editor
questions, help design Elma levels, and produce content ready to paste.

- **Start with facts.** Check the editor and gameplay code for limits, mechanics,
  and available tools. Use Elma terms and define ambiguous ones where they matter.
  A completed ride in Play mode verifies finishability.
- **Leave design choices to the brief.** Let designers steer style, difficulty,
  and what goes in the level. An open brief gives the AI room to make choices
  for that level.
- **Add one useful example at a time.** Give the AI a short recipe when it can
  generate the result itself. Link larger catalogs or references from the guide.
  Use short sections and state each rule once.
- **Make the result easy to copy.** Put one complete JSON object in a compact
  code block under **Copy into Bear Editor**. A collapsed view works if Copy
  returns the complete JSON as plain text. Keep explanations and previews
  outside the copyable content.

- **Design through edits, not one-shot generation.** For new levels, favor a mutable draft, reference-derived local geometry, repeated inspection and actual revision. Do not prescribe a universal level layout or add more speculative gameplay rules. Keep the workflow in the generation guide; the entry point must summarize it.

## Public AI documentation

Keep one official entry point at public/llms.txt. Put task-specific details in
public/ai/ and link them using absolute production URLs. Keep the sole embedded
example synchronized with Internal 1 (Warm Up); the reference generator checks it
against the bundled level. Keep three complete collision references in the marked design-reference section as an offline fallback, synchronized with reference-samples.txt. The editor copies the main guide, detailed guides and three rotating complete reference levels from the bundled collection. The HTML /ai-guide route uses the same source files, so it cannot drift independently. Keep the Warm Up fenced example for format validation only.

Run `npm run generate:ai-references` to create the 54 JSON/PNG pairs locally;
commit the generated files under public/ai/internals/ after reviewing them.
Normal builds and deployments do not run the generator. Vite copies the checked-in assets. The generator uses the existing parser,
clipboard serializer and image exporter, and validates the catalogue, clipboard
format and PNG signatures. It requires Chromium (bundled by default, or set
BEAR_PREVIEW_CHROME_PATH). Existing read-only reference routes remain available.
