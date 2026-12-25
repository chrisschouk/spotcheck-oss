import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain script with no type declarations
import { evaluate, render } from '../scripts/eval.mjs'

const listening = Array(30).fill(50)
const silent = Array(30).fill(1)
const row = (label: string, evidence: string, trackPopularity: number[]) => ({
  label,
  evidence,
  input: { name: 'Private Name', description: 'A made-up playlist', followers: 60_001, tracks: 300, trackPopularity },
})

describe('eval script', () => {
  const rows = [
    row('bot', 'strong', silent),
    row('bot', 'weak', listening),
    row('human', 'strong', listening),
    row('human', 'medium', silent),
  ]

  it('counts misses and false alarms, overall and by evidence', () => {
    const result = evaluate(rows)
    expect(result.all).toEqual({ bots: 2, missed: 1, humans: 2, falseAlarms: 1 })
    expect(result.strong).toEqual({ bots: 1, missed: 0, humans: 1, falseAlarms: 0 })
    expect(result.weak).toEqual({ bots: 1, missed: 1, humans: 0, falseAlarms: 0 })
  })

  it('never prints a playlist name', () => {
    expect(render(evaluate(rows))).not.toContain('Private Name')
  })

  it('refuses a row it cannot judge fairly', () => {
    expect(() => evaluate([])).toThrow(/at least one/)
    expect(() => evaluate([{ ...rows[0], label: 'maybe' }])).toThrow(/Row 1: label/)
    expect(() => evaluate([{ ...rows[0], input: { followers: 1, tracks: 1 } }])).toThrow(/trackPopularity/)
  })
})
