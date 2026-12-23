/**
 * Rules the scorer and its wording must keep for any playlist, not only the
 * examples in the corpus. The random playlists come from a fixed seed, so a
 * failure repeats.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bandFor, scoreWithHistory, type ScoreInput } from '../src/bot-scorer.js'
import type { CheckReport } from '../src/check.js'
import { formatCheck, formatScan } from '../src/format.js'
import { combineWithJev } from '../src/playlist-verdict.js'
import { buildReport, distributorReply, reasonFor, removalRequest, type ScoredRow } from '../src/warning-scan.js'
import { CORPUS } from './bot-scorer-corpus.js'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function randomPlaylists(count: number): ScoreInput[] {
  let seed = 20261223
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const pick = <T>(options: T[]) => options[Math.floor(random() * options.length)]
  return Array.from({ length: count }, () => ({
    name: pick(['Chill Vibes', 'Leeds Bands', 'lofi study', '', undefined]),
    description: pick([null, '', 'short', 'A longer description of the list']),
    followers: pick([0, 1, 999, 1000, 9_999, 10_000, 50_001, 1_000_000, Math.floor(random() * 200_000)]),
    tracks: pick([0, 1, 3, 40, 5_000]),
    trackPopularity: Array.from({ length: pick([0, 19, 20, 100]) }, () => Math.floor(random() * 101)),
  }))
}
const PLAYLISTS = randomPlaylists(2_000)

describe('for any playlist', () => {
  it('the score is a whole number from 0 to 100, its band matches, and it always gives a reason', () => {
    for (const input of PLAYLISTS) {
      const { score, level, factors } = scoreWithHistory(input)
      expect(Number.isInteger(score) && score >= 0 && score <= 100, JSON.stringify(input)).toBe(true)
      expect(level).toBe(bandFor(score))
      expect(factors.length).toBeGreaterThan(0)
    }
  })

  it('an audience that listens never scores higher than one that does not', () => {
    for (const input of PLAYLISTS) {
      const withPopularity = (value: number) => scoreWithHistory({ ...input, trackPopularity: Array(50).fill(value) }).score
      expect(withPopularity(60), JSON.stringify(input)).toBeLessThanOrEqual(withPopularity(0))
    }
  })

  it('adding a description never raises the score', () => {
    for (const input of PLAYLISTS) {
      const described = scoreWithHistory({ ...input, description: 'A clear description of this list' })
      expect(described.score).toBeLessThanOrEqual(scoreWithHistory(input).score)
    }
  })

  it('Jev never lowers a score, and never touches a small playlist', () => {
    for (const input of PLAYLISTS) {
      const base = scoreWithHistory(input)
      for (const probability of [0, 0.3, 0.6, 1]) {
        const { score } = combineWithJev(base, { status: 'ok', probability }, input.followers)
        expect(score).toBeGreaterThanOrEqual(base.score)
        if (input.followers < 1_000) expect(score).toBe(base.score)
      }
    }
  })
})

describe('the README scoring table', () => {
  const rows = [...read('README.md').matchAll(/^\| ([^|]+) \| [^|]+ \| (\d+) \|$/gm)].map(m => ({ label: m[1], points: Number(m[2]) }))

  it('gives each signal the points the scorer gives it', () => {
    const source = read('src/bot-scorer.ts')
    const scored = [...source.matchAll(/label: (?:'([^']+)'|LOW_LISTENING_LABEL),[\s\S]*?points: (\d+)/g)]
      .map(m => ({ label: m[1] ?? "Followers don't seem to listen", points: Number(m[2]) }))
      .filter(s => s.points > 0)
    const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.sort(byLabel)).toEqual(scored.sort(byLabel))
  })
})

/** Wording that claims proof the data cannot give. */
const OVERCLAIM = /\b(?:is|are) (?:a )?(?:bot farms?|botted|fake|fraud(?:ulent)?)\b|spotify (?:has )?flagged (?:this|it)|\b(?:proves?|confirmed|guaranteed?)\b(?! that the playlist is real)/i

describe('wording', () => {
  const rows: ScoredRow[] = CORPUS.map((row, i) => {
    const { score, level, factors } = scoreWithHistory(row.input)
    return {
      kind: 'scored', playlistId: `p${i}`, url: `https://open.spotify.com/playlist/p${i}`, name: 'Sample', owner: 'Curator',
      followers: row.input.followers, tracks: row.input.tracks, score, level, reason: reasonFor(factors),
    }
  })

  it('no report calls a playlist fake or claims proof', () => {
    for (const { input } of CORPUS) {
      const result = scoreWithHistory(input)
      const report: CheckReport = {
        ...result,
        playlist: { id: 'x', name: 'Sample', url: 'u', owner: 'Curator', description: null, followers: input.followers, tracks: input.tracks },
        jev: { status: 'unavailable', reason: 'auth' },
        streamFarm: null,
      }
      expect(formatCheck(report)).not.toMatch(OVERCLAIM)
    }
  })

  it('no scan report or drafted message does either', () => {
    const report = buildReport(rows)
    expect(formatScan({ report, streamFarm: {}, overCap: 0 })).not.toMatch(OVERCLAIM)
    const fields = { artistName: 'A', trackName: 'T', distributor: 'D' }
    expect(removalRequest(rows[0], fields)).not.toMatch(OVERCLAIM)
    // The artist's own statement about not buying guaranteed streams is theirs to make.
    const reply = distributorReply(report, fields).replace('or used any service that guarantees streams', '')
    expect(reply).not.toMatch(OVERCLAIM)
  })

  it('the check itself catches the claims it is for', () => {
    for (const claim of ['This playlist is a bot farm.', 'It is botted', 'Spotify flagged this playlist', 'This proves fraud']) {
      expect(claim).toMatch(OVERCLAIM)
    }
  })

  it('every public skill sets hard rules for the agent using it', () => {
    for (const skill of readdirSync(new URL('../skills', import.meta.url))) {
      expect(read(`skills/${skill}/SKILL.md`), skill).toMatch(/^## Hard rules$/m)
    }
  })
})
