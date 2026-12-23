/**
 * Measures the scorer against playlists you have labelled yourself.
 *
 *   npm run build && npm run eval -- path/to/labelled.json
 *
 * The file is a list of { label, evidence, input }: label is "bot" or "human",
 * evidence is "strong", "medium" or "weak", and input is what scoreWithHistory
 * takes. Keep real playlists out of this repo: *.eval.json is ignored by git.
 *
 * It prints counts and never a playlist name, so the output is safe to share.
 * Nothing is fetched. The built-in corpus in test/ checks that the scorer does
 * what it was designed to do; only a file like this can say how often it is
 * right about real playlists.
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { scoreWithHistory } from '../dist/index.js'

const FLAGGED_AT = 25
const EVIDENCE = ['strong', 'medium', 'weak']

function validate(row, index) {
  const problem =
    !['bot', 'human'].includes(row?.label) ? 'label must be "bot" or "human"'
    : !EVIDENCE.includes(row.evidence) ? 'evidence must be "strong", "medium" or "weak"'
    : !Number.isFinite(row.input?.followers) || !Number.isFinite(row.input?.tracks) ? 'input needs followers and tracks'
    : !Array.isArray(row.input.trackPopularity) ? 'input needs trackPopularity, or the listening signal cannot run'
    : null
  if (problem) throw new Error(`Row ${index + 1}: ${problem}.`)
}

function count(rows) {
  const flagged = row => scoreWithHistory(row.input).score >= FLAGGED_AT
  const bots = rows.filter(r => r.label === 'bot')
  const humans = rows.filter(r => r.label === 'human')
  return {
    bots: bots.length,
    missed: bots.filter(r => !flagged(r)).length,
    humans: humans.length,
    falseAlarms: humans.filter(flagged).length,
  }
}

export function evaluate(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('The file must hold a list with at least one playlist.')
  rows.forEach(validate)
  return {
    all: count(rows),
    ...Object.fromEntries(EVIDENCE.map(level => [level, count(rows.filter(r => r.evidence === level))])),
  }
}

export function render(result) {
  const line = ([name, c]) =>
    `${name.padEnd(8)} missed ${c.missed} of ${c.bots} labelled bot, false alarms on ${c.falseAlarms} of ${c.humans} labelled human`
  return [`Flagged means a score of ${FLAGGED_AT} or more.`, ...Object.entries(result).map(line)].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error('Give the path to a labelled JSON file.')
    console.log(render(evaluate(JSON.parse(readFileSync(process.argv[2], 'utf8')))))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
