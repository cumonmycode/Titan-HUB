import { deckById, HAND_TITLES } from './decks.js'
import { activeMods, runOps } from './effects.js'
import { aliveOf, cardOf, fail, note, playerOf, updateCard, type Random } from './engine.js'
import { specOf, type SpecialSpec } from './specials.js'
import {
  SHELTER_LIMITS, SNAPSHOT_KEYS,
  type ShelterGame, type ShelterPlayer, type ShelterSnapshot, type SpecialLogEntry, type SpecialRequest, type Trait,
} from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Розыгрыш особого условия. Игрок выбирает цели на телефоне — получается заявка.
// Ведущий подтверждает (карта открывается всем и срабатывает) или отклоняет
// (карта остаётся на руке). Перед каждым срабатыванием игра запоминает своё
// состояние: «Алиби», «Вето» и отмена ведущим откатывают сыгранные карты.
// ─────────────────────────────────────────────────────────────────────────────

export interface PlayInput {
  targets: string[]
  kind?: Trait
  shelter?: number
}

export interface SpecialOfPlayer {
  title: string
  text: string
  spec: SpecialSpec
  revealed: boolean
}

export function specialOf(game: ShelterGame, player: ShelterPlayer): SpecialOfPlayer {
  const card = cardOf(player, 'SPECIAL')
  const deckCard = deckById(game.deckId).cards.SPECIAL[card.index]
  const text = deckCard?.text ?? ''
  return { title: deckCard?.title ?? 'Особое условие', text, spec: specOf(text), revealed: card.revealed }
}

/** Почему игрок сейчас не может разыграть карту (null — может). */
export function playBlocker(game: ShelterGame, player: ShelterPlayer): string | null {
  if (game.phase === 'lobby' || game.phase === 'final') return 'Сейчас карты не играют'
  if (player.status !== 'alive') return 'Изгнанные не играют особые условия'
  const special = specialOf(game, player)
  if (special.revealed) return 'Особое условие уже сыграно'
  if (activeMods(game, 'blockSpecials', player.id).length) return 'В этом раунде вам запрещено играть особые условия'
  if (special.spec.when === 'round1' && game.round !== 1) return 'Эту карту играют только в первом раунде'
  if (special.spec.when === 'beforeVote' && game.phase !== 'reveal') return 'Эту карту играют до голосования'
  return null
}

const TARGET_COUNT: Record<SpecialSpec['pick'], number> = {
  none: 0, player: 1, anyPlayer: 1, players2: 2, players3: 3, exiled: 1, shelter: 0,
}

function validateInput(game: ShelterGame, player: ShelterPlayer, spec: SpecialSpec, input: PlayInput): PlayInput {
  const targets = [...new Set(input.targets)]
  const need = TARGET_COUNT[spec.pick]
  if (targets.length !== need) fail('bad_targets', need ? `Выберите игроков: ${need}` : 'Эта карта без цели')
  for (const id of targets) {
    const target = playerOf(game, id)
    if (spec.pick === 'exiled') {
      if (target.status !== 'exiled') fail('bad_targets', 'Выберите изгнанного игрока')
    } else {
      if (target.status !== 'alive') fail('bad_targets', `${target.name} уже изгнан`)
      if (spec.pick !== 'anyPlayer' && target.id === player.id) fail('bad_targets', 'Выберите другого игрока')
    }
  }
  if (spec.pick === 'shelter') {
    const total = game.shelterRevealed + game.shelterExtra.length
    if (input.shelter === undefined || input.shelter < 0 || input.shelter >= total) fail('bad_shelter', 'Выберите предмет убежища')
  }
  if (spec.chooseKind) {
    const kind = input.kind ?? fail('no_kind', 'Выберите категорию карты')
    const owner = spec.chooseKind.startsWith('target') ? playerOf(game, targets[0]!) : player
    const card = cardOf(owner, kind)
    if (spec.chooseKind.endsWith('Closed') && card.revealed) fail('bad_kind', `«${HAND_TITLES[kind]}» уже открыта`)
    if (spec.chooseKind.endsWith('Open') && !card.revealed) fail('bad_kind', `«${HAND_TITLES[kind]}» ещё закрыта`)
  }
  return {
    targets,
    ...(spec.chooseKind && input.kind ? { kind: input.kind } : {}),
    ...(spec.pick === 'shelter' && input.shelter !== undefined ? { shelter: input.shelter } : {}),
  }
}

// ─── Заявка игрока ──────────────────────────────────────────────────────────

export function requestSpecial(game: ShelterGame, playerId: string, input: PlayInput, now: number): ShelterGame {
  const player = playerOf(game, playerId)
  const blocker = playBlocker(game, player)
  if (blocker) fail('cannot_play', blocker)
  if (game.requests.some((r) => r.playerId === player.id)) fail('pending', 'Карта уже ждёт ведущего')
  const valid = validateInput(game, player, specialOf(game, player).spec, input)
  const request: SpecialRequest = {
    id: `${now.toString(36)}-${player.id.slice(0, 6)}`,
    playerId: player.id,
    targets: valid.targets,
    at: now,
    ...(valid.kind ? { kind: valid.kind } : {}),
    ...(valid.shelter !== undefined ? { shelterIndex: valid.shelter } : {}),
  }
  return note({ ...game, requests: [...game.requests, request] }, `${player.name} разыгрывает особое условие — ждём ведущего`, now)
}

export function cancelRequest(game: ShelterGame, playerId: string): ShelterGame {
  if (!game.requests.some((r) => r.playerId === playerId)) return game
  return { ...game, requests: game.requests.filter((r) => r.playerId !== playerId) }
}

export function rejectRequest(game: ShelterGame, requestId: string, now: number): ShelterGame {
  const request = game.requests.find((r) => r.id === requestId) ?? fail('no_request', 'Заявка уже рассмотрена')
  const player = playerOf(game, request.playerId)
  return note({ ...game, requests: game.requests.filter((r) => r.id !== requestId) }, `Ведущий отклонил особое условие ${player.name}`, now)
}

export function approveRequest(game: ShelterGame, requestId: string, now: number, random: Random): ShelterGame {
  const request = game.requests.find((r) => r.id === requestId) ?? fail('no_request', 'Заявка уже рассмотрена')
  const withoutRequest = { ...game, requests: game.requests.filter((r) => r.id !== requestId) }
  return applySpecial(withoutRequest, request.playerId, {
    targets: request.targets,
    ...(request.kind ? { kind: request.kind } : {}),
    ...(request.shelterIndex !== undefined ? { shelter: request.shelterIndex } : {}),
  }, now, random)
}

/** Ведущий разыгрывает карту за игрока — например, тот играет без телефона. */
export function hostPlaySpecial(game: ShelterGame, playerId: string, input: PlayInput, now: number, random: Random): ShelterGame {
  const cleared = { ...game, requests: game.requests.filter((r) => r.playerId !== playerId) }
  return applySpecial(cleared, playerId, input, now, random)
}

// ─── Срабатывание ───────────────────────────────────────────────────────────

function snapshot(game: ShelterGame): ShelterSnapshot {
  const out: Record<string, unknown> = {}
  for (const key of SNAPSHOT_KEYS) out[key] = game[key]
  return out as unknown as ShelterSnapshot
}

function markPlayed(game: ShelterGame, playerIds: readonly string[]): ShelterGame {
  return playerIds.reduce((g, id) => updateCard(g, id, 'SPECIAL', (c) => ({ ...c, revealed: true, revealedRound: c.revealedRound ?? g.round })), game)
}

/** Откатить журнал до записи index (включительно); отменённые карты остаются сыгранными. */
function rollback(game: ShelterGame, index: number): { game: ShelterGame; cancelled: SpecialLogEntry[] } {
  const entry = game.specialLog[index]!
  const cancelled = game.specialLog.slice(index)
  const restored: ShelterGame = { ...game, ...entry.before, specialLog: game.specialLog.slice(0, index) }
  return { game: markPlayed(restored, cancelled.map((e) => e.playerId)), cancelled }
}

function cancelFor(game: ShelterGame, actorId: string, scope: 'last' | 'againstMe' | 'round'): { game: ShelterGame; cancelled: SpecialLogEntry[] } {
  const log = game.specialLog
  if (!log.length) fail('nothing', 'Отменять нечего — особые условия ещё не играли')
  if (scope === 'round') {
    const first = log.findIndex((e) => e.round === game.round)
    if (first < 0) fail('nothing', 'В этом раунде особые условия не играли')
    return rollback(game, first)
  }
  if (scope === 'againstMe') {
    const index = log.map((e) => e.playerId !== actorId && e.targets.includes(actorId)).lastIndexOf(true)
    if (index < 0) fail('nothing', 'Против вас карты не играли — отменять нечего')
    return rollback(game, index)
  }
  return rollback(game, log.length - 1)
}

function applySpecial(game: ShelterGame, playerId: string, raw: PlayInput, now: number, random: Random): ShelterGame {
  const player = playerOf(game, playerId)
  const blocker = playBlocker(game, player)
  if (blocker) fail('cannot_play', blocker)
  const special = specialOf(game, player)
  const input = validateInput(game, player, special.spec, raw)

  let next = game
  let cancelled: SpecialLogEntry[] = []
  for (const op of special.spec.ops) {
    if (op.op === 'cancel') ({ game: next, cancelled } = cancelFor(next, player.id, op.scope))
  }

  const before = snapshot(next)
  next = markPlayed(next, [player.id])
  next = runOps(next, special.spec.ops, {
    actorId: player.id,
    targets: input.targets,
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.shelter !== undefined ? { shelterIndex: input.shelter } : {}),
    title: special.title,
    now,
    random,
  })
  const entry: SpecialLogEntry = {
    id: `${now.toString(36)}-${player.id.slice(0, 6)}`,
    playerId: player.id,
    targets: input.targets,
    title: special.title,
    round: game.round,
    before,
  }
  next = { ...next, specialLog: [...next.specialLog, entry].slice(-SHELTER_LIMITS.specialLogMax) }

  const names = input.targets.map((id) => playerOf(next, id).name)
  const kind = input.kind ? ` («${HAND_TITLES[input.kind]}»)` : ''
  const at = names.length ? ` → ${names.join(', ')}` : ''
  next = note(next, `${player.name} играет «${special.title}»${at}${kind}: ${special.text}`, now)
  if (cancelled.length) next = note(next, `Отменено: ${cancelled.map((e) => `«${e.title}»`).join(', ')}`, now)
  return next
}

/** Ведущий отменяет последнюю сработавшую карту. */
export function undoLastSpecial(game: ShelterGame, now: number): ShelterGame {
  if (!game.specialLog.length) fail('nothing', 'Отменять нечего')
  const { game: next, cancelled } = rollback(game, game.specialLog.length - 1)
  return note(next, `Ведущий отменил «${cancelled[0]!.title}»`, now)
}

/** Кого можно выбрать целью — подсказка для экранов. */
export function pickable(game: ShelterGame, player: ShelterPlayer, spec: SpecialSpec): string[] {
  if (spec.pick === 'exiled') return game.players.filter((p) => p.status === 'exiled').map((p) => p.id)
  if (spec.pick === 'none' || spec.pick === 'shelter') return []
  return aliveOf(game).filter((p) => spec.pick === 'anyPlayer' || p.id !== player.id).map((p) => p.id)
}
