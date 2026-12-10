import { z } from 'zod'
import { HAND_KINDS, SHELTER_LIMITS, TRAITS, type HandKind, type Trait } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Сообщения WebSocket «Убежища» (JSON-строки). Договор с MafBoard (ShelterClient.swift)
// и страницей игрока (nginx/mafboard/site/shelter.html) — меняешь здесь, меняй и там.
//
// Клиент первым сообщением представляется:
//   {type:'host', code, token}              — ведущий, access-токен MafBoard;
//   {type:'join', code, name}               — новый игрок, в лобби;
//   {type:'resume', code, playerId, secret} — игрок возвращается (секрет хранит телефон).
// Сервер отвечает {type:'welcome', role, playerId?, secret?} и дальше шлёт {type:'state', view}
// после каждого изменения. Команды: {type:'cmd', id, cmd}; ответ {type:'ack', id} или
// {type:'error', id, code, message}. Ошибка входа закрывает соединение кодом ShelterClose.
// ─────────────────────────────────────────────────────────────────────────────

export const SHELTER_PATH = '/api/mafboard/v1/shelter/ws'

export const ShelterClose = {
  badRequest: 4400,
  unauthorized: 4401,
  notFound: 4404,
  replaced: 4409,
  kicked: 4410,
  tooFast: 4429,
} as const

/** Код игры: 5 знаков без похожих (0/O, 1/I). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{5}$/
const code = z.string().trim().toUpperCase().regex(CODE_PATTERN)
const id = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/)
const kind = z.enum(HAND_KINDS as [HandKind, ...HandKind[]])
const trait = z.enum(TRAITS as unknown as [Trait, ...Trait[]])
const requestId = z.string().regex(/^[A-Za-z0-9_-]{3,60}$/)
const playFields = {
  targets: z.array(id).max(3),
  kind: trait.optional(),
  shelter: z.number().int().min(0).max(40).optional(),
}

export const helloSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('host'), code, token: z.string().min(1).max(4096) }),
  z.object({ type: z.literal('join'), code, name: z.string().min(1).max(64) }),
  z.object({ type: z.literal('resume'), code, playerId: id, secret: z.string().min(20).max(100) }),
])
export type Hello = z.infer<typeof helloSchema>

export const hostCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setDeck'), deck: z.enum(['standard', 'adult']) }),
  z.object({ type: z.literal('setSeats'), seats: z.number().int().min(1).max(SHELTER_LIMITS.maxPlayers).nullable() }),
  z.object({ type: z.literal('rerollCatastrophe') }),
  z.object({ type: z.literal('kick'), playerId: id }),
  z.object({ type: z.literal('rename'), playerId: id, name: z.string().min(1).max(64) }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('revealShelter') }),
  z.object({ type: z.literal('reveal'), playerId: id, kind }),
  z.object({ type: z.literal('hide'), playerId: id, kind }),
  z.object({ type: z.literal('replace'), playerId: id, kind }),
  z.object({ type: z.literal('swap'), playerId: id, otherId: id, kind }),
  z.object({ type: z.literal('startVoting'), candidates: z.array(id).max(SHELTER_LIMITS.maxPlayers).optional() }),
  z.object({ type: z.literal('closeVoting') }),
  z.object({ type: z.literal('revote') }),
  z.object({ type: z.literal('lot') }),
  z.object({ type: z.literal('exile'), playerId: id }),
  z.object({ type: z.literal('restore'), playerId: id }),
  z.object({ type: z.literal('nextRound') }),
  z.object({ type: z.literal('finish') }),
  z.object({ type: z.literal('timer'), seconds: z.number().int().min(1).max(SHELTER_LIMITS.timerMaxSec), label: z.string().max(40) }),
  z.object({ type: z.literal('stopTimer') }),
  z.object({ type: z.literal('startTurns'), mode: z.enum(['speech', 'defence']) }),
  z.object({ type: z.literal('nextTurn') }),
  z.object({ type: z.literal('stopTurns') }),
  z.object({ type: z.literal('rewriteEpilogue') }),
  z.object({ type: z.literal('approveSpecial'), requestId }),
  z.object({ type: z.literal('rejectSpecial'), requestId }),
  z.object({ type: z.literal('hostPlay'), playerId: id, ...playFields }),
  z.object({ type: z.literal('undoSpecial') }),
])

export const playerCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reveal'), kind }),
  z.object({ type: z.literal('vote'), targetId: id.nullable() }),
  z.object({ type: z.literal('play'), ...playFields }),
  z.object({ type: z.literal('cancelPlay') }),
])

export const commandEnvelopeSchema = z.object({
  type: z.literal('cmd'),
  id: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  cmd: z.unknown(),
})
