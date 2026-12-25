/**
 * How the tool behaves when Spotify is slow, busy, down or sends less than it
 * used to. The rule under test: a playlist nobody could read never gets a score.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOW_LISTENING_LABEL } from '../src/bot-scorer.js'
import { checkPlaylist, scanWarningPlaylists } from '../src/check.js'

const CREDS = { spotifyClientId: 'id', spotifyClientSecret: 'secret' }
const ID = '1PmwMQY86pJuAm7veFt3u2'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })
const token = () => json({ access_token: 'tok', token_type: 'Bearer', expires_in: 3600 })
const track = (popularity?: number) => ({ is_local: false, track: { type: 'track', popularity, artists: [{ id: 'a' }] } })
const many = (n: number, make: (i: number) => unknown) => Array.from({ length: n }, (_, i) => make(i))

function body(tracks: unknown, overrides: object = {}) {
  return {
    id: ID,
    name: 'Made Up List',
    description: 'A made-up playlist for a test',
    followers: { total: 60_001 },
    tracks,
    owner: { id: 'c', display_name: 'C' },
    ...overrides,
  }
}

/** Answers playlist requests from a queue, repeating the last reply. */
function stub(playlistReplies: Array<() => Response | Promise<Response>>, tokenReply: () => Response | Promise<Response> = token) {
  let playlistCalls = 0
  let tokenCalls = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.startsWith('https://accounts.spotify.com')) {
        tokenCalls++
        return tokenReply()
      }
      if (url.includes('/v1/artists')) return json({ artists: [] })
      return playlistReplies[Math.min(playlistCalls++, playlistReplies.length - 1)]()
    }),
  )
  return { playlistCalls: () => playlistCalls, tokenCalls: () => tokenCalls }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const good = () => json(body({ total: 30, items: many(30, () => track(40)) }))

describe('a reply without enough data gets no score', () => {
  it.each([
    ['the track list is left out', { total: 300 }],
    ['the track list is empty but the count is not', { total: 300, items: [] }],
    ['only a few of many tracks carry a popularity', { total: 100, items: many(100, i => track(i < 5 ? 40 : undefined)) }],
    ['each track moves to a new field name', { total: 30, items: many(30, () => ({ is_local: false, item: { type: 'track', popularity: 1 } })) }],
    ['the track type is left out', { total: 30, items: many(30, () => ({ track: { popularity: undefined } })) }],
    ['the track count is negative', { total: -1, items: [] }],
  ])('when %s', async (_, tracks) => {
    stub([() => json(body(tracks))])
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'no_data' })
  })

  it.each([
    ['a small playlist with one unreadable track', { total: 10, items: many(10, i => track(i ? 40 : undefined)) }],
    ['a podcast playlist', { total: 25, items: many(25, () => ({ track: { type: 'episode' } })) }],
    ['a playlist whose tracks were all removed', { total: 30, items: many(30, () => ({ track: null })) }],
  ])('but %s still scores', async (_, tracks) => {
    stub([() => json(body(tracks))])
    await expect(checkPlaylist(ID, CREDS)).resolves.toMatchObject({ level: 'low' })
  })
})

describe('replaced and withdrawn tracks', () => {
  const replaced = (i: number) => ({
    is_local: false,
    track: { id: `new${i}`, type: 'track', popularity: 0, is_playable: true, linked_from: { id: `old${i}` }, artists: [] },
  })
  const withdrawn = () => ({ is_local: false, track: { id: 'gone', type: 'track', popularity: 0, is_playable: false, artists: [] } })
  const unplayed = () => ({ is_local: false, track: { id: 'x', type: 'track', popularity: 0, is_playable: true, artists: [] } })

  /** `newer` answers for the newer copies of replaced tracks. */
  function stubTracks(items: unknown[], newer: (ids: string[]) => Response = ids => json({ tracks: ids.map(id => ({ id, popularity: 45 })) })) {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      urls.push(input)
      if (input.startsWith('https://accounts')) return token()
      if (input.includes('/v1/artists')) return json({ artists: [] })
      if (input.includes('/v1/tracks?')) return newer(new URL(input).searchParams.get('ids')!.split(','))
      return json(body({ total: items.length, items }))
    }))
    return { lookups: () => urls.filter(u => u.includes('/v1/tracks?')), playlist: () => urls.find(u => u.includes('/v1/playlists/'))! }
  }
  const labels = async () => (await checkPlaylist(ID, CREDS)).factors.map(f => f.label)

  it('reads the newer copy, so a genuine playlist of re-released tracks is not flagged', async () => {
    const calls = stubTracks(many(80, replaced))
    expect(await labels()).not.toContain(LOW_LISTENING_LABEL)
    expect(calls.lookups()).toHaveLength(2)
    expect(calls.playlist()).toContain('market=GB')
    expect(calls.playlist()).toContain('linked_from(id)')
  })

  it('still flags a playlist whose newer copies are not played either', async () => {
    stubTracks(many(40, replaced), ids => json({ tracks: ids.map(id => ({ id, popularity: 0 })) }))
    expect(await labels()).toContain(LOW_LISTENING_LABEL)
  })

  it('still flags a playlist of playable tracks nobody plays, with no extra request', async () => {
    const calls = stubTracks(many(40, unplayed))
    expect(await labels()).toContain(LOW_LISTENING_LABEL)
    expect(calls.lookups()).toHaveLength(0)
  })

  it('leaves withdrawn tracks out of the listening signal', async () => {
    stubTracks([...many(60, withdrawn), ...many(30, () => track(40))])
    expect(await labels()).not.toContain(LOW_LISTENING_LABEL)
  })

  it.each([
    ['is refused', () => json({}, 403)],
    ['fails', () => { throw new Error('down') }],
    ['comes back empty', () => json({ tracks: [null] })],
  ])('gives no score, not a false alarm, when the lookup %s', async (_, newer) => {
    stubTracks(many(40, replaced), newer)
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'no_data' })
  })
})

describe('requests to Spotify', () => {
  it('retries once after a server error', async () => {
    const calls = stub([() => new Response('', { status: 502 }), good])
    await expect(checkPlaylist(ID, CREDS)).resolves.toMatchObject({ score: 0 })
    expect(calls.playlistCalls()).toBe(2)
  })

  it('waits out a short rate limit, then answers', async () => {
    const calls = stub([() => json({}, 429, { 'retry-after': '0' }), good])
    await expect(checkPlaylist(ID, CREDS)).resolves.toMatchObject({ score: 0 })
    expect(calls.playlistCalls()).toBe(2)
  })

  it('does not press on through a long rate limit', async () => {
    const calls = stub([() => json({}, 429, { 'retry-after': '3600' }), good])
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
    expect(calls.playlistCalls()).toBe(1)
  })

  it('stops after one retry', async () => {
    const calls = stub([() => new Response('', { status: 503 })])
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
    expect(calls.playlistCalls()).toBe(2)
  })

  it('gives up on a reply that never comes', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('timed out', 'TimeoutError')))
    vi.stubGlobal('fetch', vi.fn((_: string, init: RequestInit) => {
      if (!init.signal) return new Promise<Response>(() => {})
      return Promise.reject(init.signal.reason)
    }))
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
  })

  it('reports a reply that is not JSON as Spotify being unavailable', async () => {
    stub([() => new Response('<html>busy</html>')])
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
  })
})

describe('signing in to Spotify', () => {
  it.each([400, 401])('says the credentials were rejected on a %i, and does not echo them', async status => {
    stub([good], () => json({ error: 'invalid_client' }, status))
    const error = await checkPlaylist(ID, CREDS).catch(e => e)
    expect(error).toMatchObject({ name: 'SpotifyConfigError' })
    expect(error.message).toContain('rejected these credentials')
    expect(error.message).not.toContain('secret')
  })

  it('reports an outage while signing in as an outage, for a check and a scan', async () => {
    stub([good], () => new Response('', { status: 503 }))
    await expect(checkPlaylist(ID, CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
    await expect(scanWarningPlaylists([ID], CREDS)).rejects.toMatchObject({ code: 'spotify_unavailable' })
  })
})

it('one bad playlist in a scan does not cost the others their scores', async () => {
  const other = 'x'.repeat(22)
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (input.startsWith('https://accounts')) return token()
    if (input.includes('/v1/artists')) throw new Error('artist lookup down')
    return input.includes(other) ? json(body({ total: 9 })) : good()
  }))
  const { report } = await scanWarningPlaylists([ID, other], CREDS)
  expect(report.rows.map(r => (r.kind === 'scored' ? r.score : r.why))).toEqual([0, 'no_data'])
})
