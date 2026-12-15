import { z } from 'zod'

// ─────────────────────────────────────────────────────────────────────────────
// Каталог MafBoard: какие «Другие игры» и уроки Академии видны в приложении.
// Владелец меняет его в панели (admin.mafhub.pro → MafBoard), приложение читает
// публичный GET api.mafboard.com/v1/catalog при запуске. Ключи режимов — те же,
// что в словарях игр (classic/kids/teens/adult, см. nginx/mafboard/<игра>/*.txt).
//
// Чего нет в сохранённых настройках — включено: новая игра или урок появляются
// сразу, а выключенное остаётся выключенным, пока его не включат.
// ─────────────────────────────────────────────────────────────────────────────

export const GAME_MODES = [
  { id: 'classic', title: 'Классика' },
  { id: 'kids', title: 'Дети' },
  { id: 'teens', title: 'Подростки' },
  { id: 'adult', title: '18+' },
] as const
export type GameModeId = (typeof GAME_MODES)[number]['id']

export const MAFBOARD_GAMES = [
  { id: 'alias', title: 'Alias', blurb: 'Объясни слово, не называя однокоренных', content: '13 500 слов · 27 тем' },
  { id: 'crocodile', title: 'Крокодил', blurb: 'Покажи жестами — угадавший показывает следующим', content: '5 700 слов' },
  { id: 'chpok', title: 'ЧПОК', blurb: 'Фраза и буква, очки раздаёт ведущий', content: '2 000 фраз' },
  { id: 'spy', title: 'Шпион', blurb: 'Все знают локацию, кроме шпиона. Найдите его', content: '17 тем · 850+ локаций' },
  { id: 'whoofus', title: 'Кто из нас?', blurb: 'Компания голосует, кто скорее всего…', content: '5 175 вопросов · 36 тем' },
  { id: 'boom', title: 'Бум!', blurb: 'Скрытый фитиль — успей передать телефон', content: '5 051 тема' },
  { id: 'quiz', title: 'Викторина', blurb: 'Экспресс, команды или каждый за себя', content: '5 138 вопросов · 31 тема' },
  { id: 'zeroseven', title: 'Ноль Семь', blurb: 'Ответ от 0 до 7 — пальцами на счёт три', content: '2 302 вопроса · 28 тем' },
] as const
export type GameId = (typeof MAFBOARD_GAMES)[number]['id']

export const ACADEMY_TRACKS = [
  {
    id: 'sport',
    title: 'Спортивная мафия',
    lessons: ['Город засыпает', 'Регламент дня', 'Голосование', 'Ночь', 'Игра за мирного', 'Шериф', 'Мафия', 'Дон', 'Речь и математика', 'Турнир'],
  },
  {
    id: 'city',
    title: 'Городская мафия',
    lessons: ['Добро пожаловать в город', 'Ход игры', 'Ночь в городе', 'Мирный житель', 'Комиссар', 'Доктор и любовница', 'Мафия в городе', 'Маньяк', 'Актёрская игра', 'Ведущий'],
  },
] as const
export type TrackId = (typeof ACADEMY_TRACKS)[number]['id']

export interface GameSettings {
  enabled: boolean
  /** Платная игра открыта только тем, кому владелец открыл раздел «Другие игры». */
  paid: boolean
  modes: Record<GameModeId, boolean>
}

export interface TrackSettings {
  enabled: boolean
  /** Урок i виден, если lessons[i] === true. Длина — ровно число уроков направления. */
  lessons: boolean[]
}

export interface MafboardCatalog {
  games: Record<GameId, GameSettings>
  academy: { enabled: boolean; tracks: Record<TrackId, TrackSettings> }
}

type Loose = Record<string, unknown>
const obj = (value: unknown): Loose => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : {})
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

/** Любые сохранённые данные → полный каталог: незнакомые ключи отбрасываются, недостающее — включено. */
export function normalizeCatalog(raw: unknown): MafboardCatalog {
  const root = obj(raw)
  const games = obj(root['games'])
  const academy = obj(root['academy'])
  const tracks = obj(academy['tracks'])
  return {
    games: Object.fromEntries(
      MAFBOARD_GAMES.map(({ id }) => {
        const game = obj(games[id])
        const modes = obj(game['modes'])
        return [id, {
          enabled: flag(game['enabled'], true),
          paid: flag(game['paid'], false),
          modes: Object.fromEntries(GAME_MODES.map((mode) => [mode.id, flag(modes[mode.id], true)])) as Record<GameModeId, boolean>,
        }]
      }),
    ) as Record<GameId, GameSettings>,
    academy: {
      enabled: flag(academy['enabled'], true),
      tracks: Object.fromEntries(
        ACADEMY_TRACKS.map((track) => {
          const saved = obj(tracks[track.id])
          const lessons = Array.isArray(saved['lessons']) ? (saved['lessons'] as unknown[]) : []
          return [track.id, { enabled: flag(saved['enabled'], true), lessons: track.lessons.map((_, i) => flag(lessons[i], true)) }]
        }),
      ) as Record<TrackId, TrackSettings>,
    },
  }
}

export const defaultCatalog = (): MafboardCatalog => normalizeCatalog({})

/** Тело PUT из панели: каталог целиком и ревизия, поверх которой он правился. */
export const catalogUpdateSchema = z.object({
  revision: z.number().int().min(0),
  catalog: z.object({
    games: z.record(z.string().max(40), z.object({
      enabled: z.boolean(),
      paid: z.boolean(),
      modes: z.record(z.string().max(20), z.boolean()),
    })),
    academy: z.object({
      enabled: z.boolean(),
      tracks: z.record(z.string().max(20), z.object({ enabled: z.boolean(), lessons: z.array(z.boolean()).max(50) })),
    }),
  }),
})

/**
 * Что видит приложение: только включённое. Выключенная игра не попадает в список вовсе,
 * у игры — включённые режимы; у Академии — номера видимых уроков (с 1, как в lessons.json).
 */
export function publicCatalog(catalog: MafboardCatalog, revision: number) {
  const academyOn = catalog.academy.enabled
  return {
    revision,
    games: MAFBOARD_GAMES.filter(({ id }) => catalog.games[id].enabled).map(({ id }) => ({
      id,
      paid: catalog.games[id].paid,
      modes: GAME_MODES.filter((mode) => catalog.games[id].modes[mode.id]).map((mode) => mode.id),
    })),
    academy: {
      enabled: academyOn,
      tracks: academyOn
        ? ACADEMY_TRACKS.filter((track) => catalog.academy.tracks[track.id].enabled).map((track) => ({
            id: track.id,
            lessons: catalog.academy.tracks[track.id].lessons.flatMap((on, i) => (on ? [i + 1] : [])),
          }))
        : [],
    },
  }
}

/** Сколько отдельных переключателей отличается — для «Не опубликовано: N» и журнала. */
export function countCatalogChanges(before: MafboardCatalog, after: MafboardCatalog): number {
  let changes = 0
  for (const { id } of MAFBOARD_GAMES) {
    const a = before.games[id], b = after.games[id]
    if (a.enabled !== b.enabled) changes++
    if (a.paid !== b.paid) changes++
    for (const mode of GAME_MODES) if (a.modes[mode.id] !== b.modes[mode.id]) changes++
  }
  if (before.academy.enabled !== after.academy.enabled) changes++
  for (const track of ACADEMY_TRACKS) {
    const a = before.academy.tracks[track.id], b = after.academy.tracks[track.id]
    if (a.enabled !== b.enabled) changes++
    a.lessons.forEach((on, i) => { if (on !== b.lessons[i]) changes++ })
  }
  return changes
}
