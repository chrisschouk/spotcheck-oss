/**
 * Spotify helpers, using the client-credentials grant. Public playlist data
 * only: no user sign-in and no access to anyone's private library.
 */

import { LISTENING_MIN_TRACKS_SAMPLED } from './bot-scorer.js'

export type SpotifyCredentials = { spotifyClientId: string; spotifyClientSecret: string }

export class SpotifyConfigError extends Error {
  constructor(
    message = 'Spotify credentials missing. Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET from a Spotify developer app.',
  ) {
    super(message)
    this.name = 'SpotifyConfigError'
  }
}

export const REQUEST_TIMEOUT_MS = 10_000
const RETRY_DELAY_MS = 300
/** A longer wait than this is Spotify asking us to stop, so the error is reported instead. */
const MAX_RETRY_AFTER_MS = 5_000

/** How long to wait before the one retry, or null when a retry would not help. */
function retryDelay(response: Response): number | null {
  if (response.status >= 500) return RETRY_DELAY_MS
  if (response.status !== 429) return null
  const wait = Number(response.headers.get('retry-after') ?? 1) * 1000
  return wait >= 0 && wait <= MAX_RETRY_AFTER_MS ? wait : null
}

/**
 * Every request to Spotify goes through here: it gives up after
 * REQUEST_TIMEOUT_MS, so a stalled reply cannot hang a check, and it retries
 * once after a server error or a short rate limit.
 */
async function spotifyFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const attempt = () => fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  const response = await attempt()
  const delay = retryDelay(response)
  if (delay === null) return response
  await new Promise(resolve => setTimeout(resolve, delay))
  return attempt()
}

export async function getClientCredentialsToken(
  credentials: Partial<SpotifyCredentials>,
): Promise<{ access_token: string; token_type: string; expires_in: number }> {
  const { spotifyClientId: clientId, spotifyClientSecret: clientSecret } = credentials
  if (!clientId || !clientSecret) throw new SpotifyConfigError()

  const response = await spotifyFetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  })
  if (response.status === 400 || response.status === 401) {
    throw new SpotifyConfigError('Spotify rejected these credentials. Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.')
  }
  if (!response.ok) throw new SpotifyApiError(response.status, await response.text())
  return response.json() as Promise<{ access_token: string; token_type: string; expires_in: number }>
}

/** Error from a non-OK Spotify response, carrying the upstream status. */
export class SpotifyApiError extends Error {
  status: number
  constructor(status: number, detail: string) {
    super(`Spotify request failed (${status}): ${detail}`)
    this.name = 'SpotifyApiError'
    this.status = status
  }
}

/**
 * Spotify answered, but without the fields the score is built from. Scoring
 * the gaps as zeroes would report "no red flags" for a playlist nobody read.
 */
export class SpotifyDataError extends Error {
  constructor() {
    super(PLAYLIST_NO_DATA_MESSAGE)
    this.name = 'SpotifyDataError'
  }
}

/** The playlist has no tracks, so there is nothing to score, whatever its follower count. */
export class EmptyPlaylistError extends Error {
  constructor() {
    super(PLAYLIST_EMPTY_MESSAGE)
    this.name = 'EmptyPlaylistError'
  }
}

export type PlaylistFull = {
  id: string
  name: string | null
  description: string | null
  public: boolean | null
  followers: { total: number }
  tracks: { total: number }
  /** Popularity of the playable tracks on the first page of items (up to 100). */
  trackPopularity: number[]
  /** The same playable tracks with their first artist and when they were added. */
  trackItems: TrackItem[]
  images: Array<{ url: string }>
  owner: {
    id?: string
    display_name: string | null
    external_urls?: { spotify?: string }
  }
  external_urls?: { spotify?: string }
}

export type TrackItem = { popularity: number; artistId: string | null; addedAt: string | null }

type PlaylistItem = {
  is_local?: unknown
  added_at?: unknown
  track?: {
    id?: unknown
    type?: unknown
    popularity?: unknown
    /** Present when Spotify plays a newer copy in place of the track the curator added. */
    linked_from?: unknown
    is_playable?: unknown
    artists?: Array<{ id?: unknown }>
  } | null
}

/** Local files, episodes and removed tracks carry no meaningful popularity. */
function trackItems(items: unknown): TrackItem[] {
  if (!Array.isArray(items)) return []
  return (items as Array<PlaylistItem | null>).flatMap(item => {
    const popularity = item?.track?.popularity
    if (!isPlayableTrack(item) || typeof popularity !== 'number') return []
    const artistId = item?.track?.artists?.[0]?.id
    return [{
      popularity,
      artistId: typeof artistId === 'string' ? artistId : null,
      addedAt: typeof item?.added_at === 'string' ? item.added_at : null,
    }]
  })
}

function isPlayableTrack(item: PlaylistItem | null): boolean {
  return item?.is_local !== true && item?.track?.type === 'track'
}

/** An item that is, or could be, a playable track. One whose shape we no longer recognise counts. */
function mayBeTrack(item: PlaylistItem | null): boolean {
  if (!item || item.is_local === true || item.track === null) return false
  const type = item.track?.type
  return type === 'track' || typeof type !== 'string'
}

/**
 * True when Spotify's reply cannot support the listening signal: the track list
 * is missing, no track has a popularity, or too few do for a median when the
 * playlist has enough tracks for one. Scoring it anyway would drop that signal
 * in silence and read as "no red flags".
 */
function listeningDataMissing(tracks: { total: number; items?: unknown }): boolean {
  if (!Array.isArray(tracks.items) || tracks.items.length === 0) return tracks.total > 0
  const expected = (tracks.items as Array<PlaylistItem | null>).filter(mayBeTrack).length
  const known = trackItems(tracks.items).length
  if (expected === 0) return false
  return known === 0 || (expected >= LISTENING_MIN_TRACKS_SAMPLED && known < LISTENING_MIN_TRACKS_SAMPLED)
}

const isCount = (value: unknown): value is number => typeof value === 'number' && value >= 0

function hasScoringData(data: any): boolean {
  return isCount(data?.followers?.total) && isCount(data?.tracks?.total) && !listeningDataMissing(data.tracks)
}

const ARTISTS_PER_REQUEST = 50

/**
 * Follower counts for a set of artist ids, 50 per request (Spotify's limit).
 * Missing or failed batches are simply absent from the map: callers treat this
 * as best-effort enrichment, never as a reason to fail a check.
 */
export async function fetchArtistFollowers(ids: string[], token: string): Promise<Map<string, number>> {
  const unique = [...new Set(ids)]
  const followers = new Map<string, number>()
  for (let i = 0; i < unique.length; i += ARTISTS_PER_REQUEST) {
    const batch = unique.slice(i, i + ARTISTS_PER_REQUEST)
    const response = await spotifyFetch(`https://api.spotify.com/v1/artists?ids=${batch.join(',')}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) continue
    const data = (await response.json()) as { artists?: Array<{ id?: string; followers?: { total?: number } } | null> }
    for (const artist of data.artists ?? []) {
      if (artist?.id && typeof artist.followers?.total === 'number') followers.set(artist.id, artist.followers.total)
    }
  }
  return followers
}

/** Spotify only says which tracks were replaced or withdrawn when a request names a country. */
const MARKET = 'GB'
const TRACKS_PER_REQUEST = 50

/**
 * Popularity for a set of track ids, 50 per request (Spotify's limit). A track
 * Spotify does not answer for is absent from the map. Never throws.
 */
async function fetchTrackPopularity(ids: string[], token: string): Promise<Map<string, number>> {
  const unique = [...new Set(ids)]
  const popularity = new Map<string, number>()
  for (let i = 0; i < unique.length; i += TRACKS_PER_REQUEST) {
    const batch = unique.slice(i, i + TRACKS_PER_REQUEST)
    try {
      const response = await spotifyFetch(`https://api.spotify.com/v1/tracks?ids=${batch.join(',')}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) continue
      const data = (await response.json()) as { tracks?: Array<{ id?: string; popularity?: unknown } | null> }
      for (const track of data.tracks ?? []) {
        if (track?.id && typeof track.popularity === 'number') popularity.set(track.id, track.popularity)
      }
    } catch {
      // These tracks stay unknown, which is safer than reading them as unplayed.
    }
  }
  return popularity
}

/** The id of the newer copy, when this track reads as unplayed only because Spotify replaced it. */
function replacementId(item: PlaylistItem | null): string | null {
  const track = item?.track
  return track?.popularity === 0 && track.linked_from && typeof track.id === 'string' ? track.id : null
}

/**
 * When a label re-releases a track, Spotify plays the newer copy but reports
 * the popularity of the old one, which is 0. A withdrawn track reads 0 too.
 * Neither says anything about listeners, and enough of them made genuine
 * playlists look as if nobody played them. So a replaced track takes the newer
 * copy's popularity, and a zero that cannot be checked becomes unknown.
 */
async function withCurrentPopularity(items: unknown, token: string): Promise<unknown> {
  if (!Array.isArray(items)) return items
  const list = items as Array<PlaylistItem | null>
  const current = await fetchTrackPopularity(list.flatMap(item => replacementId(item) ?? []), token)
  return list.map(item => {
    const newer = replacementId(item)
    if (newer) return { ...item, track: { ...item?.track, popularity: current.get(newer) } }
    const withdrawn = item?.track?.popularity === 0 && item.track.is_playable === false
    return withdrawn ? { ...item, track: { ...item.track, popularity: undefined } } : item
  })
}

/**
 * Fetch the public playlist fields the scorer needs. Throws
 * SpotifyApiError (carrying the upstream status, e.g. 404 for a private/
 * deleted playlist) so a caller can map it to a clear message, and
 * SpotifyDataError when the reply lacks the fields the score needs, and
 * EmptyPlaylistError when there are no tracks.
 */
export async function fetchPlaylist(
  playlistId: string,
  token: string,
): Promise<PlaylistFull> {
  const fields =
    'id,name,description,public,followers(total),tracks(total,items(added_at,is_local,track(id,type,popularity,is_playable,linked_from(id),artists(id)))),images,owner(id,display_name,external_urls),external_urls'
  const response = await spotifyFetch(
    `https://api.spotify.com/v1/playlists/${playlistId}?market=${MARKET}&fields=${fields}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!response.ok) {
    throw new SpotifyApiError(response.status, await response.text())
  }
  const data = (await response.json()) as any
  if (data?.tracks) data.tracks.items = await withCurrentPopularity(data.tracks.items, token)
  if (!hasScoringData(data)) throw new SpotifyDataError()
  if (data.tracks.total === 0) throw new EmptyPlaylistError()
  return toPlaylistFull(data, playlistId)
}

function toPlaylistFull(data: any, playlistId: string): PlaylistFull {
  return {
    id: data.id ?? playlistId,
    name: data.name ?? null,
    description: data.description ?? null,
    public: data.public ?? null,
    followers: { total: data.followers?.total ?? 0 },
    tracks: { total: data.tracks?.total ?? 0 },
    trackPopularity: trackItems(data.tracks?.items).map(item => item.popularity),
    trackItems: trackItems(data.tracks?.items),
    images: Array.isArray(data.images) ? data.images : [],
    owner: {
      id: data.owner?.id,
      display_name: data.owner?.display_name ?? null,
      external_urls: data.owner?.external_urls,
    },
    external_urls: data.external_urls,
  }
}

/**
 * Cheap pre-filter, not the final answer: true when a playlist id sits in
 * Spotify's own reserved namespace for playlists it generates itself
 * (editorial ones like Today's Top Hits and New Music Friday, and
 * personalised ones like Discover Weekly). Real third-party playlists never
 * land in this namespace (verified: 1PmwMQY86pJuAm7veFt3u2, a 59k-follower
 * independent playlist, is outside it), so a false positive here isn't a
 * live risk. But a match still only means "worth confirming", not "is
 * Spotify's". Confirm with lookupPlaylistOwnerFromPublicPage before telling
 * anyone why their check failed.
 */
export function isSpotifyGeneratedPlaylistId(playlistId: string): boolean {
  return playlistId.startsWith('37i9dQZ')
}

export type PlaylistOwnerLookup =
  | { kind: 'owned_by_spotify' }
  | { kind: 'owned_by_other'; ownerId: string }
  | { kind: 'not_found' }
  | { kind: 'unknown' }

/**
 * Confirms who owns a playlist using Spotify's own public web page, with no
 * API token needed. It's the one check left when the authenticated API 404s
 * without a body: `fetchPlaylist` throws on a Today's Top Hits id with
 * `{"error":{"status":404,"message":"Resource not found"}}` and nothing
 * else, the same shape a genuinely deleted playlist returns, so there is no
 * owner field to read off that failure. The public page at
 * open.spotify.com/playlist/<id> carries a `music:creator` meta tag naming
 * the real owning account directly, unauthenticated.
 *
 * Verified live on 11 Sep 2026: Today's Top Hits and New Music Friday both
 * report `music:creator` as `open.spotify.com/user/spotify`; the real
 * independent playlist above reports its actual username; a genuinely
 * nonexistent id 404s the page itself, same as the API.
 *
 * Best-effort: Spotify doesn't document or support this page's markup, so a
 * layout change or a fetch failure returns `unknown` rather than a guess.
 * Callers must treat `unknown` and `owned_by_other` as "can't tell", never
 * as evidence either way.
 */
export async function lookupPlaylistOwnerFromPublicPage(
  playlistId: string,
): Promise<PlaylistOwnerLookup> {
  try {
    const response = await spotifyFetch(`https://open.spotify.com/playlist/${playlistId}`, {
      headers: {
        'User-Agent': 'spotcheck-oss (+https://github.com/chrisschouk/spotcheck-oss)',
      },
    })
    if (response.status === 404) return { kind: 'not_found' }
    if (!response.ok) return { kind: 'unknown' }
    const html = await response.text()
    const match = html.match(/name="music:creator"\s+content="https:\/\/open\.spotify\.com\/user\/([^"]+)"/)
    if (!match) return { kind: 'unknown' }
    return match[1] === 'spotify'
      ? { kind: 'owned_by_spotify' }
      : { kind: 'owned_by_other', ownerId: match[1] }
  } catch {
    return { kind: 'unknown' }
  }
}

/** Wording for a 404 on a playlist that is private or deleted. */
export const PLAYLIST_NOT_FOUND_MESSAGE = 'Playlist not found. It may be private or deleted.'

/** Wording for a playlist with no tracks. */
export const PLAYLIST_EMPTY_MESSAGE = 'This playlist has no tracks in it, so there is nothing to score.'

/** Wording for a reply that lacks the fields the score is built from. */
export const PLAYLIST_NO_DATA_MESSAGE =
  "Spotify didn't send the follower, track or popularity data the score needs, so there is no score for " +
  'this playlist. Some Spotify developer apps, mainly newer ones, no longer receive those fields.'

/** Shared wording for a 404 confirmed as Spotify's own generated playlist. */
export const SPOTIFY_GENERATED_PLAYLIST_MESSAGE =
  "Spotify doesn't make its own editorial and algorithmic playlists, such as Today's Top " +
  "Hits, New Music Friday or Discover Weekly, available to outside tools. That's a Spotify " +
  'restriction, not a problem with your link. Try a playlist that takes outside submissions ' +
  'instead. Those are the ones curators actually run, and the ones worth checking before you ' +
  'pay for a placement.'

/** Shared wording for a 404 we can neither confirm nor rule out as Spotify's own. */
export const PLAYLIST_UNVERIFIABLE_MESSAGE =
  "We couldn't check this playlist. Spotify didn't return data for it and we can't confirm " +
  "why, so this isn't necessarily a problem with your link. Try again shortly, or try a " +
  'different playlist.'

/** Extract a playlist id from a Spotify URL, URI or bare id. Null when invalid. */
export function extractPlaylistId(input: string): string | null {
  const trimmed = (input || '').trim()
  if (!trimmed) return null
  // open.spotify.com/playlist/<id> (optionally /intl-xx/ or query/hash)
  const urlMatch = trimmed.match(/playlist[/:]([a-zA-Z0-9]{22})/)
  if (urlMatch) return urlMatch[1]
  // bare 22-char base62 id
  if (/^[a-zA-Z0-9]{22}$/.test(trimmed)) return trimmed
  return null
}
