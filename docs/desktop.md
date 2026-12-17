# Desktop

Bear Editor uses Electron for its desktop application and shares the editor
with the web app. Desktop scripts are in the root `package.json`; packaging
configuration is in [desktop/package.json](../desktop/package.json).

## Local development

From the repository root:

```sh
npm ci
npm install --prefix desktop
npm run desktop:dev
```

Use `npm run desktop:test-update` to exercise the updater's development mode.

## Build and package

```sh
npm run desktop:build
npm --prefix desktop run package
```

The first command builds the desktop renderer; the second packages it for the
current platform without publishing. Install dependencies first as above.

The [Desktop builds workflow](../.github/workflows/desktop.yml) packages macOS
(DMG), Windows (NSIS) and Linux (AppImage) builds. It runs on relevant pull
requests and can also be dispatched manually with `build-only` to produce
artifacts without publishing a release.

## Release

Desktop releases are intentional; publish only when the user requests a release.

Run the Desktop builds workflow on `main` with `patch`, `minor` or `major`.
It packages and verifies the artifacts before committing and tagging the version
and publishing the GitHub release.

Alternatively, from a clean, up-to-date `main` branch:

```sh
npm run desktop:release -- patch
git push --follow-tags
```

Use `minor` or `major` as appropriate. The version command updates the desktop
package and lockfile, commits the version and creates the matching tag. Pushing
the tag triggers the public release workflow.
