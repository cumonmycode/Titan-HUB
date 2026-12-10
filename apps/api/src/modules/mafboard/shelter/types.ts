import type { Epilogue } from './epilogue.js'
import type { ModKind } from './specials.js'

// ─────────────────────────────────────────────────────────────────────────────
// «Убежище» — игра MafBoard: ведущий в приложении, игроки на телефонах по QR.
// Состояние игры живёт на сервере (engine.ts), каждому участнику уходит своё
// представление (views.ts): игрок видит свои закрытые карты, но не чужие.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Характеристики игрока — канонический набор «Бункера»: 6 карт, к финалу одна остаётся закрытой.
 * Фобия и характер есть в колодах для будущих режимов, но пока не раздаются.
 */
export const TRAITS = ['PROF', 'BIO', 'HEALTH', 'HOBBY', 'BAG', 'FACT'] as const
export type Trait = (typeof TRAITS)[number]
/** Карты на руке: характеристики и особое условие. */
export type HandKind = Trait | 'SPECIAL'
export const HAND_KINDS: readonly HandKind[] = [...TRAITS, 'SPECIAL']

export type DeckId = 'standard' | 'adult'
export const DECK_IDS: readonly DeckId[] = ['standard', 'adult']

export interface DeckCard {
  text: string
  /** Особое условие: название («Вето»), text — действие. */
  title?: string
  /** Пояснения сложных слов, как в сноске печатной карты. */
  notes?: string[]
}

export interface DeckCatastrophe {
  title: string
  /** «2 года» — срок в убежище. */
  term: string
  /** Коротко, для всех (лицо карты). */
  text: string
  /** Подробно — ведущий читает вслух. */
  host: string
  notes?: string[]
}

export interface Deck {
  id: DeckId
  title: string
  adult: boolean
  cards: Record<HandKind | 'SHELTER', DeckCard[]> & { CATASTROPHE: DeckCatastrophe[] }
}

export interface HandCard {
  /** Номер карты в колоде этого вида: по нему не выдаётся та же карта второй раз. */
  index: number
  kind: HandKind
  revealed: boolean
  /** Раунд, в котором карту открыли (0 — открыл ведущий вне раунда или при изгнании). */
  revealedRound?: number
  /** Текст вместо карты из колоды: «Здоров», «Без багажа», изменённый возраст. */
  text?: string
  /** Карта закрыта особым условием до конца раунда и откроется снова. */
  suspended?: boolean
}

export type PlayerStatus = 'alive' | 'exiled'

export interface ShelterPlayer {
  id: string
  name: string
  /** sha256 секрета, который хранится на телефоне игрока: по нему он возвращается в игру. */
  secretHash: string
  status: PlayerStatus
  exiledRound?: number
  cards: HandCard[]
  joinedAt: number
}

export type Phase = 'lobby' | 'reveal' | 'voting' | 'verdict' | 'final'

export interface Voting {
  /** За кого можно голосовать. Пусто — за любого, кто в игре. */
  candidates: string[]
  /** голосующий → за кого. */
  votes: Record<string, string>
  /** Переголосование между лидерами. */
  revote: boolean
}

export interface Verdict {
  tally: { playerId: string; votes: number }[]
  /** Лидеры голосования (при ничьей — несколько). */
  leaders: string[]
}

export interface FeedItem {
  at: number
  text: string
}

/** Действующий эффект особого условия (иммунитет, двойной голос, пакт…). */
export interface ShelterMod {
  id: string
  kind: ModKind
  playerId: string
  otherId?: string
  factor?: number
  n?: number
  trait?: Trait
  fromRound: number
  /** null — до конца игры. */
  untilRound: number | null
  /** Сгорает после ближайшего подсчёта голосов. */
  once?: boolean
  /** Название карты — для подписи на экране. */
  source: string
}

/** Игрок разыграл особое условие — ждёт подтверждения ведущего. */
export interface SpecialRequest {
  id: string
  playerId: string
  targets: string[]
  kind?: Trait
  shelterIndex?: number
  at: number
}

/** То, что игрок тайно узнал картой («Шпион», «Рентген»). */
export interface ShelterSecret {
  at: number
  text: string
}

/** Поля игры, которые откатывает отмена особого условия. */
export const SNAPSHOT_KEYS = [
  'players', 'mods', 'seats', 'shelter', 'shelterRevealed', 'shelterExtra', 'shelterState', 'catastrophe', 'used',
  'phase', 'voting', 'verdict', 'votingsInRound', 'lastExiledId', 'bonusReveals', 'lastCandidates',
] as const
export type ShelterSnapshot = Pick<ShelterGame, (typeof SNAPSHOT_KEYS)[number]>

export interface SpecialLogEntry {
  id: string
  playerId: string
  targets: string[]
  title: string
  round: number
  before: ShelterSnapshot
}

export interface ShelterGame {
  code: string
  hostUserId: string
  deckId: DeckId
  createdAt: number
  updatedAt: number
  /** Растёт с каждым изменением: клиент отбрасывает устаревшие снимки. */
  version: number
  phase: Phase
  round: number
  /** Мест в убежище. null — половина игроков, считается при старте. */
  seats: number | null
  catastrophe: number
  /** Карты убежища этой игры (номера в колоде) и сколько из них открыто. */
  shelter: number[]
  shelterRevealed: number
  players: ShelterPlayer[]
  voting: Voting | null
  verdict: Verdict | null
  /** Сколько голосований уже прошло в этом раунде (по таблице раундов их 0–2). */
  votingsInRound: number
  /** Изгнанный последним голосует от лица всех изгнанных. */
  lastExiledId: string | null
  /** Таймер речи или обсуждения — видят все. */
  timer: { label: string; endsAt: number } | null
  /** Очередь выступлений: речи по кругу в раунде или защита лидеров ничьей. */
  turn: Turn | null
  /** Демо-игра с ботами: место гостя и его секрет — для ссылки на страницу игрока. */
  demo?: { seatId: string; secret: string } | null
  /** Итог партии — рассказ модели о том, как выжившие пережили катастрофу. */
  epilogue?: Epilogue | null
  /** Выданные номера карт по видам — замена не повторит уже сыгранную карту. */
  used: Partial<Record<HandKind | 'SHELTER' | 'CATASTROPHE', number[]>>
  feed: FeedItem[]
  /** Эффекты особых условий. */
  mods: ShelterMod[]
  /** Разыгранные особые условия, ждущие ведущего. */
  requests: SpecialRequest[]
  /** Тайно узнанное — видит только сам игрок. */
  secrets: Record<string, ShelterSecret[]>
  /** Применённые особые условия этого и прошлого раунда — для отмены. */
  specialLog: SpecialLogEntry[]
  /** Предметы, которые особые условия добавили в убежище. */
  shelterExtra: string[]
  /** Состояние предметов убежища по номеру в списке на экране. */
  shelterState: Record<string, 'broken' | 'destroyed' | 'fixed'>
  /** Внеочередные открытия карт («Перекличка», «Бармен»). */
  bonusReveals: Record<string, number>
  /** Кандидаты прошлого голосования — для «Перевыборов». */
  lastCandidates: string[]
}

/** Игры, сохранённые до особых условий, получают пустые поля. */
export function withDefaults(game: ShelterGame): ShelterGame {
  return {
    ...game,
    mods: game.mods ?? [],
    requests: game.requests ?? [],
    secrets: game.secrets ?? {},
    specialLog: game.specialLog ?? [],
    shelterExtra: game.shelterExtra ?? [],
    shelterState: game.shelterState ?? {},
    bonusReveals: game.bonusReveals ?? {},
    lastCandidates: game.lastCandidates ?? [],
    turn: game.turn ?? null,
    demo: game.demo ?? null,
    epilogue: game.epilogue ?? null,
  }
}

export type TurnMode = 'speech' | 'defence'

export interface Turn {
  mode: TurnMode
  /** Игроки в порядке выступления. */
  order: string[]
  /** Кто говорит сейчас — номер в order. */
  index: number
}

export const SHELTER_LIMITS = {
  minPlayers: 4,
  maxPlayers: 16,
  nameMax: 24,
  /** Игра идёт 5 раундов, в каждом открывается одна карта убежища. */
  rounds: 5,
  shelterCards: 5,
  feedMax: 60,
  secretsMax: 30,
  specialLogMax: 12,
  timerMaxSec: 600,
} as const

/**
 * Таблица раундов из правил «Бункера» (3-е изд.): сколько голосований в раундах 1–5
 * при 4–16 игроках. Каждое голосование изгоняет одного; всего изгоняют ⌈N/2⌉, мест — ⌊N/2⌋.
 */
export const VOTING_PLAN: Readonly<Record<number, readonly number[]>> = {
  4: [0, 0, 0, 1, 1],
  5: [0, 0, 1, 1, 1],
  6: [0, 0, 1, 1, 1],
  7: [0, 1, 1, 1, 1],
  8: [0, 1, 1, 1, 1],
  9: [0, 1, 1, 1, 2],
  10: [0, 1, 1, 1, 2],
  11: [0, 1, 1, 2, 2],
  12: [0, 1, 1, 2, 2],
  13: [0, 1, 2, 2, 2],
  14: [0, 1, 2, 2, 2],
  15: [0, 2, 2, 2, 2],
  16: [0, 2, 2, 2, 2],
}

export class ShelterError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
