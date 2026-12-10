import { deckById, HAND_TITLES } from './decks.js'
import { activeMods } from './effects.js'
import { aliveOf, effectiveVotes, revealQuota, seatsOf, votersOf, votingsLeftInRound } from './engine.js'
import { pickable, playBlocker, specialOf } from './play.js'
import type { ChooseKind, Pick } from './specials.js'
import { demoSeatUrl } from './demo.js'
import { turnView } from './turns.js'
import type { EpilogueStory } from './epilogue.js'
import { catastropheVoiceUrl } from './voice.js'
import { narrationUrl } from './narration.js'
import { SHELTER_LIMITS, type HandCard, type HandKind, type ShelterGame, type ShelterMod, type ShelterPlayer, type Trait } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Что уходит по сети. Ведущий видит всё; игрок — свои карты целиком, у остальных —
// только открытые. Закрытые чужие карты не покидают сервер даже в виде номера.
// ─────────────────────────────────────────────────────────────────────────────

export interface CardView {
  kind: HandKind
  title: string
  revealed: boolean
  /** null — чужая закрытая карта. */
  text: string | null
  name?: string
  notes?: string[]
}

export interface PlayerSummary {
  id: string
  name: string
  status: ShelterPlayer['status']
  exiledRound: number | null
  online: boolean
  cards: CardView[]
  /** Сколько карт ещё открыть в этом раунде. */
  toReveal: number
  voted: boolean
  /** Действующие эффекты особых условий — видны всем: «иммунитет», «голос ×2». */
  badges: string[]
}

/** Особое условие на руке: что выбрать, чтобы его разыграть. */
export interface SpecialPlayView {
  pick: Pick
  chooseKind: ChooseKind | null
  /** Кого можно выбрать целью. */
  candidates: string[]
  /** Карта ждёт ведущего. */
  pending: boolean
  /** Почему сейчас нельзя (null — можно). */
  blocked: string | null
  /** Сервер исполняет действие сам; false — только объявление, сцену ведёт ведущий. */
  automatic: boolean
}

export interface RequestView {
  id: string
  playerId: string
  playerName: string
  title: string
  text: string
  targets: { id: string; name: string }[]
  kind: Trait | null
  kindTitle: string | null
  shelter: string | null
  at: number
}

export type EpilogueView =
  | { status: 'writing' }
  | { status: 'failed' }
  | ({ status: 'ready' } & EpilogueStory)

function epilogueView(game: ShelterGame): EpilogueView | null {
  const e = game.epilogue
  if (game.phase !== 'final' || !e) return null
  if (e.status !== 'ready') return { status: e.status }
  const { key: _key, ...story } = e
  return story
}

interface CommonView {
  code: string
  version: number
  deck: { id: string; title: string; adult: boolean }
  phase: ShelterGame['phase']
  round: number
  rounds: number
  seats: number
  aliveCount: number
  catastrophe: { title: string; term: string; text: string; notes?: string[] }
  shelter: { text: string; notes?: string[] }[]
  shelterTotal: number
  votingsLeft: number
  lastExiledId: string | null
  voting: { candidates: string[]; revote: boolean; votersCount: number; votedCount: number } | null
  verdict: ShelterGame['verdict']
  timer: ShelterGame['timer']
  /** Очередь выступлений: кто говорит, кто следующий. */
  turn: ReturnType<typeof turnView>
  feed: ShelterGame['feed']
  /** Предметы, добавленные картами, и состояние предметов убежища. */
  shelterExtra: string[]
  shelterState: ShelterGame['shelterState']
  /** Итог партии — только в финале: пишется, готов (рассказ) или не получился. */
  epilogue: EpilogueView | null
}

export interface HostView extends CommonView {
  role: 'host'
  catastropheHost: string
  /** Озвучка текста для ведущего (mp3 на mafboard.com; может ещё не быть выложена). */
  catastropheVoice: string
  /** Озвучка готового итога — только ведущему. */
  epilogueVoice: string | null
  /** голосующий → за кого (только ведущему). */
  votes: Record<string, string>
  players: PlayerSummary[]
  /** Разыгранные особые условия, ждущие решения ведущего. */
  requests: RequestView[]
  /** Название последней сработавшей карты — её можно отменить. */
  undoTitle: string | null
  /** Демо-игра: ссылка на страницу игрока за место гостя. */
  demoUrl: string | null
}

export interface PlayerView extends CommonView {
  role: 'player'
  me: {
    id: string
    name: string
    status: ShelterPlayer['status']
    canVote: boolean
    myVote: string | null
    mustProfession: boolean
    toReveal: number
    special: SpecialPlayView | null
    /** Тайно узнанное картами — только себе. */
    secrets: ShelterGame['secrets'][string]
    /** «Шпион»: за кого голосует выбранный игрок. */
    spy: { playerId: string; name: string; targetName: string | null } | null
    /** Сколько голосов весит мой голос сейчас (1 — обычный). */
    weight: number
  }
  players: PlayerSummary[]
}

function card(game: ShelterGame, c: HandCard, visible: boolean): CardView {
  const deckCard = deckById(game.deckId).cards[c.kind][c.index]
  const base: CardView = { kind: c.kind, title: HAND_TITLES[c.kind], revealed: c.revealed, text: null }
  if (!visible || !deckCard) return base
  if (c.text !== undefined) return { ...base, text: c.text }
  return {
    ...base,
    text: deckCard.text,
    ...(deckCard.title ? { name: deckCard.title } : {}),
    ...(deckCard.notes?.length ? { notes: deckCard.notes } : {}),
  }
}

function summary(game: ShelterGame, player: ShelterPlayer, online: ReadonlySet<string>, seeAll: boolean): PlayerSummary {
  return {
    id: player.id,
    name: player.name,
    status: player.status,
    exiledRound: player.exiledRound ?? null,
    online: online.has(player.id),
    cards: player.cards.map((c) => card(game, c, seeAll || c.revealed)),
    toReveal: revealQuota(game, player).left,
    voted: Boolean(game.voting?.votes[player.id]),
    badges: badgesOf(game, player),
  }
}

const KIND_LABEL: Partial<Record<ShelterMod['kind'], string>> = {
  immune: 'иммунитет',
  noVote: 'не голосует',
  blockSpecials: 'без особых карт',
  shield: 'карты не действуют',
  tieBreak: 'решает ничью',
  redirect: 'голоса уходят соседу',
  ghost: 'голосует из-за двери',
  ghostAfterExile: 'голос после изгнания',
  mark: 'чёрная метка',
}

function badgesOf(game: ShelterGame, player: ShelterPlayer): string[] {
  const name = (id?: string) => game.players.find((p) => p.id === id)?.name ?? '?'
  const out = new Set<string>()
  for (const m of activeMods(game, undefined, player.id)) {
    if (m.kind === 'weight') out.add(m.factor === 0 ? 'голос отдан' : `голос ×${m.factor}`)
    else if (m.kind === 'against') out.add(`${(m.n ?? 1) > 0 ? '+' : ''}${m.n ?? 1} против`)
    else if (m.kind === 'pact') out.add(`союз с ${name(m.otherId)}`)
    else if (m.kind === 'follow') out.add(`уйдёт с ним ${name(m.otherId)}`)
    else if (m.kind === 'couple') out.add(`пара с ${name(m.otherId)}`)
    else if (m.kind === 'proxy') out.add(`голосует как ${name(m.otherId)}`)
    else if (m.kind === 'protectCard' && m.trait) out.add(`«${HAND_TITLES[m.trait]}» под защитой`)
    else if (m.kind === 'ghostAfterExile' && player.status === 'alive') continue
    else if (KIND_LABEL[m.kind]) out.add(KIND_LABEL[m.kind]!)
  }
  if (player.cards.some((c) => c.suspended)) out.add('карта закрыта на раунд')
  return [...out]
}

function specialPlay(game: ShelterGame, player: ShelterPlayer): SpecialPlayView | null {
  if (!player.cards.length) return null
  const special = specialOf(game, player)
  if (special.revealed) return null
  return {
    pick: special.spec.pick,
    chooseKind: special.spec.chooseKind ?? null,
    candidates: pickable(game, player, special.spec),
    pending: game.requests.some((r) => r.playerId === player.id),
    blocked: playBlocker(game, player),
    automatic: special.spec.ops.length > 0,
  }
}

function requestsView(game: ShelterGame): RequestView[] {
  const name = (id: string) => game.players.find((p) => p.id === id)?.name ?? '?'
  const shelterItems = shelterItemsOf(game)
  return game.requests.flatMap((r) => {
    const player = game.players.find((p) => p.id === r.playerId)
    if (!player) return []
    const special = specialOf(game, player)
    return [{
      id: r.id,
      playerId: r.playerId,
      playerName: player.name,
      title: special.title,
      text: special.text,
      targets: r.targets.map((id) => ({ id, name: name(id) })),
      kind: r.kind ?? null,
      kindTitle: r.kind ? HAND_TITLES[r.kind] : null,
      shelter: r.shelterIndex !== undefined ? shelterItems[r.shelterIndex] ?? null : null,
      at: r.at,
    }]
  })
}

function shelterItemsOf(game: ShelterGame): string[] {
  const deck = deckById(game.deckId)
  return [...game.shelter.slice(0, game.shelterRevealed).map((i) => deck.cards.SHELTER[i]!.text), ...game.shelterExtra]
}

function common(game: ShelterGame): CommonView {
  const deck = deckById(game.deckId)
  const cat = deck.cards.CATASTROPHE[game.catastrophe]!
  return {
    code: game.code,
    version: game.version,
    deck: { id: deck.id, title: deck.title, adult: deck.adult },
    phase: game.phase,
    round: game.round,
    rounds: SHELTER_LIMITS.rounds,
    seats: seatsOf(game),
    aliveCount: aliveOf(game).length,
    catastrophe: { title: cat.title, term: cat.term, text: cat.text, ...(cat.notes?.length ? { notes: cat.notes } : {}) },
    shelter: game.shelter.slice(0, game.shelterRevealed).map((index) => {
      const s = deck.cards.SHELTER[index]!
      return { text: s.text, ...(s.notes?.length ? { notes: s.notes } : {}) }
    }),
    shelterTotal: game.shelter.length,
    votingsLeft: votingsLeftInRound(game),
    lastExiledId: game.lastExiledId,
    voting: game.voting
      ? {
          candidates: game.voting.candidates,
          revote: game.voting.revote,
          votersCount: votersOf(game).length,
          votedCount: Object.keys(game.voting.votes).length,
        }
      : null,
    verdict: game.verdict,
    timer: game.timer,
    turn: turnView(game),
    feed: game.feed.slice(-20),
    shelterExtra: game.shelterExtra,
    shelterState: game.shelterState,
    epilogue: epilogueView(game),
  }
}

export function hostView(game: ShelterGame, online: ReadonlySet<string>): HostView {
  const cat = deckById(game.deckId).cards.CATASTROPHE[game.catastrophe]!
  return {
    ...common(game),
    role: 'host',
    catastropheHost: cat.host,
    catastropheVoice: catastropheVoiceUrl(game.deckId, game.catastrophe, cat.host),
    epilogueVoice: narrationUrl(game),
    votes: game.voting ? effectiveVotes(game) : {},
    players: game.players.map((p) => summary(game, p, online, true)),
    requests: requestsView(game),
    undoTitle: game.specialLog.at(-1)?.title ?? null,
    demoUrl: demoSeatUrl(game),
  }
}

function spyOf(game: ShelterGame, me: ShelterPlayer): PlayerView['me']['spy'] {
  const m = activeMods(game, 'spyVote', me.id)[0]
  const target = m?.otherId ? game.players.find((p) => p.id === m.otherId) : undefined
  if (!target) return null
  const vote = game.voting ? effectiveVotes(game)[target.id] : undefined
  return { playerId: target.id, name: target.name, targetName: vote ? game.players.find((p) => p.id === vote)?.name ?? null : null }
}

export function playerView(game: ShelterGame, playerId: string, online: ReadonlySet<string>): PlayerView {
  const me = game.players.find((p) => p.id === playerId)
  if (!me) throw new Error('игрок не найден')
  const quota = revealQuota(game, me)
  return {
    ...common(game),
    role: 'player',
    me: {
      id: me.id,
      name: me.name,
      status: me.status,
      canVote: game.phase === 'voting' && votersOf(game).some((p) => p.id === me.id),
      myVote: game.voting?.votes[me.id] ?? null,
      mustProfession: quota.mustProfession,
      toReveal: quota.left,
      special: specialPlay(game, me),
      secrets: game.secrets[me.id] ?? [],
      spy: spyOf(game, me),
      weight: activeMods(game, 'weight', me.id).reduce((w, m) => w * (m.factor ?? 1), 1),
    },
    players: game.players.map((p) => summary(game, p, online, p.id === me.id)),
  }
}
