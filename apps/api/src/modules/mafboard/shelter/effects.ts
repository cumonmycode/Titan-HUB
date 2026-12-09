import { deckById, HAND_TITLES } from './decks.js'
import {
  aliveOf, cardOf, drawCatastrophe, exilePlayer, fail, note, pick, playerOf, restorePlayer, seatsOf, startVoting, updateCard,
  type Random,
} from './engine.js'
import type { KindRef, ModSpec, Op, Until, Who } from './specials.js'
import {
  SHELTER_LIMITS, TRAITS,
  type HandCard, type ShelterGame, type ShelterMod, type ShelterPlayer, type Trait,
} from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Исполнение особых условий: шаги из таблицы specials.ts над состоянием игры.
// Каждый шаг получает игру и возвращает новую. Защищённые карты («Броня») и игроков
// под «Похуистом» шаги обходят и пишут об этом в ход игры.
// ─────────────────────────────────────────────────────────────────────────────

export interface EffectContext {
  actorId: string
  targets: string[]
  kind?: Trait
  shelterIndex?: number
  title: string
  now: number
  random: Random
}

// ─── Кто есть кто ───────────────────────────────────────────────────────────

/** Соседи по кругу — в порядке входа в игру, среди тех, кто в игре. */
export function neighbour(game: ShelterGame, playerId: string, dir: 'left' | 'right'): string | null {
  const ring = aliveOf(game).map((p) => p.id)
  const at = ring.indexOf(playerId)
  if (at < 0 || ring.length < 2) return null
  const step = dir === 'right' ? 1 : -1
  return ring[(at + step + ring.length) % ring.length]!
}

function gender(game: ShelterGame, player: ShelterPlayer): 'female' | 'male' | null {
  const text = cardText(game, cardOf(player, 'BIO'))
  if (/^женщина/i.test(text)) return 'female'
  if (/^мужчина/i.test(text)) return 'male'
  return null
}

export function resolveWho(game: ShelterGame, ctx: EffectContext, who: Who): string[] {
  const alive = aliveOf(game)
  switch (who) {
    case 'self': return [ctx.actorId]
    case 'target': return ctx.targets.slice(0, 1)
    case 'targets': return ctx.targets
    case 'all': return alive.map((p) => p.id)
    case 'others': return alive.filter((p) => p.id !== ctx.actorId).map((p) => p.id)
    case 'left':
    case 'right': {
      const id = neighbour(game, ctx.actorId, who)
      return id ? [id] : []
    }
    case 'women': return alive.filter((p) => gender(game, p) === 'female').map((p) => p.id)
    case 'men': return alive.filter((p) => gender(game, p) === 'male').map((p) => p.id)
    case 'random': {
      const pool = alive.filter((p) => p.id !== ctx.actorId)
      return pool.length ? [pool[Math.min(pool.length - 1, Math.floor(ctx.random() * pool.length))]!.id] : []
    }
    case 'lastExiled': return game.lastExiledId ? [game.lastExiledId] : []
  }
}

function kindsOf(ctx: EffectContext, kinds: readonly KindRef[]): Trait[] {
  return kinds.map((k) => (k === 'chosen' ? ctx.kind ?? fail('no_kind', 'Выберите категорию карты') : k))
}

// ─── Эффекты (моды) ─────────────────────────────────────────────────────────

export function isActive(game: ShelterGame, mod: ShelterMod): boolean {
  return mod.fromRound <= game.round && (mod.untilRound === null || mod.untilRound >= game.round)
}

export function activeMods(game: ShelterGame, kind?: ShelterMod['kind'], playerId?: string): ShelterMod[] {
  return game.mods.filter((m) => isActive(game, m) && (!kind || m.kind === kind) && (!playerId || m.playerId === playerId))
}

function span(game: ShelterGame, until: Until): Pick<ShelterMod, 'fromRound' | 'untilRound' | 'once'> {
  const r = game.round
  switch (until) {
    case 'round': return { fromRound: r, untilRound: r }
    case 'nextRound': return { fromRound: r + 1, untilRound: r + 1 }
    case 'twoRounds': return { fromRound: r, untilRound: r + 1 }
    case 'voting': return { fromRound: r, untilRound: null, once: true }
    case 'game': return { fromRound: r, untilRound: null }
  }
}

const PAIRED: ReadonlySet<ShelterMod['kind']> = new Set(['pact', 'follow', 'couple', 'proxy', 'spyVote'])

function addMods(game: ShelterGame, ctx: EffectContext, spec: ModSpec): ShelterGame {
  const owners = resolveWho(game, ctx, spec.who)
  const others = spec.other ? resolveWho(game, ctx, spec.other) : [ctx.actorId]
  const trait = spec.kind ? kindsOf(ctx, [spec.kind])[0] : undefined
  const mods: ShelterMod[] = []
  for (const playerId of owners) {
    const partners: (string | undefined)[] = PAIRED.has(spec.mod) ? others.filter((id) => id !== playerId) : [undefined]
    for (const otherId of partners) {
      mods.push({
        id: `${ctx.now.toString(36)}-${game.mods.length + mods.length}`,
        kind: spec.mod,
        playerId,
        ...(otherId ? { otherId } : {}),
        ...(spec.factor !== undefined ? { factor: spec.factor } : {}),
        ...(spec.n !== undefined ? { n: spec.n } : {}),
        ...(trait ? { trait } : {}),
        ...span(game, spec.until),
        source: ctx.title,
      })
    }
  }
  return { ...game, mods: [...game.mods, ...mods] }
}

/** Карта неприкосновенна: «Броня» на неё или «Похуист» у владельца (кроме его собственных карт). */
function isGuarded(game: ShelterGame, ctx: EffectContext, playerId: string, kind?: Trait): boolean {
  if (playerId !== ctx.actorId && activeMods(game, 'shield', playerId).length) return true
  return kind !== undefined && activeMods(game, 'protectCard', playerId).some((m) => m.trait === kind)
}

// ─── Карты ──────────────────────────────────────────────────────────────────

export function cardText(game: ShelterGame, card: HandCard): string {
  if (card.text !== undefined) return card.text
  const deckCard = deckById(game.deckId).cards[card.kind][card.index]
  return deckCard ? (deckCard.title ? `${deckCard.title}. ${deckCard.text}` : deckCard.text) : ''
}

function setCard(game: ShelterGame, playerId: string, kind: Trait, card: HandCard): ShelterGame {
  return updateCard(game, playerId, kind, () => ({ ...card, kind }))
}

function drawIndex(game: ShelterGame, kind: Trait, random: Random): { game: ShelterGame; index: number } {
  const index = pick(deckById(game.deckId).cards[kind].length, game.used[kind] ?? [], random)
  return { index, game: { ...game, used: { ...game.used, [kind]: [...(game.used[kind] ?? []), index] } } }
}

function plural(n: number): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'год'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'года'
  return 'лет'
}

export function shiftAge(text: string, delta: number): string {
  return text.replace(/(\d+)\s+(года|год|лет)(?![а-я])/, (_m, age: string) => {
    const next = Math.max(1, Number(age) + delta)
    return `${next} ${plural(next)}`
  })
}

/** Обменять карты одной категории между двумя игроками. */
function exchange(game: ShelterGame, ctx: EffectContext, a: string, b: string, kind: Trait): ShelterGame {
  if (isGuarded(game, ctx, a, kind) || isGuarded(game, ctx, b, kind)) return guardedNote(game, ctx, kind)
  const cardA = cardOf(playerOf(game, a), kind)
  const cardB = cardOf(playerOf(game, b), kind)
  return setCard(setCard(game, a, kind, cardB), b, kind, cardA)
}

function guardedNote(game: ShelterGame, ctx: EffectContext, kind?: Trait): ShelterGame {
  return note(game, kind ? `«${HAND_TITLES[kind]}» защищена — эффект не сработал` : 'Игрок защищён от особых условий', ctx.now)
}

function addSecret(game: ShelterGame, playerId: string, text: string, now: number): ShelterGame {
  const list = [...(game.secrets[playerId] ?? []), { at: now, text }].slice(-SHELTER_LIMITS.secretsMax)
  return { ...game, secrets: { ...game.secrets, [playerId]: list } }
}

/** Передать карты категории по кругу (или среди выбранных) на step мест. */
function rotateCards(game: ShelterGame, ctx: EffectContext, kind: Trait, ids: string[], step: number): ShelterGame {
  const movable = ids.filter((id) => !isGuarded(game, ctx, id, kind))
  if (movable.length < 2) return game
  const cards = movable.map((id) => cardOf(playerOf(game, id), kind))
  return movable.reduce((g, id, i) => setCard(g, id, kind, cards[(i - step + cards.length * 4) % cards.length]!), game)
}

const emptyText = (kind: Trait): string => (kind === 'BAG' ? 'Без багажа' : 'Нет карты')
const opened = (c: HandCard): HandCard => (c.revealed ? c : { ...c, revealed: true, revealedRound: 0, suspended: false })

// ─── Шаги ───────────────────────────────────────────────────────────────────

export function runOps(game: ShelterGame, ops: readonly Op[], ctx: EffectContext): ShelterGame {
  return ops.reduce((g, op) => runOp(g, op, ctx), game)
}

function runOp(game: ShelterGame, op: Op, ctx: EffectContext): ShelterGame {
  const target = ctx.targets[0]
  switch (op.op) {
    case 'swap': {
      const kinds = kindsOf(ctx, op.kinds)
      const partners = op.with === 'neighbours'
        ? [neighbour(game, ctx.actorId, 'left'), neighbour(game, ctx.actorId, 'right')]
        : op.with === 'left' || op.with === 'right' ? [neighbour(game, ctx.actorId, op.with)] : [target]
      const ids = [...new Set(partners.filter((id): id is string => Boolean(id) && id !== ctx.actorId))]
      if (!ids.length) fail('no_target', 'Не с кем меняться')
      return ids.reduce((g, id) => kinds.reduce((gg, kind) => exchange(gg, ctx, ctx.actorId, id, kind), g), game)
    }
    case 'swapRandomClosed': {
      const other = playerOf(game, target ?? fail('no_target', 'Выберите игрока'))
      const me = playerOf(game, ctx.actorId)
      const pool = TRAITS.filter((k) => !cardOf(me, k).revealed && !cardOf(other, k).revealed)
      const chosen: Trait[] = []
      while (chosen.length < op.count && pool.length) chosen.push(pool.splice(Math.floor(ctx.random() * pool.length), 1)[0]!)
      return chosen.reduce((g, kind) => exchange(g, ctx, ctx.actorId, other.id, kind), game)
    }
    case 'take': {
      const from = target ?? fail('no_target', 'Выберите игрока')
      if (isGuarded(game, ctx, from, op.kind)) return guardedNote(game, ctx, op.kind)
      const taken = cardOf(playerOf(game, from), op.kind)
      return setCard(setCard(game, ctx.actorId, op.kind, taken), from, op.kind, { ...taken, text: emptyText(op.kind) })
    }
    case 'give': {
      const to = target ?? fail('no_target', 'Выберите игрока')
      const given = cardOf(playerOf(game, ctx.actorId), op.kind)
      return setCard(setCard(game, to, op.kind, given), ctx.actorId, op.kind, { ...given, text: emptyText(op.kind) })
    }
    case 'discard':
      return resolveWho(game, ctx, op.who).reduce((g, id) => (isGuarded(g, ctx, id, op.kind)
        ? guardedNote(g, ctx, op.kind)
        : updateCard(g, id, op.kind, (c) => ({ ...c, text: emptyText(op.kind) }))), game)
    case 'copy': {
      const fromId = op.from === 'self' ? ctx.actorId : target ?? fail('no_target', 'Выберите игрока')
      const text = cardText(game, cardOf(playerOf(game, fromId), op.kind))
      const to = op.to === 'self' ? [ctx.actorId] : resolveWho(game, ctx, op.to)
      return to.filter((id) => id !== fromId).reduce((g, id) => (isGuarded(g, ctx, id, op.kind)
        ? guardedNote(g, ctx, op.kind)
        : updateCard(g, id, op.kind, (c) => ({ ...c, text }))), game)
    }
    case 'rotate': {
      const kind = kindsOf(ctx, [op.kind])[0]!
      const ids = op.among === 'targets' ? ctx.targets : aliveOf(game).map((p) => p.id)
      const step = op.dir === 'opposite' ? Math.floor(ids.length / 2) : op.dir === 'right' ? 1 : -1
      return rotateCards(game, ctx, kind, ids, step)
    }
    case 'shuffle': {
      const holders = aliveOf(game).filter((p) => !isGuarded(game, ctx, p.id, op.kind) && (!op.onlyOpen || cardOf(p, op.kind).revealed))
      const cards = holders.map((p) => cardOf(p, op.kind))
      for (let i = cards.length - 1; i > 0; i -= 1) {
        const j = Math.floor(ctx.random() * (i + 1))
        const tmp = cards[i]!
        cards[i] = cards[j]!
        cards[j] = tmp
      }
      return holders.reduce((g, p, i) => setCard(g, p.id, op.kind, cards[i]!), game)
    }
    case 'reveal': {
      const kinds = kindsOf(ctx, op.kinds)
      return resolveWho(game, ctx, op.who).reduce((g, id) => kinds.reduce((gg, kind) => (id !== ctx.actorId && isGuarded(gg, ctx, id, kind)
        ? guardedNote(gg, ctx, kind)
        : updateCard(gg, id, kind, opened)), g), game)
    }
    case 'revealAll':
      return resolveWho(game, ctx, op.who).reduce((g, id) => TRAITS.reduce((gg, kind) => (id !== ctx.actorId && isGuarded(gg, ctx, id, kind)
        ? gg
        : updateCard(gg, id, kind, opened)), g), game)
    case 'freeReveal': {
      const count = op.count ?? 1
      const bonusReveals = { ...game.bonusReveals }
      for (const id of resolveWho(game, ctx, op.who)) bonusReveals[id] = (bonusReveals[id] ?? 0) + count
      return { ...game, bonusReveals }
    }
    case 'hide': {
      const kinds = kindsOf(ctx, op.kinds)
      return resolveWho(game, ctx, op.who).reduce((g, id) => kinds.reduce((gg, kind) => (isGuarded(gg, ctx, id, kind)
        ? guardedNote(gg, ctx, kind)
        : updateCard(gg, id, kind, (c) => ({ ...c, revealed: false, revealedRound: undefined, suspended: false }))), g), game)
    }
    case 'suspend':
      return resolveWho(game, ctx, op.who).reduce((g, id) => {
        const open = playerOf(g, id).cards
          .filter((c) => c.kind !== 'SPECIAL' && c.revealed && c.kind !== op.keep && !isGuarded(g, ctx, id, c.kind as Trait))
          .sort((a, b) => (b.revealedRound ?? 0) - (a.revealedRound ?? 0))
        const chosen = op.keep ? open : open.slice(0, 1)
        return chosen.reduce((gg, c) => updateCard(gg, id, c.kind, (card) => ({ ...card, revealed: false, suspended: true })), g)
      }, game)
    case 'peek':
      return resolveWho(game, ctx, op.who).reduce((g, id) => {
        const player = playerOf(g, id)
        const closed = TRAITS.filter((k) => !cardOf(player, k).revealed)
        let kinds: Trait[]
        if (op.kinds === 'all') kinds = [...TRAITS]
        else if (op.kinds === 'closed') kinds = closed
        else if (op.kinds === 'randomClosed') kinds = closed.length ? [closed[Math.floor(ctx.random() * closed.length)]!] : []
        else kinds = kindsOf(ctx, op.kinds)
        if (!kinds.length) return addSecret(g, ctx.actorId, `${player.name}: закрытых карт нет`, ctx.now)
        const lines = kinds.map((k) => `${HAND_TITLES[k]}: ${cardText(g, cardOf(player, k))}`)
        return addSecret(g, ctx.actorId, `${player.name} — ${lines.join('; ')}`, ctx.now)
      }, game)
    case 'peekShelter': {
      const next = game.shelter[game.shelterRevealed]
      const text = next === undefined ? 'Все карты убежища уже открыты' : `Скрытая карта убежища: ${deckById(game.deckId).cards.SHELTER[next]!.text}`
      return addSecret(game, ctx.actorId, text, ctx.now)
    }
    case 'redraw': {
      const kinds = kindsOf(ctx, op.kinds)
      return resolveWho(game, ctx, op.who).reduce((g, id) => kinds.reduce((gg, kind) => {
        if (isGuarded(gg, ctx, id, kind)) return guardedNote(gg, ctx, kind)
        const drawn = drawIndex(gg, kind, ctx.random)
        return updateCard(drawn.game, id, kind, (c) => ({ ...c, index: drawn.index, text: undefined }))
      }, g), game)
    }
    case 'extraCard': {
      const drawn = drawIndex(game, op.kind, ctx.random)
      const extra = deckById(game.deckId).cards[op.kind][drawn.index]!.text
      const current = cardText(game, cardOf(playerOf(game, ctx.actorId), op.kind))
      return updateCard(drawn.game, ctx.actorId, op.kind, (c) => ({ ...c, text: `${current} + ${extra}` }))
    }
    case 'setText':
      return resolveWho(game, ctx, op.who).reduce((g, id) => (isGuarded(g, ctx, id, op.kind)
        ? guardedNote(g, ctx, op.kind)
        : updateCard(g, id, op.kind, (c) => ({ ...c, text: op.text }))), game)
    case 'age':
      return resolveWho(game, ctx, op.who).reduce((g, id) => {
        if (isGuarded(g, ctx, id, 'BIO')) return guardedNote(g, ctx, 'BIO')
        const text = shiftAge(cardText(g, cardOf(playerOf(g, id), 'BIO')), op.delta)
        return updateCard(g, id, 'BIO', (c) => ({ ...c, text }))
      }, game)
    case 'mod':
      return addMods(game, ctx, op.spec)
    case 'unlink': {
      const ids = op.who === 'everyone' ? null : new Set(resolveWho(game, ctx, op.who))
      const linked = new Set(['pact', 'follow', 'couple'])
      return {
        ...game,
        mods: game.mods.filter((m) => !linked.has(m.kind) || (ids !== null && !ids.has(m.playerId) && !ids.has(m.otherId ?? ''))),
      }
    }
    case 'seats':
      return { ...game, seats: Math.max(1, seatsOf(game) + op.delta) }
    case 'revealShelter':
      if (game.shelterRevealed >= game.shelter.length) fail('no_more', 'Все карты убежища уже открыты')
      return { ...game, shelterRevealed: game.shelterRevealed + 1 }
    case 'addShelter':
      return { ...game, shelterExtra: [...game.shelterExtra, op.text] }
    case 'shelterItem': {
      const index = ctx.shelterIndex ?? fail('no_shelter', 'Выберите предмет убежища')
      if (index < 0 || index >= game.shelterRevealed + game.shelterExtra.length) fail('no_shelter', 'Нет такого предмета')
      return { ...game, shelterState: { ...game.shelterState, [String(index)]: op.state } }
    }
    case 'catastrophe':
      return drawCatastrophe(game, ctx.random)
    case 'restore': {
      const id = op.who === 'target' ? target : game.lastExiledId
      if (!id) fail('no_exiled', 'Изгнанных пока нет')
      return restorePlayer(game, id!, ctx.now)
    }
    case 'exile': {
      const id = op.who === 'self' ? ctx.actorId : target ?? fail('no_target', 'Выберите игрока')
      if (playerOf(game, id).status !== 'alive') return game
      return exilePlayer(game, id, ctx.now, false)
    }
    case 'cancelExile': {
      const exiled = game.players.filter((p) => p.status === 'exiled' && p.exiledRound === game.round)
      const restored = exiled.reduce((g, p) => restorePlayer(g, p.id, ctx.now), game)
      return addMods(restored, ctx, { mod: 'noExile', who: 'self', until: 'round' })
    }
    case 'voteNow':
      return game.phase === 'voting' ? game : startVoting(game, [], false, ctx.now)
    case 'revote': {
      let g = game
      const last = g.lastExiledId ? playerOf(g, g.lastExiledId) : null
      if (g.phase === 'verdict' && !g.verdict && last?.status === 'exiled' && last.exiledRound === g.round) {
        g = { ...restorePlayer(g, last.id, ctx.now), votingsInRound: Math.max(0, g.votingsInRound - 1) }
      }
      if (g.phase === 'voting') return { ...g, voting: { ...g.voting!, votes: {} } }
      const candidates = g.lastCandidates.filter((id) => playerOf(g, id).status === 'alive')
      return startVoting(g, candidates.length >= 2 ? candidates : [], false, ctx.now)
    }
    case 'timer':
      return { ...game, timer: { label: op.label, endsAt: ctx.now + op.seconds * 1000 } }
    case 'cancel':
      // Отмену исполняет play.ts: ей нужен журнал сыгранных карт.
      return game
  }
}
