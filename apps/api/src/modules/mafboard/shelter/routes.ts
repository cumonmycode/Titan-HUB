import type { Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { body, fail, type Env } from '../router.js'
import type { ShelterHub } from './hub.js'
import { DECK_IDS, type DeckId, type ShelterGame } from './types.js'
import { shelterSiteBase } from './voice.js'

// REST «Убежища»: ведущий создаёт игру и находит незаконченные. Сама игра идёт по WebSocket (hub.ts).

const GAMES_PER_HOUR = 30
const createSchema = z.object({
  deck: z.enum(DECK_IDS as [DeckId, ...DeckId[]]).default('standard'),
  /** demo — партия с ботами для проверки, карты уже розданы. */
  mode: z.enum(['normal', 'demo']).default('normal'),
})

/** Адрес страницы игрока: QR-код в MafBoard ведёт сюда. */
export function shelterJoinUrl(code: string): string {
  return `${shelterSiteBase()}/u/${code}`
}

function summary(game: ShelterGame) {
  return {
    code: game.code,
    joinUrl: shelterJoinUrl(game.code),
    deck: game.deckId,
    phase: game.phase,
    round: game.round,
    players: game.players.length,
    createdAt: new Date(game.createdAt).toISOString(),
    updatedAt: new Date(game.updatedAt).toISOString(),
  }
}

export function registerShelterRoutes(router: Hono<Env>, requireUser: MiddlewareHandler<Env>, hub: () => ShelterHub | null): void {
  router.post('/v1/shelter/games', requireUser, body(createSchema), async (c) => {
    const shelter = hub()
    if (!shelter) return fail(c, 503, 'unavailable', '«Убежище» временно недоступно')
    const user = c.get('user')
    if (!(await c.get('deps').limiter.hit(`mb:shelter:create:${user.id}`, GAMES_PER_HOUR, 3600))) {
      return fail(c, 429, 'rate_limited', 'Слишком много новых игр — попробуйте позже')
    }
    const input = c.req.valid('json')
    const game = await shelter.create(user.id, input.deck, input.mode === 'demo')
    return c.json(summary(game), 201)
  })

  // Озвучка итога для ведущего. Без входа: адрес знает только тот, кто видит итог (код + метка текста).
  // Range обязателен — AVPlayer в iOS без него не играет файл по сети.
  router.get('/v1/shelter/games/:code/epilogue/:file', async (c) => {
    const shelter = hub()
    const match = /^([0-9a-f]{12})\.wav$/.exec(c.req.param('file'))
    const code = c.req.param('code')
    if (!shelter || !match || !/^[A-Za-z0-9]{3,12}$/.test(code)) return fail(c, 404, 'not_found', 'Озвучки нет')
    const audio = await shelter.narrationOf(code, match[1]!)
    if (!audio) return fail(c, 404, 'not_found', 'Озвучка итога не получилась')
    const headers: Record<string, string> = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' }
    const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '')
    if (!range || (!range[1] && !range[2])) return c.body(new Uint8Array(audio), 200, { ...headers, 'Content-Length': String(audio.length) })
    const size = audio.length
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) return c.body(null, 416, { ...headers, 'Content-Range': `bytes */${size}` })
    const chunk = audio.subarray(start, end + 1)
    return c.body(new Uint8Array(chunk), 206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(chunk.length) })
  })

  router.get('/v1/shelter/games', requireUser, async (c) => {
    const shelter = hub()
    if (!shelter) return c.json({ games: [] })
    const games = await shelter.activeOf(c.get('user').id)
    return c.json({ games: games.map(summary) })
  })
}
