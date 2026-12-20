import { describe, expect, it } from 'vitest'
import { isAgentAuthor } from './authors'

describe('isAgentAuthor', () => {
  it('recognises agent and model names', () => {
    for (const name of ['Claude', 'claude-opus-4.6', 'Codex', 'GPT-5', 'research-agent', 'Nabu Bot', 'AI']) {
      expect(isAgentAuthor(name), name).toBe(true)
    }
  })

  it('leaves human names alone, including ones that contain agent words', () => {
    for (const name of ['Timi', 'Aidan', 'Claudette', 'Abbot', 'Maia']) {
      expect(isAgentAuthor(name), name).toBe(false)
    }
  })
})
