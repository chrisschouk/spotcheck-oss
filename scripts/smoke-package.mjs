/**
 * Installs the package the way a user gets it, then runs it.
 *
 * The unit tests read src/. This packs the tarball npm would publish, installs
 * it into an empty folder and checks the command line tool, the library import
 * and the MCP server, so a missing file or dependency fails here and not on
 * someone's machine. It makes no Spotify calls. Run `npm run build` first.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { version, name } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const dir = mkdtempSync(join(tmpdir(), 'spotcheck-smoke-'))

const env = { ...process.env, SPOTIFY_CLIENT_ID: '', SPOTIFY_CLIENT_SECRET: '', TYPESAFE_API_KEY: '' }
const spotcheck = (args, input) =>
  spawnSync(process.execPath, [join(dir, 'node_modules', name, 'dist/cli.js'), ...args], { env, input, encoding: 'utf8', timeout: 15_000 })

function mcpReplies() {
  const messages = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '0' } } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ]
  const input = messages.map(m => `${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`).join('')
  return spotcheck(['mcp'], input).stdout.trim().split('\n').map(line => JSON.parse(line))
}

try {
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', dir], { cwd: root, encoding: 'utf8' }))
  writeFileSync(join(dir, 'package.json'), '{"private":true,"type":"module"}')
  execFileSync('npm', ['install', '--no-audit', '--no-fund', join(dir, packed.filename)], { cwd: dir, stdio: 'ignore' })

  assert.equal(spotcheck(['--version']).stdout.trim(), version)
  assert.equal(spotcheck(['--help']).status, 0)
  assert.equal(spotcheck([]).status, 2, 'no arguments is a usage error')

  const noKeys = spotcheck(['1PmwMQY86pJuAm7veFt3u2'])
  assert.equal(noKeys.status, 1)
  assert.match(noKeys.stderr, /SPOTIFY_CLIENT_ID/)
  const badLink = spotcheck(['https://open.spotify.com/track/x'])
  assert.equal(badLink.status, 1)
  assert.equal(badLink.stdout, '', 'a failed check prints no report')

  const script = `import { scoreWithHistory } from '${name}'; console.log(scoreWithHistory({ followers: 5, tracks: 5, description: 'A made-up list' }).level)`
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, encoding: 'utf8' }).trim(), 'low')

  const [hello, list] = mcpReplies()
  assert.deepEqual(hello.result.serverInfo, { name: 'spotcheck', version })
  assert.deepEqual(list.result.tools.map(t => t.name), ['check_playlist', 'scan_warning_playlists'])

  console.log(`ok: ${name}@${version} installs and runs (${packed.files.length} files)`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
