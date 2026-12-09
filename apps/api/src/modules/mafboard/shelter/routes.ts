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

  router.get('/v1/shelter/games', requireUser, async (c) => {
    const shelter = hub()
    if (!shelter) return c.json({ games: [] })
    const games = await shelter.activeOf(c.get('user').id)
    return c.json({ games: games.map(summary) })
  })
}
