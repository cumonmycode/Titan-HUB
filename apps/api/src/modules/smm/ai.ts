/**
 * Нейросети раздела «СММ» через Polza (тот же ключ, что у Tai):
 *  - тексты, планы, отчёты и разбор фото — GPT-6.2 Sol (выбор владельца 2026-11-30 по замеру
 *    на реальном посте: 8,6 с и ~4,4 ₽ против 14,6 с и ~2,1 ₽ у Gemini 3.8 Flash, текст живее).
 *    Claude Sonnet 5.5 в Polza всегда «думает» и на плане месяца тратил весь лимит ответа
 *    на рассуждения — ответ приходил пустым;
 *  - картинки — Nano Banana Pro в 2K (выбор владельца 2026-11-30, качество важнее цены):
 *    13,5 ₽, до 8 референсов (фото зоны, лица людей клуба, логотип); запасная — GPT Image 2.5;
 *  - видео — Gemini Omni Video, 1080p, 8 с, 9:16, 50 ₽. Сцена в клубе — с кадра-основы:
 *    он идёт первым референсом, промпт велит начать с него; дальше — фото людей клуба.
 *    Veo 3.1 (SMM_VIDEO_MODEL=google/veo3_fast) поддерживается прежним режимом первого кадра.
 * Модели меняются переменными SMM_TEXT_MODEL / SMM_IMAGE_MODEL / SMM_VIDEO_MODEL,
 * разрешение картинок — SMM_IMAGE_RESOLUTION (1K | 2K | 4K), видео — SMM_VIDEO_RESOLUTION
 * (720p | 1080p | 4k) и SMM_VIDEO_SECONDS (4 | 6 | 8 | 10).
 *
 * Каждый вызов пишет стоимость в smm_spend; перед вызовом — проверка бюджета месяца.
 */
import { sql, type Database } from '@titan/database'
import type { z } from 'zod'
import { LlmError, POLZA_BASE, resolveApiKey } from '../ai/tai/llm.js'
import { rows } from './db.js'
import { getSmmSettings } from './settings.js'
import { SmmError } from './types.js'

const clean = (v: string | undefined): string => (v ?? '').trim().replace(/^["']|["']$/g, '')

export const SMM_MODELS = {
  text: clean(process.env['SMM_TEXT_MODEL']) || 'openai/gpt-6.2-sol',
  image: clean(process.env['SMM_IMAGE_MODEL']) || 'google/gemini-3-pro-image-preview',
  imageFallback: 'openai/gpt-image-2.5-flare',
  video: clean(process.env['SMM_VIDEO_MODEL']) || 'gemini-omni-video',
}

type SpendKind = 'text' | 'image' | 'video' | 'vision'
/** Сколько примерно стоит вызов — чтобы не начинать то, на что бюджета уже нет. */
const ESTIMATE_RUB: Record<SpendKind, number> = { text: 3, vision: 2, image: 14, video: 50 }
const CHAT_TIMEOUT_MS = 180_000
const IMAGE_TIMEOUT_MS = 170_000
const POLL_EVERY_MS = 4_000
const IMAGE_RESOLUTION = ['1K', '2K', '4K'].includes(clean(process.env['SMM_IMAGE_RESOLUTION'])) ? clean(process.env['SMM_IMAGE_RESOLUTION']) : '2K'
/** Видео Gemini Omni: разрешение и длительность (сек) — SMM_VIDEO_RESOLUTION / SMM_VIDEO_SECONDS. */
const VIDEO_RESOLUTION = ['720p', '1080p', '4k'].includes(clean(process.env['SMM_VIDEO_RESOLUTION'])) ? clean(process.env['SMM_VIDEO_RESOLUTION']) : '1080p'
const VIDEO_SECONDS = ['4', '6', '8', '10'].includes(clean(process.env['SMM_VIDEO_SECONDS'])) ? clean(process.env['SMM_VIDEO_SECONDS']) : '8'

export async function smmApiKey(db: Database): Promise<string> {
  try {
    return await resolveApiKey(db)
  } catch (error) {
    if (error instanceof LlmError) throw new SmmError('Ключ нейросетей не настроен — добавьте Polza в «Интеграциях»', 400)
    throw error
  }
}

// ─── Бюджет ──────────────────────────────────────────────────────────────────

export async function recordSpend(db: Database, kind: SpendKind, model: string, costRub: number, note?: string): Promise<void> {
  if (!(costRub > 0)) return
  await db.execute(sql`INSERT INTO smm_spend (kind, model, cost_rub, note) VALUES (${kind}, ${model}, ${costRub}, ${note?.slice(0, 200) ?? null})`).catch((error) => console.error('[smm] spend', error))
}

/** Потрачено на нейросети СММ с начала месяца (МСК), ₽. */
export async function monthSpend(db: Database): Promise<number> {
  const [row] = rows<{ total: string | number | null }>(await db.execute(sql`
    SELECT coalesce(sum(cost_rub), 0) AS total FROM smm_spend
    WHERE at >= date_trunc('month', now() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow'
  `))
  return Number(row?.total ?? 0) || 0
}

async function assertBudget(db: Database, kind: SpendKind): Promise<void> {
  const { monthlyBudget } = await getSmmSettings(db)
  if (!monthlyBudget) return
  const spent = await monthSpend(db)
  if (spent + ESTIMATE_RUB[kind] > monthlyBudget) {
    throw new SmmError(`Бюджет на нейросети в этом месяце закончился (${Math.round(spent)} из ${monthlyBudget} ₽) — увеличьте его в настройках СММ`, 402)
  }
}

// ─── Запросы к Polza ─────────────────────────────────────────────────────────

type PolzaError = { error?: { code?: string; message?: string } }

function polzaFailure(status: number, body: PolzaError): SmmError {
  const message = body.error?.message ?? ''
  console.error('[smm] polza', status, body.error?.code ?? '', message.slice(0, 300))
  // У ключа Polza бывает свой лимит трат — денег на аккаунте хватает, а ключу нельзя.
  if ((status === 402 || body.error?.code === 'INSUFFICIENT_BALANCE') && /лимит/i.test(message)) {
    return new SmmError('У ключа Polza закончился лимит трат — увеличьте или снимите лимит этого ключа на polza.ai (раздел «API-ключи»)', 402)
  }
  if (status === 402 || body.error?.code === 'INSUFFICIENT_BALANCE') return new SmmError('На балансе Polza не хватает денег — пополните баланс на polza.ai', 402)
  if (status === 401 || status === 403) return new SmmError('Ключ Polza не принят — проверьте его в «Интеграциях»', 400)
  if (status === 400 && message) return new SmmError(`Нейросеть отклонила запрос: ${message.slice(0, 160)}`, 502)
  if (status === 429) return new SmmError('Нейросеть перегружена — попробуйте через минуту', 502)
  return new SmmError('Нейросеть не ответила — попробуйте ещё раз', 502)
}

async function polza<T>(apiKey: string, path: string, body: unknown, timeoutMs: number): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${POLZA_BASE}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') throw new SmmError('Нейросеть думает слишком долго — попробуйте ещё раз', 502)
    throw new SmmError('Нет связи с нейросетью — попробуйте ещё раз', 502)
  }
  const data = (await res.json().catch(() => ({}))) as T & PolzaError
  if (!res.ok) throw polzaFailure(res.status, data)
  return data
}

export async function polzaBalance(db: Database): Promise<number | null> {
  try {
    const data = await polza<{ amount?: string }>(await smmApiKey(db), '/balance', undefined, 10_000)
    const n = Number(data.amount)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

// ─── Текст (JSON) ────────────────────────────────────────────────────────────

export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ChatPart[] }

/** Достаёт объект JSON из ответа модели: без обёртки ```json и пояснений вокруг. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('в ответе нет JSON')
  return JSON.parse(trimmed.slice(start, end + 1))
}

interface ChatJsonOpts<T> {
  system: string
  user: string | ChatPart[]
  schema: z.ZodType<T>
  maxTokens?: number
  temperature?: number
  kind?: 'text' | 'vision'
  note?: string
}

/**
 * Запрос к текстовой модели с ответом строго по схеме. Не прошёл проверку — второй
 * заход с текстом ошибки (модель сама исправляет JSON).
 */
export async function chatJson<T>(db: Database, opts: ChatJsonOpts<T>): Promise<T> {
  const kind = opts.kind ?? 'text'
  await assertBudget(db, kind)
  const apiKey = await smmApiKey(db)
  const messages: ChatMessage[] = [
    { role: 'system', content: opts.system },
    { role: 'user', content: opts.user },
  ]
  let lastError = ''
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const data = await polza<{ choices?: { finish_reason?: string; message?: { content?: string | null } }[]; usage?: { cost_rub?: number } }>(
      apiKey,
      '/chat/completions',
      {
        model: SMM_MODELS.text,
        max_tokens: opts.maxTokens ?? 4000,
        temperature: opts.temperature ?? 0.7,
        response_format: { type: 'json_object' },
        messages,
      },
      CHAT_TIMEOUT_MS,
    )
    await recordSpend(db, kind, SMM_MODELS.text, Number(data.usage?.cost_rub ?? 0), opts.note)
    const content = data.choices?.[0]?.message?.content ?? ''
    // Пустой ответ из-за лимита: повтор с тем же лимитом не поможет.
    if (!content.trim() && data.choices?.[0]?.finish_reason === 'length') {
      throw new SmmError('Ответ не уместился в лимит модели — попробуйте ещё раз', 502)
    }
    const cut = data.choices?.[0]?.finish_reason === 'length'
    try {
      const parsed = opts.schema.safeParse(extractJson(content))
      if (parsed.success) return parsed.data
      lastError = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'неверный JSON'
    }
    // Оборвался по лимиту — просить «исправить» бесполезно, нужно короче (оборванный текст не возвращаем).
    if (cut) messages.push({ role: 'user', content: 'Ответ оборвался: слишком длинно для лимита. Верни тот же JSON заметно короче — меньше пунктов, короче формулировки.' })
    else messages.push({ role: 'assistant', content }, { role: 'user', content: `Ответ не прошёл проверку (${lastError}). Верни исправленный JSON целиком, без пояснений.` })
  }
  console.error('[smm] модель вернула неверный JSON:', lastError)
  throw new SmmError('Tai ответил не по форме — попробуйте ещё раз', 502)
}

// ─── Картинки и видео ────────────────────────────────────────────────────────

type MediaResponse = {
  id?: string
  status?: string
  data?: unknown
  output?: unknown
  usage?: { cost_rub?: number }
  error?: { message?: string } | string
}

/** Ссылка на результат: Polza отдаёт {url}, [{url}] или output.url — смотря по модели. */
export function resultUrl(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return /^https?:\/\//.test(value) ? value : null
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = resultUrl(item)
      if (url) return url
    }
    return null
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return resultUrl(obj['url']) ?? resultUrl(obj['video_url']) ?? resultUrl(obj['image_url']) ?? resultUrl(obj['output'])
  }
  return null
}

const mediaError = (r: MediaResponse): string => (typeof r.error === 'string' ? r.error : r.error?.message) || 'генерация не удалась'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Картинке не хватает соотношения 4:5 у запасной модели — ближайшее 3:4. */
const fallbackAspect = (aspect: string): string => (aspect === '4:5' ? '3:4' : aspect)

async function imageOnce(apiKey: string, model: string, prompt: string, aspect: string, references: string[]): Promise<{ url: string; cost: number }> {
  const input: Record<string, unknown> = { prompt: prompt.slice(0, 19_000), aspect_ratio: aspect, image_resolution: IMAGE_RESOLUTION }
  // Модели Google (Nano Banana 2.1 / Pro) по умолчанию отдают PNG по 5–10 МБ — просим JPEG.
  if (model.includes('banana') || model.startsWith('google/')) input['output_format'] = 'jpeg'
  if (references.length) input['images'] = references.slice(0, 8).map((url) => ({ type: 'url', data: url }))
  let r = await polza<MediaResponse>(apiKey, '/media', { model, input }, IMAGE_TIMEOUT_MS)
  const deadline = Date.now() + IMAGE_TIMEOUT_MS
  while ((r.status === 'pending' || r.status === 'processing') && r.id && Date.now() < deadline) {
    await sleep(POLL_EVERY_MS)
    r = await polza<MediaResponse>(apiKey, `/media/${encodeURIComponent(r.id)}`, undefined, 20_000)
  }
  if (r.status === 'failed' || r.status === 'cancelled') throw new SmmError(`Картинка не получилась: ${mediaError(r).slice(0, 160)}`, 502)
  const url = resultUrl(r.data) ?? resultUrl(r.output)
  if (!url) throw new SmmError('Картинка не успела сгенерироваться — попробуйте ещё раз', 502)
  return { url, cost: Number(r.usage?.cost_rub ?? 0) || 0 }
}

/** Картинка: основная модель, при сбое провайдера — запасная. Возвращает временную ссылку Polza (7 дней). */
export async function generateImage(db: Database, opts: { prompt: string; aspect: string; references?: string[]; note?: string }): Promise<{ url: string; cost: number; model: string }> {
  await assertBudget(db, 'image')
  const apiKey = await smmApiKey(db)
  const references = opts.references ?? []
  try {
    const r = await imageOnce(apiKey, SMM_MODELS.image, opts.prompt, opts.aspect, references)
    await recordSpend(db, 'image', SMM_MODELS.image, r.cost, opts.note)
    return { ...r, model: SMM_MODELS.image }
  } catch (error) {
    if (error instanceof SmmError && error.status === 402) throw error
    console.warn('[smm] основная модель картинок не справилась, пробую запасную', error instanceof Error ? error.message : error)
    const r = await imageOnce(apiKey, SMM_MODELS.imageFallback, opts.prompt, fallbackAspect(opts.aspect), references)
    await recordSpend(db, 'image', SMM_MODELS.imageFallback, r.cost, opts.note)
    return { ...r, model: SMM_MODELS.imageFallback }
  }
}

export interface VideoRequest {
  prompt: string
  aspect: '9:16' | '16:9'
  /** Первый кадр: видео начинается ровно с этой картинки — так сцена точно в нашем клубе. */
  firstFrame?: string
  /** Референсы: у Veo — до 3 и только без первого кадра; у Gemini Omni — вместе с первым кадром (всего до 7): люди, помещение. */
  references?: string[]
  /** Промпт уже на английском — переводчик Polza не нужен (он портит термины и реплики). */
  english?: boolean
}

const VIDEO_PROMPT_MAX = 4_000
const REJECTED = 'Нейросеть отклонила запрос'

/** Gemini Omni: изображений до 7, режима «первый кадр» нет — кадр идёт первым референсом, промпт велит начать с него. */
const OMNI_IMAGES = 7

function omniInput(opts: VideoRequest): Record<string, unknown> {
  const images = [...(opts.firstFrame ? [opts.firstFrame] : []), ...(opts.references ?? [])].slice(0, OMNI_IMAGES)
  const lead = opts.firstFrame ? 'The video starts exactly from image 1 (its first frame is image 1: same room, people, composition and light) and continues the scene from there.\n' : ''
  return {
    prompt: `${lead}${opts.prompt}`.slice(0, VIDEO_PROMPT_MAX),
    aspect_ratio: opts.aspect,
    resolution: VIDEO_RESOLUTION,
    duration: VIDEO_SECONDS,
    ...(images.length ? { images: images.map((url) => ({ type: 'url', data: url })) } : {}),
  }
}

/** Видео делается минуты — запускаем задачу и опрашиваем её кроном (pollVideo). */
export async function startVideo(db: Database, opts: VideoRequest): Promise<{ polzaId: string; model: string }> {
  await assertBudget(db, 'video')
  const apiKey = await smmApiKey(db)
  if (SMM_MODELS.video.includes('omni')) {
    const r = await polza<MediaResponse>(apiKey, '/media', { model: SMM_MODELS.video, input: omniInput(opts), async: true }, 30_000)
    if (!r.id) throw new SmmError('Видео не запустилось — попробуйте ещё раз', 502)
    return { polzaId: r.id, model: SMM_MODELS.video }
  }
  const references = (opts.references ?? []).slice(0, 3)
  const input: Record<string, unknown> = { prompt: opts.prompt.slice(0, VIDEO_PROMPT_MAX), aspect_ratio: opts.aspect, enableTranslation: opts.english ? 'false' : 'true' }
  if (opts.firstFrame) {
    input['generationType'] = 'FIRST_AND_LAST_FRAMES_2_VIDEO'
    input['images'] = [{ type: 'url', data: opts.firstFrame }]
  } else if (references.length) {
    input['generationType'] = 'REFERENCE_2_VIDEO'
    input['images'] = references.map((url) => ({ type: 'url', data: url }))
  } else {
    input['generationType'] = 'TEXT_2_VIDEO'
  }
  let r: MediaResponse
  try {
    r = await polza<MediaResponse>(apiKey, '/media', { model: SMM_MODELS.video, input, async: true }, 30_000)
  } catch (error) {
    // Режим не принят (модель сменили переменной) — пусть Polza выберет его сама по картинкам.
    if (!(error instanceof SmmError) || !error.message.startsWith(REJECTED)) throw error
    console.warn('[smm] видео: режим не принят, повторяю без него', error.message)
    const { generationType: _mode, ...auto } = input
    r = await polza<MediaResponse>(apiKey, '/media', { model: SMM_MODELS.video, input: auto, async: true }, 30_000)
  }
  if (!r.id) throw new SmmError('Видео не запустилось — попробуйте ещё раз', 502)
  return { polzaId: r.id, model: SMM_MODELS.video }
}

export type VideoState = { status: 'pending' } | { status: 'done'; url: string; cost: number } | { status: 'failed'; error: string }

export async function pollVideo(db: Database, polzaId: string): Promise<VideoState> {
  const r = await polza<MediaResponse>(await smmApiKey(db), `/media/${encodeURIComponent(polzaId)}`, undefined, 20_000)
  if (r.status === 'failed' || r.status === 'cancelled') return { status: 'failed', error: mediaError(r).slice(0, 200) }
  if (r.status !== 'completed') return { status: 'pending' }
  const url = resultUrl(r.data) ?? resultUrl(r.output)
  if (!url) return { status: 'failed', error: 'нет ссылки на видео' }
  const cost = Number(r.usage?.cost_rub ?? 0) || 0
  await recordSpend(db, 'video', SMM_MODELS.video, cost)
  return { status: 'done', url, cost }
}
