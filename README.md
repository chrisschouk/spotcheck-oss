<p align="center">
  <a href="https://spotcheck.cc">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.webp">
      <img alt="SpotCheck. Check the playlist before you pay for it. Beside the headline, a sample report scores a made-up playlist 60 out of 100." src=".github/assets/banner-light.webp" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://spotcheck.cc"><b>Check a playlist now</b></a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="#agent-skills">Agent skills</a> ·
  <a href="#how-scoring-works">How scoring works</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-1db954?style=flat-square&labelColor=1c1917"></a>
  <a href="https://www.npmjs.com/package/@totalaudiopromo/spotcheck"><img alt="Version on npm" src="https://img.shields.io/npm/v/@totalaudiopromo/spotcheck?style=flat-square&labelColor=1c1917&color=1db954"></a>
  <a href="https://github.com/chrisschouk/spotcheck-oss/actions/workflows/ci.yml"><img alt="Test status" src="https://img.shields.io/github/actions/workflow/status/chrisschouk/spotcheck-oss/ci.yml?branch=main&style=flat-square&labelColor=1c1917&label=tests"></a>
</p>

SpotCheck checks a Spotify playlist for bot-farm patterns before you pitch to it or pay for a place on it. You get a score from 0 to 100 and every signal behind it. It is for independent artists, managers and the people who promote them.

Had a warning about artificial streams from your distributor? Give SpotCheck up to 50 playlists and it ranks them, so you know which curators to contact first.

## Try it

- **Paste a link.** [spotcheck.cc](https://spotcheck.cc) is free, with no account and no Spotify login.
- **Give the skills to your agent.** `npx skills add chrisschouk/spotcheck-oss` works with Claude Code, Codex, Cursor and others.
- **Connect the hosted MCP server.** `claude mcp add --transport http spotcheck https://spotcheck.cc/api/mcp`

## Run it yourself, or use ours

Both are free and use the same scorer. spotcheck.cc also has the optional [Jev](#jev-optional) model switched on.

| | **Run it yourself** | **Use spotcheck.cc** |
| --- | --- | --- |
| Limits | None from us. Spotify's own limits apply | 3 checks and 1 warning scan a day |
| Setup | Node 22 and a Spotify developer app | A playlist link |
| What you get | Command line, library and MCP server | Website, browser extension and hosted MCP server |
| Where checks run | On your machine | On ours |
| Start | [Set it up](#run-it-yourself) | [Open spotcheck.cc](https://spotcheck.cc) |

## What a report looks like

The playlists here are made up. The scores and wording come from the real scorer, and [`examples/`](examples) holds the full set, including the script that writes them.

<p align="center">
  <img alt="Sample SpotCheck report. Sample Chill Vibes, a made-up playlist with 80,000 followers and 45 tracks, scores 60 out of 100, high risk. The signals: followers don't seem to listen, round follower count, generic name pattern and no description." src=".github/assets/sample-report.webp" width="600">
</p>

<details>
<summary>The same report in the terminal</summary>

```text
Sample Chill Vibes by Example Curator A
https://open.spotify.com/playlist/made-up-1
80,000 followers, 45 tracks

Risk: High (60/100)

- Generic name pattern: Names like "chill vibes" or "lofi study" are common with bulk bot-driven playlists.
- No description: Real curators usually write a description. Empty descriptions are typical of automated playlists.
- Round follower count: Exact thousands (10,000 / 25,000) often indicate purchased follower packages.
- Followers don't seem to listen: Over 10,000 followers, yet the typical track here has a Spotify popularity of 5 or less out of 100. A real following plays what it follows, so this pattern usually means bought followers.

This shows bot-farm patterns in public data. It does not say why anything was flagged, and it cannot see inside Spotify.
```

</details>

After a distributor warning, a scan ranks the whole list:

```text
Scanned 3 playlists, 2 showing bot-farm patterns.

60/100 High  Sample Chill Vibes by Example Curator A (80,000 followers)
    Followers don't seem to listen
    https://open.spotify.com/playlist/made-up-1
25/100 Medium  Sample Indie Finds by Example Curator B (12,480 followers)
    Followers don't seem to listen
    https://open.spotify.com/playlist/made-up-2
0/100 Low  Sample DIY Radio by Example Curator C (3,412 followers)
    No red flags detected
    https://open.spotify.com/playlist/made-up-3

Scores come from public data only. They do not say why a distributor flagged anything.
```

The library also drafts [a reply to your distributor](examples/distributor-reply.txt) and a polite removal request for each curator. You edit and send them yourself.

## What it can and cannot tell you

A result means a playlist shows bot-farm patterns in public data. Treat a high score as a reason to look closer. A low score means these signals did not fire, which is not proof that a playlist is real.

- It does not know why Spotify or your distributor flagged anything. Only they do.
- Spotify-owned editorial and algorithmic playlists (Today's Top Hits, New Music Friday, Discover Weekly) cannot be scored. Spotify does not release them to outside tools. SpotCheck says so rather than blaming your link.
- Private and deleted playlists cannot be read.
- Some Spotify developer apps, mainly those created since February 2026, no longer receive track popularity and other fields the score needs. SpotCheck then says it has no score, and never reports a playlist it could not read as clean.
- It samples the first 100 tracks of a playlist.
- Without stored follower history, it scores the playlist as it is today. Spike and drop signals need a follower series, which you can pass in through the library.

## Run it yourself

Node 22 or later. You also need a Spotify developer app: create one at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and copy its client ID and client secret. Spotify asks for a [Premium account](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security) to create one. SpotCheck uses the client credentials flow, so it never asks you to sign in to Spotify.

```bash
export SPOTIFY_CLIENT_ID=your-client-id
export SPOTIFY_CLIENT_SECRET=your-client-secret
```

### Command line

```bash
npx @totalaudiopromo/spotcheck https://open.spotify.com/playlist/1PmwMQY86pJuAm7veFt3u2
```

A bare playlist id works too. Add `--json` for the full report as JSON.

To score several playlists from a warning:

```bash
npx @totalaudiopromo/spotcheck scan 1PmwMQY86pJuAm7veFt3u2 <another-link> <another-link>
```

Or pipe a list of links in with `scan -`.

### MCP server

The MCP server runs on your machine over stdio. It exposes two tools, `check_playlist` and `scan_warning_playlists`, and sends nothing anywhere except to Spotify (and to TypeSafe, only if you set the optional Jev key below).

Claude Code:

```bash
claude mcp add spotcheck \
  -e SPOTIFY_CLIENT_ID=your-client-id \
  -e SPOTIFY_CLIENT_SECRET=your-client-secret \
  -- npx -y @totalaudiopromo/spotcheck mcp
```

Claude Desktop (`claude_desktop_config.json`), or any client that takes the same format:

```json
{
  "mcpServers": {
    "spotcheck": {
      "command": "npx",
      "args": ["-y", "@totalaudiopromo/spotcheck", "mcp"],
      "env": {
        "SPOTIFY_CLIENT_ID": "your-client-id",
        "SPOTIFY_CLIENT_SECRET": "your-client-secret"
      }
    }
  }
}
```

The server starts without credentials and lists its tools. A call without credentials returns a message telling you which variables to set.

### Library

```ts
import { checkPlaylist, scanWarningPlaylists } from '@totalaudiopromo/spotcheck'

const credentials = {
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET,
}

const report = await checkPlaylist('1PmwMQY86pJuAm7veFt3u2', credentials)
console.log(report.level, report.score, report.factors)

const scan = await scanWarningPlaylists(['<link>', '<link>'], credentials)
console.log(scan.report.flagged, 'of', scan.report.scanned, 'flagged')
```

Install it from npm:

```bash
npm install @totalaudiopromo/spotcheck
```

Bad links, missing playlists and Spotify-owned playlists throw a `CheckError` with a `code` (`invalid_url`, `not_found`, `spotify_owned`, `unverifiable`, `no_data`, `empty`, `spotify_unavailable`). Missing credentials throw a `SpotifyConfigError`.

### Browser extension

The `extension/` folder holds the SpotCheck extension for Chrome, Firefox and Safari. On any open.spotify.com playlist page it adds a Check button, and its toolbar popup checks a pasted playlist link. Both show the full report: the 0 to 100 score and every signal behind it. The popup can export the report as a one-row CSV.

It has no accounts, plans or payments. Each check goes to the free checker at spotcheck.cc, which allows 3 checks a day for each visitor. When you reach that limit the extension shows the checker's message and a link to [Total Audio Promo](https://totalaudiopromo.com), where a full campaign of playlists can be checked.

Privacy: the extension reads only the address of the public playlist page you are on, or the link you paste. It sends that address to spotcheck.cc and shows what comes back. It does not read your Spotify account, listening history or cookies, and it stores nothing.

Load it unpacked in Chrome:

1. Run `cd extension && npm install && npm test` if you want to check it first.
2. Open `chrome://extensions` and switch on Developer mode.
3. Choose Load unpacked and select the `extension/` folder.

For Firefox, open `about:debugging`, choose Load Temporary Add-on and select `extension/manifest.firefox.json`. `npm run build` inside `extension/` writes the store zip to `extension/dist/`.

## Agent skills

The [`skills/`](skills) folder teaches an agent the whole job, with or without the MCP server.

| Skill | What it does |
| --- | --- |
| [`spotcheck-warning-triage`](skills/spotcheck-warning-triage/SKILL.md) | Ranks your playlists after a distributor warning, then drafts the reply and removal requests |
| [`spotcheck-verdict`](skills/spotcheck-verdict/SKILL.md) | Reads one playlist from public signals and explains the result |
| [`spotcheck-redflags`](skills/spotcheck-redflags/SKILL.md) | A checklist of what makes a playlist look fake |
| [`spotcheck-pitch-check`](skills/spotcheck-pitch-check/SKILL.md) | Reads a curator's offer before you pay |

```bash
npx skills add chrisschouk/spotcheck-oss
```

As a Claude Code plugin:

```bash
claude plugin marketplace add chrisschouk/spotcheck-oss
claude plugin install spotcheck@spotcheck
```

## How scoring works

Each signal that fires adds points. The total is capped at 100. 50 or more is high, 25 to 49 is medium, and below 25 is low.

| Signal | Fires when | Points |
| --- | --- | --- |
| Followers don't seem to listen | 10,000 or more followers and the median track popularity is 5 or below (at least 20 tracks sampled) | 25 |
| Suspiciously high ratio | More than 10,000 followers per track | 25 |
| Generic name pattern | A name such as "chill", "vibes" or "lofi" with more than 50,000 followers | 10 |
| No description | A description under 10 characters | 10 |
| Round follower count | An exact multiple of 1,000 above 1,000 | 15 |
| Recent follower spike | Up 20% or by 5,000 followers against about 24 hours ago (needs follower history) | 25 |
| Sustained follower drop | Down 10% or more against about 7 days ago (needs follower history) | 15 |

Track popularity is Spotify's own 0 to 100 measure of recent plays. A playlist with a real following lifts the plays of what it carries, so a large playlist whose typical track sits near zero has followers who do not listen. A median popularity of 20 or more is direct evidence of an engaged audience, so it overrides the ratio and generic name signals, which only guess from a playlist's shape.

Spotify reports 0 for a track it has replaced with a newer release, or withdrawn, however often people play it. SpotCheck reads the newer copy's popularity instead, and leaves out any zero it cannot check. If that leaves too few tracks to judge, there is no score.

**Stream-farm signals** are measured and reported next to a warning scan and a check: how many tracks are played far beyond what their artist's following explains, and how many were added in the last 30 days. They do not change the score yet. They are there to be calibrated against playlists from real warnings.

The thresholds are constants in `src/bot-scorer.ts`, and the tests in `test` pin them against a labelled corpus. The corpus is constructed, not observed, so it checks that the scorer does what it was designed to do. It says nothing about accuracy on real playlists.

### Jev, optional

Jev is TypeSafe's decision model. It is off by default and the heuristic works alone. To turn it on, set your own TypeSafe key:

```bash
export TYPESAFE_API_KEY=your-key
```

Jev can raise a score to a floor (25 for a likely-inorganic audience when the heuristic has seen at least one warning sign, 50 for a very likely one) and never lowers one. It does nothing for playlists under 1,000 followers. When you set a key, the playlist's name, description, follower and track counts and track popularity summary are sent to TypeSafe.

## Made by Total Audio Promo

<a href="https://totalaudiopromo.com"><img align="right" alt="The Total Audio Promo dog, relaxing against a pair of speakers" src=".github/assets/tap/tap-dog.webp" width="190"></a>

I'm Chris. I have spent five years pitching music to UK radio, and I release my own as sadact. SpotCheck answers the question that comes before any playlist money changes hands: is this list real?

[Total Audio Promo](https://totalaudiopromo.com) makes tools for independent artists who do their own promotion. They share a few rules:

- **You make the calls.** Our tools draft and suggest. You decide what goes out in your name.
- **People first.** A curator is a person. We describe the pattern, and we don't call anyone a fraud.
- **Honest numbers.** If a number does not help you decide, we leave it out. If we are guessing, we say so.
- **Calm.** No streaks, no badges, no "you're on fire".

You can read [what we won't build](https://totalaudiopromo.com/principles), or try the other tools:

- [NewsJack](https://github.com/chrisschouk/newsjack-oss) emails you the music news worth posting about, with a first draft.
- [TAP](https://totalaudiopromo.com) runs your own radio campaign, with every pitch read by you before it goes.

<br clear="right">

## Contributing

If a score looks wrong, [open an issue](https://github.com/chrisschouk/spotcheck-oss/issues) and describe the signals you expected. Please don't name a curator as a fraud: SpotCheck reports patterns, and public data cannot prove intent.

### Development

```bash
npm ci
npm test
npm run build
```

The compiled `dist` folder is committed so `npx github:` starts in seconds without a build step. Run `npm run build` and commit `dist` with any change to `src`; CI fails if they differ. The sample reports work the same way: run `node examples/generate.mjs` after a scoring or wording change.

<details>
<summary>Releasing</summary>

Bump `version` in `package.json`, commit, then push a matching tag (for example `v0.1.1`).
The `Publish to npm` workflow tests, builds and publishes it with npm trusted publishing, so no
token or one-time code is involved.

The MCP registry entry (`server.json`) publishes itself through the `Publish to MCP registry`
workflow whenever `server.json` changes on `main`. Bump its `version` with each change.

</details>

## Licence

MIT. Copyright Chris Schofield, trading as Total Audio Promo. The SpotCheck name and logo are not covered: see [TRADEMARK.md](TRADEMARK.md).
