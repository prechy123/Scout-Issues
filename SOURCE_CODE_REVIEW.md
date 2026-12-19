# Building ScoutIssues from source (for add-on reviewers)

The extension is written in TypeScript + Preact and bundled with [WXT](https://wxt.dev) (Vite). The submitted
package is generated entirely from this source; no code is fetched at runtime.

## Requirements

- Node.js 20 or newer (tested with Node 22 and 26)
- pnpm 10 (`npm install -g pnpm@10` or `corepack enable`)
- macOS, Linux or Windows

## Build

```bash
pnpm install --frozen-lockfile
pnpm --filter extension build:firefox
```

The built add-on is written to `extension/.output/firefox-mv3/`. It should match the submitted package.

## Layout

- `extension/`: the add-on (entrypoints in `extension/entrypoints`, logic in `extension/src`)
- `packages/brand/`: shared CSS design tokens imported by the extension
- `pnpm-workspace.yaml`, `pnpm-lock.yaml`: workspace definition and exact dependency versions

Third-party runtime libraries (all from npm, unmodified): `preact`, `idb`, `fflate`, `@medv/finder`,
`@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`.
