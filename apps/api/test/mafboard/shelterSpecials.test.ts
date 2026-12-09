import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deckById } from '../../src/modules/mafboard/shelter/decks.js'
import {
  applyHost, applyPlayer, createGame, joinPlayer, tally, votingsLeftInRound,
  type HostCommand, type PlayerCommand, type Random,
} from '../../src/modules/mafboard/shelter/engine.js'
import { shiftAge } from '../../src/modules/mafboard/shelter/effects.js'
import { isDealableSpecial } from '../../src/modules/mafboard/shelter/specials.js'
import { ShelterError, withDefaults, type DeckId, type ShelterGame, type Trait } from '../../src/modules/mafboard/shelter/types.js'
import { hostView, playerView } from '../../src/modules/mafboard/shelter/views.js'

function seeded(seed = 11): Random {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const NOW = 2_000_000
const random = seeded()
const host = (game: ShelterGame, command: HostCommand) => applyHost(game, command, NOW, random)
const player = (game: ShelterGame, id: string, command: PlayerCommand) => applyPlayer(game, id, command, NOW)

function started(count = 6, deckId: DeckId = 'standard', seed = 11): ShelterGame {
  const rnd = seeded(seed)
  let game = createGame({ code: 'ABCDE', hostUserId: 'host-1', deckId, now: NOW, random: rnd })
  for (let i = 1; i <= count; i += 1) game = joinPlayer(game, { id: `p${i}`, name: `Игрок ${i}`, secretHash: `h${i}`, now: NOW })
  return applyHost(game, { type: 'start' }, NOW, rnd)
}

/** Дать игроку особое условие с таким текстом. */
function give(game: ShelterGame, playerId: string, text: string): ShelterGame {
  const index = deckById(game.deckId).cards.SPECIAL.findIndex((c) => c.text === text)
  assert.ok(index >= 0, `нет карты: ${text}`)
  return {
    ...game,
    players: game.players.map((p) => (p.id === playerId ? { ...p, cards: p.cards.map((c) => (c.kind === 'SPECIAL' ? { ...c, index } : c)) } : p)),
  }
}

/** Игрок разыгрывает, ведущий подтверждает. */
function play(game: ShelterGame, playerId: string, text: string, input: { targets?: string[]; kind?: Trait } = {}): ShelterGame {
  let g = give(game, playerId, text)
  g = player(g, playerId, { type: 'play', targets: input.targets ?? [], ...(input.kind ? { kind: input.kind } : {}) })
  const request = g.requests.find((r) => r.playerId === playerId)!
  return host(g, { type: 'approveSpecial', requestId: request.id })
}

const card = (game: ShelterGame, playerId: string, kind: Trait | 'SPECIAL') =>
  game.players.find((p) => p.id === playerId)!.cards.find((c) => c.kind === kind)!

function expectError(fn: () => unknown, code: string): void {
  assert.throws(fn, (error: unknown) => error instanceof ShelterError && error.code === code)
}

describe('«Убежище»: особые условия', () => {
  it('условия про фобии и характер не раздаются', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const game = started(16, 'adult', seed)
      for (const p of game.players) {
        const text = deckById('adult').cards.SPECIAL[card(game, p.id, 'SPECIAL').index]!.text
        assert.ok(isDealableSpecial(text), text)
      }
    }
  })

  it('обмен багажом срабатывает только после подтверждения ведущего', () => {
    let game = give(started(), 'p1', 'Обменяйся багажом с любым игроком.')
    const mine = card(game, 'p1', 'BAG').index
    const theirs = card(game, 'p2', 'BAG').index
    game = player(game, 'p1', { type: 'play', targets: ['p2'] })
    assert.equal(card(game, 'p1', 'BAG').index, mine)
    assert.equal(hostView(game, new Set()).requests[0]!.targets[0]!.name, 'Игрок 2')
    game = host(game, { type: 'approveSpecial', requestId: game.requests[0]!.id })
    assert.equal(card(game, 'p1', 'BAG').index, theirs)
    assert.equal(card(game, 'p2', 'BAG').index, mine)
    assert.ok(card(game, 'p1', 'SPECIAL').revealed)
    assert.equal(game.requests.length, 0)
  })

  it('отклонённая карта остаётся на руке', () => {
    let game = give(started(), 'p1', 'Обменяйся багажом с любым игроком.')
    game = player(game, 'p1', { type: 'play', targets: ['p2'] })
    game = host(game, { type: 'rejectSpecial', requestId: game.requests[0]!.id })
    assert.equal(game.requests.length, 0)
    assert.ok(!card(game, 'p1', 'SPECIAL').revealed)
    assert.equal(playerView(game, 'p1', new Set()).me.special?.pending, false)
  })

  it('без нужной цели заявку не принять', () => {
    const game = give(started(), 'p1', 'Обменяйся багажом с любым игроком.')
    expectError(() => player(game, 'p1', { type: 'play', targets: [] }), 'bad_targets')
    expectError(() => player(game, 'p1', { type: 'play', targets: ['p1'] }), 'bad_targets')
  })

  it('иммунитет: против игрока не голосуют, двойной голос сгорает после голосования', () => {
    let game = host(started(), { type: 'nextRound' })
    game = play(game, 'p1', 'Против тебя нельзя голосовать в этом раунде (сыграй до голосования).')
    game = play(game, 'p2', 'На одном голосовании твой голос считается за два.')
    game = host(game, { type: 'startVoting' })
    expectError(() => player(game, 'p3', { type: 'vote', targetId: 'p1' }), 'immune')
    game = player(game, 'p2', { type: 'vote', targetId: 'p3' })
    game = player(game, 'p4', { type: 'vote', targetId: 'p5' })
    assert.deepEqual(tally(game).leaders, ['p3'])
    assert.equal(tally(game).tally[0]!.votes, 2)
    game = host(game, { type: 'closeVoting' })
    assert.equal(game.mods.filter((m) => m.kind === 'weight').length, 0)
  })

  it('«изгоняют двоих» добавляет голосование в раунде', () => {
    let game = host(started(), { type: 'nextRound' })
    const before = votingsLeftInRound(game)
    game = play(game, 'p1', 'В этом раунде изгоняют двоих.')
    assert.equal(votingsLeftInRound(game), before + 1)
  })

  it('прикованные игроки уходят вдвоём', () => {
    let game = host(started(8, 'adult'), { type: 'nextRound' })
    game = play(game, 'p1', 'Прикуй себя к игроку — изгоняют только вдвоём.', { targets: ['p2'] })
    game = host(game, { type: 'exile', playerId: 'p2' })
    assert.equal(game.players.find((p) => p.id === 'p1')!.status, 'exiled')
    assert.equal(game.players.find((p) => p.id === 'p2')!.status, 'exiled')
  })

  it('отмена карты против себя возвращает всё как было', () => {
    let game = play(started(), 'p1', 'Обменяйся багажом с любым игроком.', { targets: ['p2'] })
    const swapped = card(game, 'p2', 'BAG').index
    game = play(game, 'p2', 'Отмени карту, сыгранную против тебя.')
    assert.notEqual(card(game, 'p2', 'BAG').index, swapped)
    assert.ok(card(game, 'p1', 'SPECIAL').revealed)
    assert.ok(card(game, 'p2', 'SPECIAL').revealed)
  })

  it('ведущий отменяет последнюю карту', () => {
    let game = started()
    const bag = card(game, 'p1', 'BAG').index
    game = play(game, 'p1', 'Обменяйся багажом с любым игроком.', { targets: ['p2'] })
    assert.equal(hostView(game, new Set()).undoTitle !== null, true)
    game = host(game, { type: 'undoSpecial' })
    assert.equal(card(game, 'p1', 'BAG').index, bag)
  })

  it('подсмотренное видит только сам игрок', () => {
    const game = play(started(), 'p1', 'Тайно посмотри факт любого игрока.', { targets: ['p2'] })
    assert.equal(playerView(game, 'p1', new Set()).me.secrets.length, 1)
    assert.match(playerView(game, 'p1', new Set()).me.secrets[0]!.text, /Игрок 2/)
    assert.equal(playerView(game, 'p2', new Set()).me.secrets.length, 0)
  })

  it('запрет на особые карты блокирует розыгрыш', () => {
    let game = play(started(), 'p1', 'Выбранный игрок не может играть особые карты в этом раунде.', { targets: ['p2'] })
    game = give(game, 'p2', 'Обменяйся багажом с любым игроком.')
    expectError(() => player(game, 'p2', { type: 'play', targets: ['p3'] }), 'cannot_play')
    assert.ok(playerView(game, 'p2', new Set()).players.find((p) => p.id === 'p2')!.badges.includes('без особых карт'))
  })

  it('«все открывают по карте» даёт внеочередное открытие', () => {
    let game = started()
    game = player(game, 'p2', { type: 'reveal', kind: 'PROF' })
    game = play(game, 'p1', 'Все игроки прямо сейчас открывают по одной карте.')
    game = player(game, 'p2', { type: 'reveal', kind: 'BAG' })
    assert.ok(card(game, 'p2', 'BAG').revealed)
    expectError(() => player(game, 'p2', { type: 'reveal', kind: 'FACT' }), 'quota')
  })

  it('возраст меняется с правильным окончанием', () => {
    assert.equal(shiftAge('Женщина, 41 год', -20), 'Женщина, 21 год')
    assert.equal(shiftAge('Мужчина, 23 года', 30), 'Мужчина, 53 года')
    assert.equal(shiftAge('Мужчина, 30 лет', -20), 'Мужчина, 10 лет')
  })

  it('старые сохранённые игры получают пустые поля', () => {
    const old = { ...started() } as Partial<ShelterGame>
    delete old.mods
    delete old.requests
    const game = withDefaults(old as ShelterGame)
    assert.deepEqual(game.mods, [])
    assert.deepEqual(game.requests, [])
    assert.ok(hostView(game, new Set()))
  })
})
