import { deckById, HAND_TITLES } from './decks.js'
import { activeMods, neighbour } from './effects.js'
import { approveRequest, cancelRequest, hostPlaySpecial, rejectRequest, requestSpecial, undoLastSpecial } from './play.js'
import { isDealableSpecial } from './specials.js'
import { nextTurn, startTurns, stopTurns } from './turns.js'
import {
  HAND_KINDS, SHELTER_LIMITS, ShelterError, VOTING_PLAN,
  type DeckId, type HandCard, type HandKind, type ShelterGame, type ShelterPlayer, type Trait, type Verdict,
} from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Правила «Убежища» — те же, что у «Бункера» (3-е изд.): 5 раундов; в раунде открывается
// карта убежища, каждый в игре открывает одну свою карту (в 1-м — профессию), затем
// 0–2 голосования по таблице раундов (VOTING_PLAN), каждое изгоняет одного. Голосуют все
// в игре и изгнанный последним. Ничья — защита и переголосование между лидерами, снова
// ничья — жребий. Изгнанный карты больше не открывает, в финале открывают все.
// Особые условия: игрок разыгрывает карту на телефоне (play.ts), после подтверждения
// ведущего сервер сам исполняет её действие (effects.ts) — обмены, иммунитеты, двойные
// голоса, возврат изгнанных. Условия про фобии и характер не раздаются.
//
// Каждая команда получает игру и возвращает новую — старую не трогает.
// ─────────────────────────────────────────────────────────────────────────────

export type Random = () => number

export type HostCommand =
  | { type: 'setDeck'; deck: DeckId }
  | { type: 'setSeats'; seats: number | null }
  | { type: 'rerollCatastrophe' }
  | { type: 'kick'; playerId: string }
  | { type: 'rename'; playerId: string; name: string }
  | { type: 'start' }
  | { type: 'revealShelter' }
  | { type: 'reveal'; playerId: string; kind: HandKind }
  | { type: 'hide'; playerId: string; kind: HandKind }
  | { type: 'replace'; playerId: string; kind: HandKind }
  | { type: 'swap'; playerId: string; otherId: string; kind: HandKind }
  | { type: 'startVoting'; candidates?: string[] }
  | { type: 'closeVoting' }
  | { type: 'revote' }
  | { type: 'lot' }
  | { type: 'exile'; playerId: string }
  | { type: 'restore'; playerId: string }
  | { type: 'nextRound' }
  | { type: 'finish' }
  | { type: 'timer'; seconds: number; label: string }
  | { type: 'stopTimer' }
  | { type: 'startTurns'; mode: 'speech' | 'defence' }
  | { type: 'nextTurn' }
  | { type: 'stopTurns' }
  | { type: 'rewriteEpilogue' }
  | { type: 'approveSpecial'; requestId: string }
  | { type: 'rejectSpecial'; requestId: string }
  | { type: 'hostPlay'; playerId: string; targets: string[]; kind?: Trait; shelter?: number }
  | { type: 'undoSpecial' }

export type PlayerCommand =
  | { type: 'reveal'; kind: HandKind }
  | { type: 'vote'; targetId: string | null }
  | { type: 'play'; targets: string[]; kind?: Trait; shelter?: number }
  | { type: 'cancelPlay' }

export const fail = (code: string, message: string): never => {
  throw new ShelterError(code, message)
}

// ─── Создание и лобби ───────────────────────────────────────────────────────

export function createGame(input: { code: string; hostUserId: string; deckId: DeckId; now: number; random: Random }): ShelterGame {
  const base: ShelterGame = {
    code: input.code,
    hostUserId: input.hostUserId,
    deckId: input.deckId,
    createdAt: input.now,
    updatedAt: input.now,
    version: 1,
    phase: 'lobby',
    round: 0,
    seats: null,
    catastrophe: 0,
    shelter: [],
    shelterRevealed: 0,
    players: [],
    voting: null,
    verdict: null,
    votingsInRound: 0,
    lastExiledId: null,
    timer: null,
    turn: null,
    used: {},
    feed: [],
    ...EMPTY_SPECIALS,
  }
  return drawCatastrophe(base, input.random)
}

const EMPTY_SPECIALS = {
  mods: [], requests: [], secrets: {}, specialLog: [], shelterExtra: [], shelterState: {}, bonusReveals: {}, lastCandidates: [],
} satisfies Partial<ShelterGame>

export function drawCatastrophe(game: ShelterGame, random: Random): ShelterGame {
  const total = deckById(game.deckId).cards.CATASTROPHE.length
  const index = pick(total, game.used.CATASTROPHE ?? [], random)
  return { ...game, catastrophe: index, used: { ...game.used, CATASTROPHE: [...(game.used.CATASTROPHE ?? []), index] } }
}

export function joinPlayer(game: ShelterGame, input: { id: string; name: string; secretHash: string; now: number }): ShelterGame {
  if (game.phase !== 'lobby') fail('started', 'Игра уже идёт — попросите ведущего')
  if (game.players.length >= SHELTER_LIMITS.maxPlayers) fail('full', `В игре уже ${SHELTER_LIMITS.maxPlayers} игроков`)
  const name = cleanName(input.name)
  if (game.players.some((player) => player.name.toLowerCase() === name.toLowerCase())) fail('name_taken', 'Такое имя уже есть — добавьте букву')
  const player: ShelterPlayer = { id: input.id, name, secretHash: input.secretHash, status: 'alive', cards: [], joinedAt: input.now }
  const joined = note({ ...game, players: [...game.players, player] }, `${name} в игре`, input.now)
  return { ...joined, version: game.version + 1, updatedAt: input.now }
}

export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, SHELTER_LIMITS.nameMax)
  if (!name) fail('bad_name', 'Введите имя')
  return name
}

/** Мест в убежище: заданное ведущим или половина игроков (по правилам — ⌊N/2⌋). */
export function seatsOf(game: ShelterGame): number {
  return game.seats ?? Math.max(1, Math.floor(game.players.length / 2))
}

export function aliveOf(game: ShelterGame): ShelterPlayer[] {
  return game.players.filter((p) => p.status === 'alive')
}

/**
 * Сколько голосований ещё осталось в этом раунде. По таблице раундов; если ведущий сменил
 * число мест или кого-то вернул — столько, чтобы к концу 5-го раунда в игре осталось
 * ровно столько, сколько мест. В 1-м раунде голосования нет.
 */
export function votingsLeftInRound(game: ShelterGame): number {
  if (game.phase === 'lobby' || game.phase === 'final' || game.round <= 1) return 0
  const plan = VOTING_PLAN[game.players.length] ?? []
  const need = Math.max(0, aliveOf(game).length - seatsOf(game))
  if (activeMods(game, 'noExile').length) return 0
  const extra = activeMods(game, 'extraExile').length
  const byTable = (plan[game.round - 1] ?? 0) + extra - game.votingsInRound
  const laterRounds = plan.slice(game.round).reduce((sum, n) => sum + n, 0)
  return Math.min(need, Math.max(0, byTable, need - laterRounds))
}

// ─── Команды ведущего ───────────────────────────────────────────────────────

export function applyHost(game: ShelterGame, command: HostCommand, now: number, random: Random): ShelterGame {
  const next = hostStep(game, command, now, random)
  return { ...next, version: game.version + 1, updatedAt: now }
}

function hostStep(game: ShelterGame, command: HostCommand, now: number, random: Random): ShelterGame {
  switch (command.type) {
    case 'setDeck':
      requirePhase(game, ['lobby'])
      return drawCatastrophe({ ...game, deckId: command.deck, used: {} }, random)
    case 'setSeats':
      if (command.seats !== null && (command.seats < 1 || command.seats >= Math.max(2, game.players.length))) {
        fail('bad_seats', 'Мест должно быть меньше, чем игроков')
      }
      return { ...game, seats: command.seats }
    case 'rerollCatastrophe':
      requirePhase(game, ['lobby'])
      return drawCatastrophe(game, random)
    case 'kick': {
      const player = playerOf(game, command.playerId)
      if (game.phase !== 'lobby') fail('started', 'Игра идёт — изгоните игрока голосованием или ведущим')
      return note({ ...game, players: game.players.filter((p) => p.id !== player.id) }, `${player.name} удалён из игры`, now)
    }
    case 'rename': {
      const player = playerOf(game, command.playerId)
      const name = cleanName(command.name)
      return updatePlayer(game, player.id, (p) => ({ ...p, name }))
    }
    case 'start':
      return start(game, now, random)
    case 'revealShelter':
      requirePhase(game, ['reveal', 'voting', 'verdict'])
      if (game.shelterRevealed >= game.shelter.length) fail('no_more', 'Все карты убежища уже открыты')
      return note({ ...game, shelterRevealed: game.shelterRevealed + 1 }, 'Открыта карта убежища', now)
    case 'reveal':
      return revealCard(game, command.playerId, command.kind, now, true)
    case 'hide': {
      requireStarted(game)
      const player = playerOf(game, command.playerId)
      return updateCard(game, player.id, command.kind, (card) => ({ ...card, revealed: false, revealedRound: undefined }))
    }
    case 'replace':
      return replaceCard(game, command.playerId, command.kind, now, random)
    case 'swap':
      return swapCards(game, command.playerId, command.otherId, command.kind, now)
    case 'startVoting':
      return startVoting(game, command.candidates ?? [], false, now)
    case 'closeVoting':
      return closeVoting(game, now)
    case 'revote': {
      requirePhase(game, ['verdict'])
      const leaders = game.verdict?.leaders ?? []
      if (leaders.length < 2) fail('no_tie', 'Переголосование нужно только при ничьей')
      return startVoting(game, leaders, true, now)
    }
    case 'lot': {
      requirePhase(game, ['verdict'])
      const leaders = game.verdict?.leaders ?? []
      if (leaders.length < 2) fail('no_tie', 'Жребий нужен только при ничьей')
      const chosen = leaders[Math.min(leaders.length - 1, Math.floor(random() * leaders.length))]!
      return exile(note(game, `Жребий выпал: ${playerOf(game, chosen).name}`, now), chosen, now)
    }
    case 'exile':
      return exile(game, command.playerId, now)
    case 'restore':
      return restore(game, command.playerId, now)
    case 'nextRound':
      return nextRound(game, now)
    case 'finish':
      requireStarted(game)
      return finish(game, now)
    case 'timer': {
      const seconds = Math.round(command.seconds)
      if (seconds < 1 || seconds > SHELTER_LIMITS.timerMaxSec) fail('bad_timer', 'Таймер — от 1 секунды до 10 минут')
      return { ...game, timer: { label: command.label.trim().slice(0, 40) || 'Время', endsAt: now + seconds * 1000 } }
    }
    case 'stopTimer':
      return { ...game, timer: null, turn: null }
    case 'startTurns':
      return startTurns(game, command.mode, now)
    case 'nextTurn':
      return nextTurn(game, now)
    case 'stopTurns':
      return stopTurns(game)
    case 'rewriteEpilogue':
      // Итог пишет hub: пустое поле в финале — сигнал написать заново.
      if (game.phase !== 'final') throw new ShelterError('not_final', 'Итог пишется после финала')
      return { ...game, epilogue: null }
    case 'approveSpecial':
      return approveRequest(game, command.requestId, now, random)
    case 'rejectSpecial':
      return rejectRequest(game, command.requestId, now)
    case 'hostPlay':
      return hostPlaySpecial(game, command.playerId, {
        targets: command.targets,
        ...(command.kind ? { kind: command.kind } : {}),
        ...(command.shelter !== undefined ? { shelter: command.shelter } : {}),
      }, now, random)
    case 'undoSpecial':
      return undoLastSpecial(game, now)
  }
}

function start(game: ShelterGame, now: number, random: Random): ShelterGame {
  requirePhase(game, ['lobby'])
  if (game.players.length < SHELTER_LIMITS.minPlayers) fail('few_players', `Нужно хотя бы ${SHELTER_LIMITS.minPlayers} игрока`)
  const seats = seatsOf(game)
  if (seats >= game.players.length) fail('bad_seats', 'Мест должно быть меньше, чем игроков')
  const deck = deckById(game.deckId)
  let used = { ...game.used }
  const players = game.players.map((player) => {
    const cards = HAND_KINDS.map((kind): HandCard => {
      const index = pick(deck.cards[kind].length, [...(used[kind] ?? []), ...undealable(game, kind)], random)
      used = { ...used, [kind]: [...(used[kind] ?? []), index] }
      return { index, kind, revealed: false }
    })
    return { ...player, cards, status: 'alive' as const }
  })
  const shelter: number[] = []
  for (let i = 0; i < SHELTER_LIMITS.shelterCards; i += 1) {
    shelter.push(pick(deck.cards.SHELTER.length, [...(used.SHELTER ?? []), ...shelter], random))
  }
  used = { ...used, SHELTER: [...(used.SHELTER ?? []), ...shelter] }
  return note(
    {
      ...game, ...EMPTY_SPECIALS, players, seats, shelter, shelterRevealed: 1, used,
      phase: 'reveal', round: 1, voting: null, verdict: null, votingsInRound: 0, lastExiledId: null, timer: null, turn: null,
    },
    `Раунд 1. Игроков ${game.players.length}, мест в убежище — ${seats}. Все открывают профессию`,
    now,
  )
}

function nextRound(game: ShelterGame, now: number): ShelterGame {
  requirePhase(game, ['reveal', 'verdict'])
  if (game.round >= SHELTER_LIMITS.rounds) return finish(game, now)
  const round = game.round + 1
  const shelterRevealed = Math.max(game.shelterRevealed, Math.min(round, game.shelter.length))
  // Карты, закрытые особым условием на раунд, снова открыты; истёкшие эффекты уходят.
  const players = game.players.map((p) => ({
    ...p,
    cards: p.cards.map((c) => (c.suspended ? { ...c, revealed: true, suspended: false } : c)),
  }))
  const mods = game.mods.filter((m) => m.untilRound === null || m.untilRound >= round)
  return note(
    { ...game, players, mods, phase: 'reveal', round, shelterRevealed, voting: null, verdict: null, votingsInRound: 0, timer: null, turn: null },
    `Раунд ${round}. Открыта карта убежища, каждый открывает одну карту`,
    now,
  )
}

function revealCard(game: ShelterGame, playerId: string, kind: HandKind, now: number, byHost: boolean): ShelterGame {
  requireStarted(game)
  const player = playerOf(game, playerId)
  const card = cardOf(player, kind)
  if (card.revealed) return game
  if (!byHost && kind === 'SPECIAL') return requestSpecial(game, player.id, { targets: [] }, now)
  let revealedRound = 0
  let bonusReveals = game.bonusReveals
  if (!byHost) {
    if (player.status !== 'alive') fail('exiled', 'Изгнанные открывают карты только в финале')
    const quota = revealQuota(game, player)
    if (quota.regular > 0) {
      if (quota.mustProfession && kind !== 'PROF') fail('profession_first', 'В первом раунде все открывают профессию')
      revealedRound = game.round
    } else if (quota.bonus > 0) {
      bonusReveals = { ...bonusReveals, [player.id]: quota.bonus - 1 }
    } else if (game.phase !== 'reveal') {
      fail('wrong_phase', 'Карты открывают в начале раунда, до голосования')
    } else {
      fail('quota', 'В этом раунде вы уже открыли карту')
    }
  }
  const updated = updateCard({ ...game, bonusReveals }, player.id, kind, (c) => ({ ...c, revealed: true, revealedRound, suspended: false }))
  const verb = kind === 'SPECIAL' ? 'играет особое условие' : `открывает «${HAND_TITLES[kind]}»`
  return note(updated, `${player.name} ${verb}`, now)
}

/**
 * Карта за раунд: в первом — профессия, дальше — любая. Сверх этого — открытия, которые
 * дали особые условия («Все прямо сейчас открывают по карте»): их можно в любой фазе.
 */
export function revealQuota(game: ShelterGame, player: ShelterPlayer): { left: number; regular: number; bonus: number; mustProfession: boolean } {
  const opened = player.cards.filter((c) => c.kind !== 'SPECIAL' && c.revealedRound === game.round).length
  const profession = player.cards.find((c) => c.kind === 'PROF')
  const mustProfession = game.round === 1 && !profession?.revealed
  const alive = player.status === 'alive' && game.phase !== 'lobby' && game.phase !== 'final'
  const closed = player.cards.filter((c) => c.kind !== 'SPECIAL' && !c.revealed).length
  const regular = alive && game.phase === 'reveal' ? Math.min(closed, Math.max(0, 1 - opened)) : 0
  const bonus = alive ? Math.min(closed - regular, game.bonusReveals[player.id] ?? 0) : 0
  return { left: regular + bonus, regular, bonus: Math.max(0, bonus), mustProfession: mustProfession && regular > 0 }
}

function replaceCard(game: ShelterGame, playerId: string, kind: HandKind, now: number, random: Random): ShelterGame {
  requireStarted(game)
  const player = playerOf(game, playerId)
  const total = deckById(game.deckId).cards[kind].length
  const index = pick(total, [...(game.used[kind] ?? []), ...undealable(game, kind)], random)
  const updated = updateCard(game, player.id, kind, (card) => ({ ...card, index, text: undefined }))
  return note({ ...updated, used: { ...updated.used, [kind]: [...(updated.used[kind] ?? []), index] } }, `${player.name}: новая карта «${HAND_TITLES[kind]}»`, now)
}

function swapCards(game: ShelterGame, playerId: string, otherId: string, kind: HandKind, now: number): ShelterGame {
  requireStarted(game)
  const a = playerOf(game, playerId)
  const b = playerOf(game, otherId)
  if (a.id === b.id) fail('same_player', 'Выберите другого игрока')
  const cardA = cardOf(a, kind)
  const cardB = cardOf(b, kind)
  const withA = updateCard(game, a.id, kind, () => cardB)
  const withB = updateCard(withA, b.id, kind, () => cardA)
  return note(withB, `${a.name} и ${b.name} меняются картами «${HAND_TITLES[kind]}»`, now)
}

/**
 * Кто голосует: все в игре и изгнанный последним (от лица всех изгнанных), плюс изгнанные,
 * которым карта разрешила голосовать. Без тех, кому карта запретила, и тех, за кого
 * голосует другой игрок.
 */
export function votersOf(game: ShelterGame): ShelterPlayer[] {
  const ghosts = new Set(activeMods(game, 'ghost').map((m) => m.playerId))
  for (const m of activeMods(game, 'ghostAfterExile')) {
    const p = game.players.find((x) => x.id === m.playerId)
    if (p?.status === 'exiled' && (p.exiledRound ?? 0) + 1 >= game.round) ghosts.add(p.id)
  }
  const silenced = new Set([...activeMods(game, 'noVote'), ...activeMods(game, 'proxy')].map((m) => m.playerId))
  return game.players.filter((p) => (p.status === 'alive' || p.id === game.lastExiledId || ghosts.has(p.id)) && !silenced.has(p.id))
}

export function startVoting(game: ShelterGame, candidates: string[], revote: boolean, now: number): ShelterGame {
  requirePhase(game, ['reveal', 'verdict'])
  const alive = aliveOf(game)
  for (const id of candidates) {
    if (!alive.some((p) => p.id === id)) fail('bad_candidate', 'Голосовать можно только за тех, кто в игре')
  }
  if (alive.length <= seatsOf(game)) fail('no_vote', 'Все оставшиеся уже помещаются в убежище')
  const text = revote
    ? `Переголосование между: ${candidates.map((id) => playerOf(game, id).name).join(', ')}`
    : 'Голосование: кого не пускаем в убежище?'
  return note({ ...game, phase: 'voting', voting: { candidates, votes: {}, revote }, verdict: null, timer: null, turn: null }, text, now)
}

function closeVoting(game: ShelterGame, now: number): ShelterGame {
  requirePhase(game, ['voting'])
  const verdict = tally(game)
  const names = verdict.leaders.map((id) => playerOf(game, id).name).join(', ')
  const text = !verdict.leaders.length
    ? 'Никто не проголосовал'
    : verdict.leaders.length > 1 ? `Ничья: ${names}` : `Изгоняем: ${names}`
  // Разовые эффекты («на одном голосовании голос за два») сгорают.
  const mods = game.mods.filter((m) => !(m.once && m.fromRound <= game.round))
  return note({ ...game, mods, phase: 'verdict', verdict, lastCandidates: game.voting?.candidates ?? [] }, text, now)
}

/** Голоса с учётом особых условий: вес, союзы, иммунитеты, перенаправления, «+1 против». */
export function effectiveVotes(game: ShelterGame): Record<string, string> {
  const votes: Record<string, string> = { ...(game.voting?.votes ?? {}) }
  for (const m of activeMods(game, 'proxy')) {
    const lead = m.otherId ? votes[m.otherId] : undefined
    if (lead && lead !== m.playerId) votes[m.playerId] = lead
    else delete votes[m.playerId]
  }
  for (const m of activeMods(game, 'noVote')) delete votes[m.playerId]
  return votes
}

export function tally(game: ShelterGame): Verdict {
  const votes = effectiveVotes(game)
  const candidates = game.voting?.candidates ?? []
  const immune = new Set(activeMods(game, 'immune').map((m) => m.playerId))
  const pacts = activeMods(game, 'pact')
  const allied = (a: string, b: string) => pacts.some((m) => (m.playerId === a && m.otherId === b) || (m.playerId === b && m.otherId === a))
  const eligible = (id: string) => {
    const p = game.players.find((x) => x.id === id)
    return p?.status === 'alive' && !immune.has(id) && (!candidates.length || candidates.includes(id))
  }
  const counts = new Map<string, number>()
  const add = (id: string, n: number) => counts.set(id, Math.max(0, (counts.get(id) ?? 0) + n))
  for (const [voter, rawTarget] of Object.entries(votes)) {
    if (allied(voter, rawTarget)) continue
    let target = rawTarget
    if (activeMods(game, 'redirect', target).length) target = neighbour(game, target, 'left') ?? target
    if (!eligible(target)) continue
    const weight = activeMods(game, 'weight', voter).reduce((w, m) => w * (m.factor ?? 1), 1)
    if (weight > 0) add(target, weight)
  }
  for (const m of activeMods(game, 'against')) if (eligible(m.playerId)) add(m.playerId, m.n ?? 1)
  const ordered = [...counts.entries()]
    .filter(([, n]) => n > 0)
    .map(([playerId, n]) => ({ playerId, votes: n }))
    .sort((a, b) => b.votes - a.votes)
  return { tally: ordered, leaders: leadersOf(game, ordered, votes, eligible) }
}

function leadersOf(
  game: ShelterGame,
  ordered: { playerId: string; votes: number }[],
  votes: Record<string, string>,
  eligible: (id: string) => boolean,
): string[] {
  if (!ordered.length) return []
  let leaders: string[]
  if (activeMods(game, 'leastVotes').length) {
    const pool = game.players.filter((p) => eligible(p.id)).map((p) => ({ id: p.id, n: ordered.find((r) => r.playerId === p.id)?.votes ?? 0 }))
    const min = Math.min(...pool.map((r) => r.n))
    leaders = pool.filter((r) => r.n === min).map((r) => r.id)
  } else if (activeMods(game, 'secondPlace').length) {
    const levels = [...new Set(ordered.map((r) => r.votes))]
    const level = levels[1] ?? levels[0]!
    leaders = ordered.filter((r) => r.votes === level).map((r) => r.playerId)
  } else {
    leaders = ordered.filter((r) => r.votes === ordered[0]!.votes).map((r) => r.playerId)
  }
  if (leaders.length > 1) {
    for (const m of activeMods(game, 'tieBreak')) {
      const choice = votes[m.playerId]
      if (choice && leaders.includes(choice)) return [choice]
    }
  }
  return leaders
}

function exile(game: ShelterGame, playerId: string, now: number): ShelterGame {
  requirePhase(game, ['reveal', 'voting', 'verdict'])
  return exilePlayer(game, playerId, now, true)
}

/**
 * Изгнать игрока. byVerdict — итог голосования или решение ведущего (раунд переходит к
 * итогу); иначе — действие карты, фаза не меняется. Кто связан с изгнанным картой
 * («уйдёт с тобой», «прикуй себя») — уходит следом.
 */
export function exilePlayer(game: ShelterGame, playerId: string, now: number, byVerdict: boolean): ShelterGame {
  const player = playerOf(game, playerId)
  if (player.status !== 'alive') fail('exiled', `${player.name} уже изгнан`)
  const counted = byVerdict && game.voting ? 1 : 0
  let next = updatePlayer(game, player.id, (p) => ({ ...p, status: 'exiled', exiledRound: game.round }))
  next = byVerdict
    ? { ...next, voting: null, verdict: null, phase: 'verdict', lastExiledId: player.id, votingsInRound: game.votingsInRound + counted, timer: null, turn: null }
    : { ...next, lastExiledId: player.id }
  next = note(next, `${player.name} изгнан`, now)
  for (const m of activeMods(next, 'follow', player.id)) {
    const other = m.otherId ? next.players.find((p) => p.id === m.otherId) : undefined
    if (other?.status === 'alive' && next.phase !== 'final') {
      next = exilePlayer(note(next, `${other.name} уходит вместе с ${player.name} («${m.source}»)`, now), other.id, now, false)
    }
  }
  return next.phase !== 'final' && aliveOf(next).length <= seatsOf(next) ? finish(next, now) : next
}

export function restorePlayer(game: ShelterGame, playerId: string, now: number): ShelterGame {
  return restore(game, playerId, now)
}

function restore(game: ShelterGame, playerId: string, now: number): ShelterGame {
  requireStarted(game)
  const player = playerOf(game, playerId)
  if (player.status === 'alive') return game
  const back = updatePlayer(game, player.id, (p) => ({ ...p, status: 'alive', exiledRound: undefined }))
  const lastExiledId = game.lastExiledId === player.id
    ? latestExiled(back)
    : game.lastExiledId
  const reopened = game.phase === 'final' ? { ...back, phase: 'verdict' as const } : back
  return note({ ...reopened, lastExiledId }, `${player.name} возвращается в игру`, now)
}

function latestExiled(game: ShelterGame): string | null {
  const exiled = game.players.filter((p) => p.status === 'exiled').sort((a, b) => (b.exiledRound ?? 0) - (a.exiledRound ?? 0))
  return exiled[0]?.id ?? null
}

/** Финал: в убежище — кто остался; все открывают характеристики (особые условия — по желанию). */
function finish(game: ShelterGame, now: number): ShelterGame {
  const survivors = aliveOf(game).map((p) => p.name)
  const players = game.players.map((p) => ({
    ...p,
    cards: p.cards.map((c) => (c.revealed || c.kind === 'SPECIAL' ? c : { ...c, revealed: true, revealedRound: 0 })),
  }))
  return note(
    { ...game, players, phase: 'final', voting: null, verdict: null, timer: null, turn: null, shelterRevealed: game.shelter.length },
    `Двери убежища закрылись. Внутри: ${survivors.join(', ') || 'никого'}`,
    now,
  )
}

// ─── Команды игрока ─────────────────────────────────────────────────────────

export function applyPlayer(game: ShelterGame, playerId: string, command: PlayerCommand, now: number): ShelterGame {
  const next = playerStep(game, playerId, command, now)
  return next === game ? game : { ...next, version: game.version + 1, updatedAt: now }
}

function playerStep(game: ShelterGame, playerId: string, command: PlayerCommand, now: number): ShelterGame {
  switch (command.type) {
    case 'reveal':
      return revealCard(game, playerId, command.kind, now, false)
    case 'vote':
      return vote(game, playerId, command.targetId)
    case 'play':
      return requestSpecial(game, playerId, {
        targets: command.targets,
        ...(command.kind ? { kind: command.kind } : {}),
        ...(command.shelter !== undefined ? { shelter: command.shelter } : {}),
      }, now)
    case 'cancelPlay':
      return cancelRequest(game, playerId)
  }
}

function vote(game: ShelterGame, voterId: string, targetId: string | null): ShelterGame {
  requirePhase(game, ['voting'])
  const voting = game.voting!
  const voter = playerOf(game, voterId)
  if (activeMods(game, 'noVote', voter.id).length) fail('not_voter', 'В этом голосовании вы не голосуете')
  const proxy = activeMods(game, 'proxy', voter.id)[0]
  if (proxy) fail('not_voter', `За вас голосует ${playerOf(game, proxy.otherId ?? '').name}`)
  if (!votersOf(game).some((p) => p.id === voter.id)) fail('not_voter', 'Изгнанных представляет изгнанный последним')
  if (targetId === null) {
    const { [voterId]: _removed, ...rest } = voting.votes
    return { ...game, voting: { ...voting, votes: rest } }
  }
  const target = playerOf(game, targetId)
  if (target.id === voter.id) fail('self_vote', 'За себя голосовать нельзя')
  if (target.status !== 'alive') fail('exiled', 'Этот игрок уже изгнан')
  if (voting.candidates.length && !voting.candidates.includes(target.id)) fail('not_candidate', 'Сейчас голосуют только за лидеров')
  if (activeMods(game, 'immune', target.id).length) fail('immune', `У ${target.name} иммунитет — против него не голосуют`)
  if (activeMods(game, 'pact').some((m) => (m.playerId === voter.id && m.otherId === target.id) || (m.playerId === target.id && m.otherId === voter.id))) {
    fail('pact', 'Вы в союзе — голосовать друг против друга нельзя')
  }
  return { ...game, voting: { ...voting, votes: { ...voting.votes, [voterId]: target.id } } }
}

// ─── Помощники ──────────────────────────────────────────────────────────────

/** Случайный номер карты, ещё не выданный в этой игре; если колода кончилась — любой. */
export function pick(total: number, used: readonly number[], random: Random): number {
  const taken = new Set(used)
  const free: number[] = []
  for (let i = 0; i < total; i += 1) if (!taken.has(i)) free.push(i)
  const pool = free.length ? free : Array.from({ length: total }, (_, i) => i)
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!
}

function requirePhase(game: ShelterGame, phases: ShelterGame['phase'][]): void {
  if (!phases.includes(game.phase)) fail('wrong_phase', 'Сейчас это сделать нельзя')
}

function requireStarted(game: ShelterGame): void {
  if (game.phase === 'lobby') fail('not_started', 'Игра ещё не началась')
}

export function playerOf(game: ShelterGame, playerId: string): ShelterPlayer {
  return game.players.find((p) => p.id === playerId) ?? fail('no_player', 'Нет такого игрока')
}

export function cardOf(player: ShelterPlayer, kind: HandKind): HandCard {
  return player.cards.find((c) => c.kind === kind) ?? fail('no_card', 'Нет такой карты')
}

export function updatePlayer(game: ShelterGame, playerId: string, change: (player: ShelterPlayer) => ShelterPlayer): ShelterGame {
  return { ...game, players: game.players.map((p) => (p.id === playerId ? change(p) : p)) }
}

export function updateCard(game: ShelterGame, playerId: string, kind: HandKind, change: (card: HandCard) => HandCard): ShelterGame {
  return updatePlayer(game, playerId, (p) => ({ ...p, cards: p.cards.map((c) => (c.kind === kind ? { ...change(c), kind } : c)) }))
}

export function note(game: ShelterGame, text: string, now: number): ShelterGame {
  return { ...game, feed: [...game.feed, { at: now, text }].slice(-SHELTER_LIMITS.feedMax) }
}

/** Номера карт, которые не раздаются: особые условия про фобии и характер. */
function undealable(game: ShelterGame, kind: HandKind): number[] {
  if (kind !== 'SPECIAL') return []
  return deckById(game.deckId).cards.SPECIAL.flatMap((c, i) => (isDealableSpecial(c.text) ? [] : [i]))
}
