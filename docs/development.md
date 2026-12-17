# Development and verification

For local web development, see [Local development](collaboration-server.md#local-development).
For Electron, see [Desktop](desktop.md).

Use proportional verification. Do not run checks for read-only work or rerun a
check when nothing relevant has changed since it passed.

- Documentation or copy-only changes: run Prettier on changed files.
- Ordinary code changes: run Prettier and ESLint on changed files, relevant
  existing Vitest tests, and `npm run typecheck` once before handoff when
  TypeScript behavior or types changed.
- Cross-cutting changes, dependencies, tooling, broad refactors or an explicit
  request for full verification: run `npm run validate`.

Prefer targeted commands during development:

```sh
npx prettier <files> --check
npx eslint <files>
npx vitest run <test-files>
```
