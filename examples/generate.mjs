/**
 * Writes the sample reports in this folder.
 *
 * Every playlist here is made up: no name, curator or number belongs to a real
 * one. The scores and wording are real, because they come from the same scorer
 * and formatter the command line tool uses. Run `npm run build` first.
 */
import { writeFileSync } from 'node:fs'
import { bandFor, distributorReply, formatCheck, formatScan, scoreWithHistory } from '../dist/index.js'

const NOTICE = 'SAMPLE: every playlist below is made up. The scoring is real.\n\n'
const popularity = (median, n = 40) => Array.from({ length: n }, (_, i) => Math.max(0, median + (i % 5) - 2))

const playlists = [
  { id: 'made-up-1', name: 'Sample Chill Vibes', owner: 'Example Curator A', description: '', followers: 80_000, tracks: 45, median: 2 },
  { id: 'made-up-2', name: 'Sample Indie Finds', owner: 'Example Curator B', description: 'New indie, refreshed on Fridays.', followers: 12_480, tracks: 60, median: 3 },
  { id: 'made-up-3', name: 'Sample DIY Radio', owner: 'Example Curator C', description: 'Bands we have put on in Leeds, newest first.', followers: 3_412, tracks: 88, median: 31 },
]

const scored = playlists.map(p => {
  const result = scoreWithHistory({ ...p, trackPopularity: popularity(p.median) })
  const url = `https://open.spotify.com/playlist/${p.id}`
  return { ...p, url, ...result }
})

const report = p => ({
  playlist: { id: p.id, name: p.name, url: p.url, owner: p.owner, description: p.description, followers: p.followers, tracks: p.tracks },
  score: p.score,
  level: p.level,
  factors: p.factors,
  historical: false,
  jev: null,
  streamFarm: null,
})

const rows = scored
  .map(p => ({
    kind: 'scored', playlistId: p.id, url: p.url, name: p.name, owner: p.owner,
    followers: p.followers, tracks: p.tracks, score: p.score, level: p.level, reason: (p.factors.find(f => f.level === 'danger') ?? p.factors[0]).label,
  }))
  .sort((a, b) => b.score - a.score)
const flagged = rows.filter(r => bandFor(r.score) !== 'low').length
const scan = { report: { rows, flagged, scanned: rows.length, scannedAt: '2026-12-22T00:00:00.000Z' }, streamFarm: {}, overCap: 0 }

const files = {
  'check-high.txt': formatCheck(report(scored[0])),
  'check-low.txt': formatCheck(report(scored[2])),
  'warning-scan.txt': formatScan(scan),
  'distributor-reply.txt': distributorReply(scan.report, { artistName: 'Example Artist', trackName: 'Example Track', distributor: 'Example Distributor' }),
}
for (const [name, text] of Object.entries(files)) {
  writeFileSync(new URL(name, import.meta.url), `${NOTICE}${text.trimEnd()}\n`)
}
