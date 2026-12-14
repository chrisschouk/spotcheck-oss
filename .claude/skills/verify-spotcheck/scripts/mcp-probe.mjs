// Starts `spotcheck mcp` over stdio, runs the MCP handshake and lists the tools.
// Needs no Spotify credentials. Run from the repo root after `npm run build`:
//   node .claude/skills/verify-spotcheck/scripts/mcp-probe.mjs
import { spawn } from 'node:child_process'

const child = spawn('node', ['dist/cli.js', 'mcp'], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { PATH: process.env.PATH },
})
const send = msg => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
const timer = setTimeout(() => {
  console.error('FAIL: no response within 8 seconds')
  child.kill()
  process.exitCode = 1
}, 8000)

let buf = ''
child.stdout.on('data', chunk => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i)
    buf = buf.slice(i + 1)
    if (!line.trim()) continue
    const m = JSON.parse(line)
    if (m.id === 1) {
      console.log('server', JSON.stringify(m.result.serverInfo))
      send({ method: 'notifications/initialized' })
      send({ id: 2, method: 'tools/list' })
    } else if (m.id === 2) {
      console.log('tools', m.result.tools.map(t => t.name).join(','))
      clearTimeout(timer)
      child.kill()
    }
  }
})
send({
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'probe', version: '0' } },
})
