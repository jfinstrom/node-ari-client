# Release

Publish and push only when the maintainer asks.

1. `npm version <patch|minor|major> --no-git-tag-version`
2. Add a `CHANGELOG.md` entry.
3. `npm test` and `npm audit`
4. `npm pack --dry-run`: only `lib/`, README, LICENSE, CHANGELOG, and
   `package.json` should be listed.
5. Commit and push to `origin` (the fork). Wait for CI.
6. `npm publish`, run by the maintainer in an interactive terminal: it needs a
   browser approval for 2FA. A published version number cannot be reused.
