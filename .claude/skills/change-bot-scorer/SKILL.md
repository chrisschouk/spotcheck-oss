---
name: change-bot-scorer
description: Change a bot-farm signal, threshold or point value in spotcheck-oss without leaving the README table, corpus, metrics report and dist out of step. Use whenever you edit src/bot-scorer.ts constants or rules, add or remove a signal, or change a score band.
metadata:
  internal: true
---

# Change the bot scorer

Rules and copy constraints are in `CLAUDE.md` (corpus is constructed not observed; stream-farm signals stay reported-only; Jev only raises a floor; wording is "shows bot-farm patterns"). This is the order of work.

1. **Edit `src/bot-scorer.ts`.** Thresholds are exported constants or literals inside each rule; points are in each rule's returned object. If the change is calibrated on real playlists, add a dated comment in the same style as `LISTENING_MIN_FOLLOWERS` saying what was sampled and when. Do not claim accuracy.
2. **Run `npm test` and read the failures.** They are the checklist. Expect two kinds:
   - `test/bot-scorer-validation.test.ts` "scores every row exactly as documented" names the corpus row whose `expectedScore` moved, for example `chill vibes 24/7 (bot) scored 62, expected 60`.
   - `test/bot-scorer.test.ts` asserts scores for hand-written cases (for example a `score: 35` match).
   Changing generic-name points from 10 to 12 failed exactly these two tests, which shows how the pins work.
3. **Update expectations deliberately.** In `test/bot-scorer-corpus.ts`, change each row's `expectedScore` (and `expectedFactors` where present) and its row note if the reason changed. Do not delete a row to make it pass: the sub-threshold bots are kept on purpose as the recall gap.
4. **Regenerate the metrics report.** `test/bot-scorer-metrics.md` is generated and a test fails if it is stale. Run:
   ```bash
   UPDATE_METRICS=1 npx vitest run test/bot-scorer-validation.test.ts
   ```
   The path printed inside the file and the test comment (`__tests__/lib/...`) is stale; use the path above. Commit the regenerated file.
5. **Update the README.** The "How scoring works" table (signal, fires-when, points), the band sentence (50 or more high, 25 to 49 medium, below 25 low) and any prose about overrides must match the code. The factor `description` strings in the code are user-facing copy: keep them to "pattern" language.
6. **Rebuild and commit `dist/`** in the same commit: `npm run build`, then `git status --short -- dist` lists the files to stage.
7. **Verify** with the `verify-spotcheck` skill. The extension does not carry its own thresholds: its verdict comes from the hosted `/api/check` endpoint, so a scorer change here does not change the extension until the hosted service is updated separately.

Commit by explicit path. Do not release as part of this change; see `release-spotcheck`.
