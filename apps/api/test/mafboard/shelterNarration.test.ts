import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NarrationCache, narrationParts, narrationTag, synthesizeNarration } from '../../src/modules/mafboard/shelter/narration.js'
import type { EpilogueStory } from '../../src/modules/mafboard/shelter/epilogue.js'

const STORY: EpilogueStory = {
  outcome: 'partial',
  headline: 'Оспа за «дверью»',
  verdict: 'Хватило не всем.',
  story: ['Первый абзац.', 'Второй абзац.'],
  people: [
    { name: 'Аня', fate: 'survived', role: 'Чинила', story: 'Аня держала свет.' },
    { name: 'Тимур', fate: 'outside', role: 'Ушёл', story: '' },
  ],
}

const pcm = (samples: number) => Buffer.alloc(samples * 2, 1)

describe('озвучка итога', () => {
  it('читает заголовок, рассказ и истории игроков, без кавычек', () => {
    assert.deepEqual(narrationParts(STORY), ['Оспа за дверью.', 'Первый абзац.', 'Второй абзац.', 'Аня. Аня держала свет.'])
  })

  it('метка меняется вместе с текстом', () => {
    assert.equal(narrationTag(STORY), narrationTag({ ...STORY }))
    assert.notEqual(narrationTag(STORY), narrationTag({ ...STORY, headline: 'Другое' }))
    assert.match(narrationTag(STORY), /^[0-9a-f]{12}$/)
  })

  it('склеивает куски по порядку в один WAV с паузами', async () => {
    const asked: string[] = []
    const fake = (async (_url: string, init: RequestInit) => {
      const input = JSON.parse(String(init.body)).input as string
      asked.push(input)
      return new Response(JSON.stringify({ audio: pcm(100).toString('base64') }), { status: 200 })
    }) as typeof fetch
    const audio = await synthesizeNarration(STORY, fake, async () => 'tai-key')
    assert.ok(audio)
    assert.equal(audio.subarray(0, 4).toString(), 'RIFF')
    const pause = Math.round(24_000 * 0.6) * 2
    assert.equal(audio.length, 44 + 4 * 200 + 3 * pause)
    assert.equal(asked.length, 4)
  })

  it('без ключа ничего не озвучивает', async () => {
    let calls = 0
    const fake = (async () => { calls++; return new Response('{}') }) as unknown as typeof fetch
    assert.equal(await synthesizeNarration(STORY, fake, async () => ''), null)
    assert.equal(calls, 0)
  })

  it('кэш синтезирует один раз, неудачу — повторяет', async () => {
    let calls = 0
    let ok = false
    const cache = new NarrationCache(async () => { calls++; return ok ? Buffer.from('x') : null })
    assert.equal(await cache.get('t', STORY), null)
    ok = true
    const [a, b] = await Promise.all([cache.get('t', STORY), cache.get('t', STORY)])
    assert.equal(a, b)
    assert.equal(calls, 2)
  })
})
