---
name: release-spotcheck
description: >-
  Publish a new version of @totalaudiopromo/spotcheck to npm and, if server.json changed, to the
  MCP registry. Outward-facing, so it runs only when someone types /release-spotcheck.
disable-model-invocation: true
metadata:
  internal: true
---

# Release spotcheck-oss

Publishing is public and cannot be undone: npm refuses to reuse a version, and the MCP registry refuses a `server.json` version it already has. Confirm the version number with the person who asked before tagging. Nothing below was run when this skill was written; each step is marked.

## Checks (safe, read only)

```bash
npm view @totalaudiopromo/spotcheck version   # latest on npm; at time of writing 0.1.1
git tag --list 'v*' | tail -3                  # latest tag, at time of writing v0.1.1
node -p 'require("./package.json").version'
node -p 'require("./server.json").version + " / npm " + require("./server.json").packages[0].version'
```

## Steps

1. Work on a branch from `origin/main`. Never push to `main`.
2. Run the `verify-spotcheck` skill so `typecheck`, tests, build and the `dist` diff are clean. The publish workflow repeats these and fails the release if `dist` differs.
3. Bump `version` in `package.json` and `package-lock.json` together: `npm version <new> --no-git-tag-version` (not run here: it edits files). `README.md` is bundled in the package, so update any install line it mentions.
4. If the MCP entry changes (description, env vars, remotes) or the npm version it points at changes, edit `server.json`:
   - bump its own `version` (it is independent of the package version; it was 1.1.1 against package 0.1.1);
   - set `packages[].version` only to a version that is already on npm, so for a new package version bump `server.json` in a second PR after the tag has published.
5. Open a PR, wait for CI, merge it (merging is the person's call unless they have said otherwise).
6. After merge, tag the merge commit with exactly `v<package.json version>` and push the tag (not run here: it publishes):
   ```bash
   git fetch origin && git tag v<version> origin/main && git push origin v<version>
   ```
   `.github/workflows/publish.yml` fails at its first check if the tag and `package.json` version differ, then publishes with npm trusted publishing (no token, no one-time code). It needs Node 24 and npm 11.5.1 or newer, already set in the workflow.
7. Merging a `server.json` change to `main` triggers `.github/workflows/registry.yml`, which validates and publishes with GitHub OIDC (mcp-publisher 1.8.8; a different version may use the wrong OIDC audience).
8. Check afterwards: `npm view @totalaudiopromo/spotcheck version` shows the new version, and the Actions run for both workflows is green.

## Traps

- Tag and `package.json` version must match exactly, including the `v` prefix on the tag only.
- Do not add an npm token or registry token to the repo or workflows; both publishes use OIDC.
- If the npm publish fails after the tag is pushed, fix forward with a new patch version. Do not delete and re-push the tag.
