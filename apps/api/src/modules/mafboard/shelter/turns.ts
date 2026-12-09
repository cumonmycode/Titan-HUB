import { aliveOf, fail, note, playerOf } from './engine.js'
import type { ShelterGame, Turn, TurnMode } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Очередь выступлений. По правилам «Бункера» игроки по кругу открывают карту и говорят
// минуту; каждый раунд первым говорит следующий по кругу. При ничьей каждый лидер
// защищается 30 секунд. Ведущий передаёт слово одной кнопкой — таймер ставится сам.
// ─────────────────────────────────────────────────────────────────────────────

export const TURN_SECONDS: Readonly<Record<TurnMode, number>> = { speech: 60, defence: 30 }

/** Кто и в каком порядке говорит: в раунде — все в игре со сдвигом на раунд, в защите — лидеры ничьей. */
export function turnOrder(game: ShelterGame, mode: TurnMode): string[] {
  if (mode === 'defence') {
    const leaders = game.verdict?.leaders ?? []
    if (leaders.length < 2) fail('no_tie', 'Защита нужна только при ничьей')
    return leaders
  }
  const alive = aliveOf(game)
  if (!alive.length) fail('no_players', 'Некому выступать')
  const shift = (game.round - 1) % alive.length
  return [...alive.slice(shift), ...alive.slice(0, shift)].map((p) => p.id)
}

export function startTurns(game: ShelterGame, mode: TurnMode, now: number): ShelterGame {
  const phase = mode === 'speech' ? 'reveal' : 'verdict'
  if (game.phase !== phase) fail('wrong_phase', mode === 'speech' ? 'Речи — в начале раунда, до голосования' : 'Защита — после ничьей')
  const turn: Turn = { mode, order: turnOrder(game, mode), index: 0 }
  return giveFloor({ ...game, turn }, now)
}

/** Слово следующему; изгнанных по ходу пропускаем. После последнего очередь закрывается. */
export function nextTurn(game: ShelterGame, now: number): ShelterGame {
  const turn = game.turn ?? fail('no_turns', 'Очередь выступлений не запущена')
  let index = turn.index + 1
  while (index < turn.order.length && !speaks(game, turn.order[index]!)) index += 1
  if (index >= turn.order.length) {
    const done = turn.mode === 'speech' ? 'Все выступили' : 'Защита окончена — переголосование'
    return note({ ...game, turn: null, timer: null }, done, now)
  }
  return giveFloor({ ...game, turn: { ...turn, index } }, now)
}

export function stopTurns(game: ShelterGame): ShelterGame {
  return game.turn ? { ...game, turn: null, timer: null } : game
}

function speaks(game: ShelterGame, playerId: string): boolean {
  return game.players.some((p) => p.id === playerId && p.status === 'alive')
}

function giveFloor(game: ShelterGame, now: number): ShelterGame {
  const turn = game.turn!
  const speaker = playerOf(game, turn.order[turn.index]!)
  const label = turn.mode === 'speech' ? 'Речь' : 'Защита'
  const timer = { label: `${label}: ${speaker.name}`.slice(0, 40), endsAt: now + TURN_SECONDS[turn.mode] * 1000 }
  return note({ ...game, timer }, `${label} — ${speaker.name}`, now)
}

/** Для экранов: кто говорит, кто следующий, сколько всего. */
export function turnView(game: ShelterGame): { mode: TurnMode; speakerId: string; nextId: string | null; index: number; total: number } | null {
  const turn = game.turn
  if (!turn) return null
  const speakerId = turn.order[turn.index]
  if (!speakerId) return null
  const nextId = turn.order.slice(turn.index + 1).find((id) => speaks(game, id)) ?? null
  return { mode: turn.mode, speakerId, nextId, index: turn.index + 1, total: turn.order.length }
}
