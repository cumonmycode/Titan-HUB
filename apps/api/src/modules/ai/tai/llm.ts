/**
 * Потоковый клиент модели (Polza, OpenAI-совместимый /chat/completions).
 *
 * Отдаёт текст кусками по мере генерации и собранные вызовы инструментов — так
 * ответ Tai начинает появляться через ~1 с, а не после полной генерации.
 */
import type { Database } from '@titan/database'
import { getClubIntegration } from '../../../lib/secrets.js'

const clean = (v: string | undefined): string => (v ?? '').trim().replace(/^["']|["']$/g, '')
export const POLZA_BASE = clean(process.env['POLZA_BASE_URL']) || 'https://polza.ai/api/v1'
// Модель ассистента, бота в личке, диалогов с клиентами и рассылок (TAI_MODEL). Выбор владельца
// 2026-11-30: GPT-6.2 Sol — по замеру вызов инструмента ~1,4 с (Gemini 3.5 Flash Lite ~1,3 с),
// ответы заметно умнее; ~1 ₽ за реплику вместо ~0,1 ₽.
const MODEL = clean(process.env['TAI_MODEL']) || 'openai/gpt-6.2-sol'
// Голосовой режим: важнее всего первое слово. По замеру 2026-11-30 Claude Haiku 5.5 — 0,7–0,9 с
// против 1,3–1,8 с у Sol; инструменты вызывает так же. Текстовый ассистент остаётся на Sol.
export const VOICE_MODEL = clean(process.env['TAI_VOICE_MODEL']) || 'anthropic/claude-haiku-5.5'
const REQUEST_TIMEOUT_MS = 45_000
// Сколько ждать первое слово модели, прежде чем подстраховаться вторым запросом.
const HEDGE_AFTER_MS = 5_000

export interface LlmToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: LlmToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface LlmTool {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export type LlmChunk = { type: 'text'; text: string } | { type: 'tools'; calls: LlmToolCall[] }

export class LlmError extends Error {}

/** Ключ модели клуба (интеграции клуба) с запасным из env. */
export async function resolveApiKey(db: Database): Promise<string> {
  const key = clean((await getClubIntegration(db, 'ai_api_key')) ?? process.env['POLZA_API_KEY'])
  if (!key) throw new LlmError('Ключ ИИ не настроен')
  return key
}

type StreamDelta = {
  content?: string | null
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[]
}

interface ChatOpts {
  apiKey: string
  messages: LlmMessage[]
  tools: LlmTool[]
  maxTokens: number
  signal: AbortSignal
  /** 0.3 — точные ответы по цифрам; живой разговор с клиентом — выше. */
  temperature?: number
  /** Своя модель вместо TAI_MODEL (голосовой режим — быстрая). */
  model?: string
}

/** Запрос к модели → содержательные дельты потока (текст или части вызовов). */
async function* deltaStream(opts: ChatOpts, signal: AbortSignal): AsyncGenerator<StreamDelta> {
  const res = await fetch(`${POLZA_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model ?? MODEL,
      // Claude через Polza по умолчанию «думает» — в голосовом режиме это лишние секунды и обрывы ответа.
      ...((opts.model ?? MODEL).startsWith('anthropic/') ? { reasoning: { enabled: false } } : {}),
      stream: true,
      max_tokens: opts.maxTokens,
      temperature: opts.temperature ?? 0.3,
      messages: opts.messages,
      tools: opts.tools.length ? opts.tools : undefined,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
  })
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => '')
    console.error('[tai] model error', res.status, body.slice(0, 300))
    throw new LlmError(`Модель не ответила (${res.status})`)
  }
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true })
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf('\n')
      // Строки-комментарии «: polza-progress …» и пустые разделители пропускаем.
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') continue
      try {
        const delta = (JSON.parse(payload) as { choices?: { delta?: StreamDelta }[] }).choices?.[0]?.delta
        if (delta && (delta.content || delta.tool_calls?.length)) yield delta
      } catch {
        // Неполная строка — пропускаем.
      }
    }
  }
}

type Attempt = { controller: AbortController; stream: AsyncGenerator<StreamDelta>; first: Promise<IteratorResult<StreamDelta>> }

function attempt(opts: ChatOpts): Attempt {
  const controller = new AbortController()
  const stream = deltaStream(opts, AbortSignal.any([opts.signal, controller.signal]))
  return { controller, stream, first: stream.next() }
}

/**
 * Страховка от «зависшей» модели: обычно первое слово приходит за 1–3 с, но у
 * провайдера бывают провалы на 15–40 с. Если за HEDGE_AFTER_MS молчит — шлём такой
 * же второй запрос и берём тот, что ответил первым; второй отменяем.
 */
async function firstResponder(opts: ChatOpts): Promise<{ stream: AsyncGenerator<StreamDelta>; first: IteratorResult<StreamDelta> }> {
  const a = attempt(opts)
  let timer: NodeJS.Timeout | undefined
  const hedge = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), HEDGE_AFTER_MS) })
  const early = await Promise.race([a.first.then((first) => ({ stream: a.stream, first })), hedge]).finally(() => clearTimeout(timer))
  if (early) return early
  const b = attempt(opts)
  const tagged = [a, b].map((x) => x.first.then((first) => ({ x, first })))
  try {
    const won = await Promise.any(tagged)
    const lost = won.x === a ? b : a
    lost.first.catch(() => undefined)
    lost.controller.abort()
    return { stream: won.x.stream, first: won.first }
  } catch (error) {
    throw error instanceof AggregateError ? (error.errors[0] as Error) : error
  }
}

/**
 * Один шаг диалога с моделью. Текст отдаётся кусками; вызовы инструментов — одним
 * событием в конце (аргументы приходят частями, собираем их по index).
 */
export async function* streamChat(opts: ChatOpts): AsyncGenerator<LlmChunk> {
  const { stream, first } = await firstResponder(opts)
  const calls = new Map<number, LlmToolCall>()
  try {
    for (let next = first; !next.done; next = await stream.next()) {
      const delta = next.value
      if (delta.content) yield { type: 'text', text: delta.content }
      for (const part of delta.tool_calls ?? []) {
        const current = calls.get(part.index) ?? { id: '', type: 'function' as const, function: { name: '', arguments: '' } }
        calls.set(part.index, {
          ...current,
          id: part.id ?? current.id,
          function: {
            name: current.function.name + (part.function?.name ?? ''),
            arguments: current.function.arguments + (part.function?.arguments ?? ''),
          },
        })
      }
    }
  } finally {
    // Дочитывать не стали (отмена) — закрываем ответ модели.
    await stream.return(undefined).catch(() => undefined)
  }
  if (calls.size) {
    const ordered = [...calls.entries()].sort(([a], [b]) => a - b).map(([index, call]) => ({ ...call, id: call.id || `call_${index}` }))
    yield { type: 'tools', calls: ordered }
  }
}
