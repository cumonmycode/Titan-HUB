import { createHash } from 'node:crypto'
import type { EpilogueStory } from './epilogue.js'
import type { ShelterGame } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Озвучка итога партии для ведущего. Тот же ключ Polza, что у Tai; голос — готовый
// низкий мужской Gemini TTS «Charon» (свой голос по записи Polza не умеет).
// Текст режем на абзацы и озвучиваем параллельно, PCM склеиваем с паузами в один WAV.
// Готовый файл держим в памяти: пара последних итогов, после перезапуска — заново.
// ─────────────────────────────────────────────────────────────────────────────

const MODEL = (process.env['SHELTER_NARRATION_MODEL'] ?? '').trim() || 'google/gemini-3.8-flash-tts'
const VOICE = (process.env['SHELTER_NARRATION_VOICE'] ?? '').trim() || 'Charon'
const POLZA_BASE = (process.env['POLZA_BASE_URL'] ?? '').trim().replace(/^["']|["']$/g, '') || 'https://polza.ai/api/v1'
const SAMPLE_RATE = 24_000
const PAUSE_SEC = 0.6
const PARALLEL = 4
const TIMEOUT_MS = 60_000
const CACHE_SIZE = 6

type Fetch = typeof fetch
type KeySource = () => Promise<string>

/** Что читает рассказчик: заголовок, общий рассказ, затем судьба каждого игрока. */
export function narrationParts(story: EpilogueStory): string[] {
  const clean = (s: string) => s.replace(/[«»"*#]/g, '').replace(/\s+/g, ' ').trim()
  return [
    `${clean(story.headline)}.`,
    ...story.story.map(clean),
    ...story.people.filter((p) => p.story).map((p) => `${clean(p.name)}. ${clean(p.story)}`),
  ].filter((s) => s.length > 1)
}

/** Адрес файла озвучки: метка меняется вместе с текстом итога. */
export function narrationUrl(game: ShelterGame): string | null {
  const e = game.epilogue
  if (game.phase !== 'final' || e?.status !== 'ready') return null
  const base = (process.env['MAFBOARD_SHELTER_API_BASE'] ?? 'https://api.mafboard.com').trim().replace(/\/+$/, '')
  return `${base}/v1/shelter/games/${game.code}/epilogue/${narrationTag(e)}.wav`
}

export function narrationTag(story: EpilogueStory): string {
  return createHash('sha1').update(`${MODEL}:${VOICE}:${narrationParts(story).join('\n')}`).digest('hex').slice(0, 12)
}

async function taiApiKey(): Promise<string> {
  const [{ db }, { resolveApiKey }] = await Promise.all([import('@titan/database'), import('../../ai/tai/llm.js')])
  return resolveApiKey(db)
}

/** Один кусок → PCM 16 бит моно 24 кГц. Gemini отдаёт сырой PCM в base64; WAV — снимаем заголовок. */
async function speakPart(apiKey: string, text: string, fetchImpl: Fetch): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(`${POLZA_BASE}/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: MODEL, voice: VOICE, input: text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!res.ok) {
        console.error('[shelter] narration', res.status, (await res.text().catch(() => '')).slice(0, 200))
        continue
      }
      const body = (await res.json()) as { audio?: string }
      if (!body.audio) continue
      const bytes = Buffer.from(body.audio, 'base64')
      return bytes.subarray(0, 4).toString() === 'RIFF' ? bytes.subarray(44) : bytes
    } catch (error) {
      console.error('[shelter] narration failed', error)
    }
  }
  return null
}

function wav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

/** Весь итог → WAV. null — не озвучилось ни одного куска или нет ключа. */
export async function synthesizeNarration(story: EpilogueStory, fetchImpl: Fetch = fetch, apiKeyOf: KeySource = taiApiKey): Promise<Buffer | null> {
  const apiKey = await apiKeyOf().catch(() => '')
  if (!apiKey) return null
  const parts = narrationParts(story)
  const pcm: (Buffer | null)[] = new Array(parts.length).fill(null)
  let next = 0
  const worker = async () => {
    while (next < parts.length) {
      const index = next++
      pcm[index] = await speakPart(apiKey, parts[index]!, fetchImpl)
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, parts.length) }, worker))
  const spoken = pcm.filter((b): b is Buffer => !!b && b.length > 0)
  if (!spoken.length) return null
  const pause = Buffer.alloc(Math.round(SAMPLE_RATE * PAUSE_SEC) * 2)
  return wav(Buffer.concat(spoken.flatMap((b, i) => (i ? [pause, b] : [b]))))
}

/** Кэш готовых озвучек: один синтез на итог, даже если ведущий нажал «Слушать» несколько раз. */
export class NarrationCache {
  private readonly jobs = new Map<string, Promise<Buffer | null>>()

  constructor(private readonly synth: (story: EpilogueStory) => Promise<Buffer | null> = (s) => synthesizeNarration(s)) {}

  get(tag: string, story: EpilogueStory): Promise<Buffer | null> {
    const ready = this.jobs.get(tag)
    if (ready) return ready
    const job = this.synth(story).then((audio) => {
      if (!audio) this.jobs.delete(tag)
      return audio
    })
    this.jobs.set(tag, job)
    while (this.jobs.size > CACHE_SIZE) this.jobs.delete(this.jobs.keys().next().value!)
    return job
  }
}
