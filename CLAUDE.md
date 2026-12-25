# spotcheck-oss

Public MIT package `@totalaudiopromo/spotcheck` (TypeScript, ESM, Node >=22, npm): scores a Spotify playlist for bot-farm patterns from public data. One scorer, three surfaces: library (`src/index.ts`), CLI (`spotcheck`, `src/cli.ts`) and local stdio MCP server (`spotcheck mcp`, `src/mcp.ts`). This repo is public: keep private business context out of commits, issues and this file.

## Commands
- `npm ci`, then `npm run typecheck`, `npm test` (vitest, 208 tests, about 2 seconds), `npm run build` (tsc to `dist/`), `npm run smoke` (packs, installs and runs the tarball).
- `npm run eval -- <file.json>` counts misses and false alarms on playlists you labelled yourself. Offline, prints no names. Never commit the file: `*.eval.json` is ignored.
- Extension: `cd extension && npm ci && npm run lint && npm test && npm run build` (store zip in `extension/dist/`).
- CI (`.github/workflows/ci.yml`) runs typecheck, tests, build, smoke and the extension steps, then `git diff --exit-code -- dist`.
- Live runs need `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`; `TYPESAFE_API_KEY` is optional (Jev).

## Layout
- `src/bot-scorer.ts`: signal thresholds and points. `src/check.ts` single check, `src/warning-scan.ts` batch scan (up to 50), `src/stream-farm-signals.ts` reported-only signals, `src/jev.ts` optional TypeSafe floor, `src/spotify.ts` API client.
- `test/`: one suite per module; `test/bot-scorer-corpus.ts` is the labelled corpus that pins thresholds. `test/scorer-guardrails.test.ts` holds the rules for any playlist, the README table check and the wording check.
- `extension/`: Chrome/Firefox/Safari extension with its own package.json and tests.
- `skills/`: public agent skills, installed with `npx skills add` or as a Claude Code plugin (`.claude-plugin/`). `.claude/skills/` is for working on this repo.
- `examples/`: sample reports with made-up playlists. `node examples/generate.mjs` rewrites them from `dist/`; CI fails if they are stale. Never use a real playlist as a bad example.
- `.github/assets/`: README images. The card shows the same figures as `examples/check-high.txt`; change both together.
- `server.json`: MCP registry entry. `.github/workflows/publish.yml` (npm, on `v*` tags), `registry.yml` (MCP registry, on `server.json` change to main).

## Gotchas
- Every Spotify request goes through `spotifyFetch` in `src/spotify.ts` (10 second timeout, one retry). A reply too thin to support the listening signal must raise `SpotifyDataError`, never a low score.
- `dist/` is committed so `npx github:chrisschouk/spotcheck-oss` starts without a build. Any `src` change needs `npm run build` and the `dist` diff in the same commit, or CI fails.
- Changing a threshold in `src/bot-scorer.ts` means updating the README scoring table and the corpus tests together. The corpus is constructed, not observed: never describe it as accuracy on real playlists.
- Stream-farm signals are reported only; they must not change the score until calibrated.
- Jev can only raise a score to a floor (25 or 50), never lower it, and does nothing under 1,000 followers. It is off unless the user sets their own key.
- Copy rule: a high score means "shows bot-farm patterns", never "is a bot farm" or "Spotify flagged it".
- Release: bump `package.json` `version`, merge, push a matching `v` tag; trusted publishing needs no token. Bump `server.json` `version` whenever the entry changes; set its `packages[].version` only to a version already on npm. Releasing is outward-facing: only on request.
