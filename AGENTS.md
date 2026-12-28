# AGENTS.md

`@jfinstrom/ari-client`: Node.js client for the Asterisk REST Interface. A fork
of `asterisk/node-ari-client`; never push or open pull requests upstream.

## Commands

```bash
npm ci
npm test                  # eslint, node:test, coverage thresholds
npm run update-fixtures   # copy upstream api-docs into test/fixtures
npm run docs              # regenerate the README reference
```

## Rules

- Drop-in compatibility with `ari-client` 2.x comes first. Do not remove or
  change public behavior without a CHANGELOG entry under a suitable version.
- Node >=22. CommonJS in `lib/`. No build step.
- Ask before adding a runtime dependency (now: `bluebird`, `lodash`, `ws`).
- Treat server and websocket data as untrusted: it must not crash the process,
  redirect credentials, or reach a URL unencoded.
- Every behavior change needs a test.
- Do not edit `test/fixtures/` or the README between the `reference` markers by
  hand. Both are generated.
- Match the indentation of the file you edit.

## Read only when needed

| Task | File |
| --- | --- |
| Changing `lib/` | [docs/agents/architecture.md](docs/agents/architecture.md) |
| Writing or debugging tests | [docs/agents/testing.md](docs/agents/testing.md) |
| Versioning and publishing | [docs/agents/release.md](docs/agents/release.md) |
