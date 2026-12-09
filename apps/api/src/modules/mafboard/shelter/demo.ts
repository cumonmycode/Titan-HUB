import { createHash } from 'node:crypto'
import { activeMods } from './effects.js'
import { aliveOf, applyHost, applyPlayer, joinPlayer, revealQuota, votersOf, type Random } from './engine.js'
import { ShelterError, type ShelterGame } from './types.js'
import { shelterSiteBase } from './voice.js'

// ─────────────────────────────────────────────────────────────────────────────
// Демо-игра для проверки: ведущий получает настоящую партию с ботами и уже розданными
// картами — можно нажимать любые кнопки. Боты сами открывают карты и голосуют. Одно место
// («Гость») — для страницы игрока: ссылка открывает его без ввода имени.
// ─────────────────────────────────────────────────────────────────────────────

const BOTS = ['Аня', 'Тимур', 'Лиза', 'Марат', 'Дана', 'Руслан', 'Мила'] as const
const SEAT_NAME = 'Гость'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Лобби → демо: семь ботов и место гостя, карты розданы, идёт первый раунд. */
export function startDemo(game: ShelterGame, seat: { id: string; secret: string }, now: number, random: Random): ShelterGame {
  let next = joinPlayer(game, { id: seat.id, name: SEAT_NAME, secretHash: sha256(seat.secret), now })
  BOTS.forEach((name, i) => {
    next = joinPlayer(next, { id: `bot${i + 1}x${seat.id.slice(0, 4)}`, name, secretHash: sha256(`${seat.secret}:${i}`), now })
  })
  next = applyHost(next, { type: 'start' }, now, random)
  return { ...next, demo: { seatId: seat.id, secret: seat.secret } }
}

/** Ссылка на страницу игрока за место гостя. Секрет — во фрагменте: он не уходит на сервер в запросе страницы. */
export function demoSeatUrl(game: ShelterGame): string | null {
  if (!game.demo) return null
  return `${shelterSiteBase()}/u/${game.code}#demo=${game.demo.seatId}.${game.demo.secret}`
}

export function botIds(game: ShelterGame): string[] {
  return game.demo ? game.players.filter((p) => p.id !== game.demo!.seatId).map((p) => p.id) : []
}

/** Ход ботов: в начале раунда каждый открывает карту, в голосовании — голосует. Гость ходит сам. */
export function botsAct(game: ShelterGame, now: number, random: Random): ShelterGame {
  if (!game.demo) return game
  const bots = new Set(botIds(game))
  let next = game
  if (next.phase === 'reveal') {
    for (const bot of aliveOf(next).filter((p) => bots.has(p.id))) {
      const quota = revealQuota(next, bot)
      if (quota.regular <= 0) continue
      const closed = bot.cards.filter((c) => !c.revealed && c.kind !== 'SPECIAL')
      const card = quota.mustProfession ? closed.find((c) => c.kind === 'PROF') : closed[Math.floor(random() * closed.length)]
      if (card) next = attempt(next, () => applyPlayer(next, bot.id, { type: 'reveal', kind: card.kind }, now))
    }
  }
  if (next.phase === 'voting' && next.voting) {
    for (const voter of votersOf(next).filter((p) => bots.has(p.id) && !next.voting!.votes[p.id])) {
      const targets = targetsFor(next, voter.id)
      const target = targets[Math.floor(random() * targets.length)]
      if (target) next = attempt(next, () => applyPlayer(next, voter.id, { type: 'vote', targetId: target }, now))
    }
  }
  return next
}

function targetsFor(game: ShelterGame, voterId: string): string[] {
  const candidates = game.voting?.candidates ?? []
  const immune = new Set(activeMods(game, 'immune').map((m) => m.playerId))
  return aliveOf(game)
    .map((p) => p.id)
    .filter((id) => id !== voterId && !immune.has(id) && (!candidates.length || candidates.includes(id)))
}

/** Бот не может сходить (карта запретила голосовать и т. п.) — просто пропускает ход. */
function attempt(game: ShelterGame, step: () => ShelterGame): ShelterGame {
  try {
    return step()
  } catch (error) {
    if (error instanceof ShelterError) return game
    throw error
  }
}
