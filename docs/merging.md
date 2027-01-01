# Merging updates

When merging a PR or committing directly to main, update [CHANGELOG.md](../CHANGELOG.md) for notable user-facing changes.

- Follow the existing one-line entry format. Describe what changed for users, not the implementation.
- Group entries under the nearest Saturday. These are weekly labels, not exact release dates.
- Link the relevant issue when available. Credit external reporters as `@name`, checking the issue description and comments if Pablo filed it on their behalf. Omit credit if the reporter is unknown or is Pablo.
- Skip internal refactors, test-only changes and issues closed without a user-facing change. Avoid duplicate entries.
