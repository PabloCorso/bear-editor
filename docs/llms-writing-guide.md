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
