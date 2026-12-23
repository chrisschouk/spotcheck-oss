/** The local MCP server, driven by a real client over an in-memory connection. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer } from '../src/mcp.js'

const ID = '1PmwMQY86pJuAm7veFt3u2'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const PLAYLIST = {
  id: ID,
  name: 'Made Up List',
  description: '',
  followers: { total: 60_000 },
  tracks: { total: 30, items: Array.from({ length: 30 }, () => ({ track: { type: 'track', popularity: 1 } })) },
  owner: { id: 'c', display_name: 'Made Up Curator' },
}

function stubSpotify(playlist: unknown, status = 200) {
  const mock = vi.fn(async (url: string) =>
    String(url).startsWith('https://accounts') ? json({ access_token: 'tok', expires_in: 3600 }) : json(playlist, status),
  )
  vi.stubGlobal('fetch', mock)
  return mock
}

async function connect() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' })
  await Promise.all([createServer().connect(serverSide), client.connect(clientSide)])
  return client
}

async function call(name: string, args: Record<string, unknown>) {
  const result = await (await connect()).callTool({ name, arguments: args })
  return { isError: result.isError === true, text: (result.content as Array<{ text: string }>)[0].text }
}

beforeEach(() => {
  vi.stubEnv('SPOTIFY_CLIENT_ID', 'id')
  vi.stubEnv('SPOTIFY_CLIENT_SECRET', 'secret')
  vi.stubEnv('TYPESAFE_API_KEY', '')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('MCP server', () => {
  it('lists two read-only tools without calling Spotify', async () => {
    const fetchMock = stubSpotify(PLAYLIST)
    const { tools } = await (await connect()).listTools()
    expect(tools.map(t => t.name)).toEqual(['check_playlist', 'scan_warning_playlists'])
    expect(tools.every(t => t.annotations?.readOnlyHint === true)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers a check and a scan with a readable report', async () => {
    stubSpotify(PLAYLIST)
    const check = await call('check_playlist', { url: ID })
    expect(check).toMatchObject({ isError: false })
    expect(check.text).toContain('Risk: High (50/100)')
    const scan = await call('scan_warning_playlists', { links: `${ID} nonsense` })
    expect(scan.text).toContain('Scanned 1 playlist')
    expect(scan.text).toContain('Skipped nonsense')
  })

  it.each([
    ['a link that is not a playlist', PLAYLIST, 200, 'https://open.spotify.com/track/x', 'valid Spotify playlist link'],
    ['a deleted playlist', {}, 404, ID, 'not found'],
    ['a reply without scoring data', { ...PLAYLIST, tracks: { total: 30 } }, 200, ID, 'there is no score'],
  ])('marks %s as an error, with no risk level', async (_, playlist, status, url, message) => {
    stubSpotify(playlist, status)
    const result = await call('check_playlist', { url })
    expect(result.isError).toBe(true)
    expect(result.text).toContain(message)
    expect(result.text).not.toContain('Risk:')
  })

  it('names the missing credentials without calling Spotify', async () => {
    vi.stubEnv('SPOTIFY_CLIENT_ID', '')
    const fetchMock = stubSpotify(PLAYLIST)
    const result = await call('check_playlist', { url: ID })
    expect(result).toMatchObject({ isError: true })
    expect(result.text).toContain('SPOTIFY_CLIENT_ID')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
