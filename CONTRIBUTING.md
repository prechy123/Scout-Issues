# Contributing to ScoutIssues

Thanks for helping. Bug reports, ideas and PRs are all welcome.

## Setup

```bash
pnpm install
pnpm dev            # opens Chrome with the extension loaded (hot reload)
pnpm dev:firefox
```

## Before opening a PR

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm --filter extension test:e2e     # Playwright drives the real extension on a fixture site
```

Optional real-site smoke test:

```bash
SITE_URL=https://example.com pnpm --filter extension test:e2e real-site
```

## Guidelines

- **Privacy first.** Never capture typed values, request bodies, headers, or cookies. New data in the export needs a reason a developer or AI would use it.
- **Zip format.** `issues.json` is versioned (`schemaVersion`). Additive changes are fine. Breaking changes bump the version and update `src/export/schema.ts`.
- **Shadow DOM.** All in-page UI lives in the content script's shadow root. Note that WXT resets the host with `:host { all: initial !important }`, so style the inner container, never the host.
- **Brand.** Vermilion `#E63926` for primary actions and annotation strokes. Cerulean `#0284C7` is reserved for video timestamp markers and DOM tags only.
- Keep it lightweight: no new runtime dependencies without a good reason.

## Releasing

Push a tag like `v0.2.0`. The release workflow builds Chrome and Firefox zips and attaches them to a GitHub Release.
