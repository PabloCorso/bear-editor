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

The [Desktop release workflow](../.github/workflows/desktop.yml) packages macOS
(DMG), Windows (NSIS) and Linux (AppImage) builds.

On macOS, Bear Editor links to the latest DMG when a new version is available.
Quit the editor and replace the app in Applications to install it. On Windows
and Linux AppImage, Bear Editor downloads the update and offers to restart.

## Release

Changes to `main` automatically publish a patch release, except documentation-only
changes. Pull requests do not run CI validation or desktop packaging.

For a minor or major release, manually run the Desktop release workflow on
`main` and select the desired bump. Patch releases can also be triggered manually.

The workflow serializes releases and builds the latest main commit when it starts.
It derives the next version from Git tags, applies that version to the packaged
app, and creates the release tag on the source commit without committing version
bumps back to main. It publishes only after all three packages pass artifact
verification. If a build fails, the previous release stays available.
