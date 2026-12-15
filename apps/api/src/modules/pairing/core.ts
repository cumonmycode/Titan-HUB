import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'

// ─────────────────────────────────────────────────────────────────────────────
// Привязка экранов и планшетов клуба (доска Pairing, HUB ID 2026-12-15).
//
// 1. Экран при первом запуске просит код у mafhub.pro (клуба он ещё не знает):
//    4 цифры, живёт 2 минуты, QR — тот же код. Экран опрашивает статус по своему секрету.
// 2. Сотрудник с правом «Устройства» в MafHUB вводит код или сканирует QR, выбирает,
//    что это за экран и где стоит. Экран тем временем показывает «Подтверждает Kai…».
// 3. Клуб кладёт в запрос результат: адрес клуба и одноразовый секрет экрана (дальше —
//    обычный /screens/device/claim) или готовую сессию планшета кабинки.
//
// Коды общие для всех клубов (база-на-клуб), поэтому живут в общем Redis, а не в БД клуба.
// Защита: код одноразовый и живёт 2 минуты; 5 неверных кодов подряд у сотрудника —
// пауза на время жизни кода; результат отдаётся только экрану с секретом опроса.
// ─────────────────────────────────────────────────────────────────────────────

export const PAIR_CODE_TTL_SEC = 120
/** Сколько после подтверждения экран может забрать результат. */
export const PAIR_RESULT_TTL_SEC = 60
export const PAIR_MAX_WRONG = 5
const CODE_ATTEMPTS = 25

export type PairDeviceApp = 'menu' | 'launcher' | 'desktop' | 'tablet'

export type PairResult =
  | { kind: 'screen'; host: string; secret: string; club: string; label: string }
  | { kind: 'tablet'; host: string; club: string; label: string; session: unknown }

export interface PairRequest {
  id: string
  code: string
  pollHash: string
  deviceId: string
  model: string | null
  app: PairDeviceApp
  status: 'waiting' | 'confirming' | 'confirmed'
  /** Кто подтверждает — имя для экрана «Подтверждает Kai…». */
  by: string | null
  result: PairResult | null
  expiresAt: number
}

/** Общий Redis (прод) или память (тесты). */
export interface PairStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSec: number): Promise<void>
  /** Записать, только если ключа нет. */
  setNew(key: string, value: string, ttlSec: number): Promise<boolean>
  /** Увеличить счётчик; TTL ставится на первом увеличении. */
  incr(key: string, ttlSec: number): Promise<number>
  ttl(key: string): Promise<number>
  del(key: string): Promise<void>
}

export class PairError extends Error {
  constructor(readonly code: 'not_found' | 'expired' | 'locked' | 'busy', message: string, readonly retryAfter?: number) {
    super(message)
  }
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const codeKey = (code: string) => `pair:code:${code}`
const reqKey = (id: string) => `pair:req:${id}`
const wrongKey = (who: string) => `pair:wrong:${who}`

/** Код без пробелов: «47 29» и «4729» — одно и то же. */
/** Что кодирует QR экрана: MafHUB открывает «Добавить устройство» с этим кодом. */
export const pairQrPayload = (code: string): string => `titanhub://manage/screens/pair?code=${normalizeCode(code)}`

export const normalizeCode = (code: string): string => code.replace(/\D/g, '')

async function load(store: PairStore, id: string): Promise<PairRequest | null> {
  const raw = await store.get(reqKey(id))
  if (!raw) return null
  try {
    return JSON.parse(raw) as PairRequest
  } catch {
    return null
  }
}

async function save(store: PairStore, req: PairRequest, now: number): Promise<void> {
  const left = Math.ceil((req.expiresAt - now) / 1000)
  await store.set(reqKey(req.id), JSON.stringify(req), Math.max(left, 1))
}

export interface StartInput {
  deviceId: string
  model?: string | null
  app: PairDeviceApp
}

/** Экран просит код. Новый запрос с того же экрана — новый код (старый просто сгорит). */
export async function startPairing(store: PairStore, input: StartInput, now = Date.now()) {
  const id = randomUUID()
  const pollSecret = randomBytes(24).toString('base64url')
  const expiresAt = now + PAIR_CODE_TTL_SEC * 1000
  for (let i = 0; i < CODE_ATTEMPTS; i++) {
    const code = String(randomInt(0, 10_000)).padStart(4, '0')
    if (!(await store.setNew(codeKey(code), id, PAIR_CODE_TTL_SEC))) continue
    const req: PairRequest = {
      id,
      code,
      pollHash: sha256(pollSecret),
      deviceId: input.deviceId,
      model: input.model?.trim() || null,
      app: input.app,
      status: 'waiting',
      by: null,
      result: null,
      expiresAt,
    }
    await save(store, req, now)
    return { requestId: id, pollSecret, code, expiresAt: new Date(expiresAt).toISOString() }
  }
  // Все коды заняты — почти невозможно (10 000 кодов на 2 минуты); экран повторит.
  throw new PairError('busy', 'Не удалось выдать код — попробуйте через минуту')
}

export type PollView =
  | { status: 'waiting' }
  | { status: 'confirming'; by: string | null }
  | { status: 'confirmed'; result: PairResult }
  | { status: 'expired' }

/** Опрос экрана. Результат отдаётся один раз — секрет экрана дальше не живёт. */
export async function pollPairing(store: PairStore, requestId: string, pollSecret: string, now = Date.now()): Promise<PollView> {
  const req = await load(store, requestId)
  if (!req || req.pollHash !== sha256(pollSecret)) return { status: 'expired' }
  if (req.status === 'confirmed' && req.result) {
    await store.del(reqKey(req.id))
    return { status: 'confirmed', result: req.result }
  }
  if (req.expiresAt <= now) return { status: 'expired' }
  if (req.status === 'confirming') return { status: 'confirming', by: req.by }
  return { status: 'waiting' }
}

export interface PairWho {
  /** Ключ счётчика неверных кодов: клуб и сотрудник. */
  key: string
  name: string
}

/** Сотрудник ввёл код: что за устройство. Неверный код — счётчик; 5 подряд — пауза. */
export async function lookupCode(store: PairStore, rawCode: string, who: PairWho, now = Date.now()) {
  const wrongBefore = Number((await store.get(wrongKey(who.key))) ?? 0)
  if (wrongBefore >= PAIR_MAX_WRONG) {
    const ttl = Math.max(await store.ttl(wrongKey(who.key)), 1)
    throw new PairError('locked', `Слишком много неверных кодов. Попробуйте через ${Math.ceil(ttl / 60)} мин.`, ttl)
  }
  const code = normalizeCode(rawCode)
  const id = code.length === 4 ? await store.get(codeKey(code)) : null
  const req = id ? await load(store, id) : null
  if (!req || req.expiresAt <= now || req.status === 'confirmed') {
    const wrong = await store.incr(wrongKey(who.key), PAIR_CODE_TTL_SEC)
    const left = PAIR_MAX_WRONG - wrong
    throw new PairError('not_found', left > 0 ? `Код не найден или истёк. Осталось попыток: ${left}` : 'Код не найден. Пауза 2 минуты')
  }
  await store.del(wrongKey(who.key))
  await save(store, { ...req, status: 'confirming', by: who.name }, now)
  return { code: req.code, deviceId: req.deviceId, model: req.model, app: req.app, expiresAt: new Date(req.expiresAt).toISOString() }
}

/** Подтвердить: код сгорает, экран заберёт результат при следующем опросе. */
export async function confirmPairing(store: PairStore, rawCode: string, result: PairResult, now = Date.now()) {
  const code = normalizeCode(rawCode)
  const id = await store.get(codeKey(code))
  const req = id ? await load(store, id) : null
  if (!req || req.expiresAt <= now || req.status === 'confirmed') throw new PairError('expired', 'Код истёк — на экране уже новый')
  await store.del(codeKey(code))
  const done: PairRequest = { ...req, status: 'confirmed', result, expiresAt: now + PAIR_RESULT_TTL_SEC * 1000 }
  await save(store, done, now)
  return { app: req.app, deviceId: req.deviceId, model: req.model }
}

/** Запрос по коду без побочных действий — чтобы клуб проверил его перед подтверждением. */
export async function pendingRequest(store: PairStore, rawCode: string, now = Date.now()): Promise<PairRequest | null> {
  const id = await store.get(codeKey(normalizeCode(rawCode)))
  const req = id ? await load(store, id) : null
  return req && req.expiresAt > now && req.status !== 'confirmed' ? req : null
}
