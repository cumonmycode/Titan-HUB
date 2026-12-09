import { getSharedRedis } from '../../../lib/redis.js'
import { withDefaults, type ShelterGame } from './types.js'

// Где лежат идущие игры «Убежища» между сообщениями. Работают они в памяти процесса,
// а снимок после каждого хода уходит в Redis: перезапуск API при деплое игру не обрывает.

/** Игра живёт сутки после последнего хода — хватит на любой вечер. */
export const SHELTER_TTL_SEC = 24 * 60 * 60

export interface ShelterStore {
  load(code: string): Promise<ShelterGame | null>
  save(game: ShelterGame): Promise<void>
  /** Коды игр ведущего — чтобы вернуться к игре после перезапуска приложения. */
  codesOf(hostUserId: string): Promise<string[]>
}

const gameKey = (code: string) => `mb:shelter:game:${code}`
const hostKey = (userId: string) => `mb:shelter:host:${userId}`

export class RedisShelterStore implements ShelterStore {
  async load(code: string): Promise<ShelterGame | null> {
    const raw = await getSharedRedis().get(gameKey(code))
    return raw ? withDefaults(JSON.parse(raw) as ShelterGame) : null
  }

  async save(game: ShelterGame): Promise<void> {
    await getSharedRedis()
      .multi()
      .set(gameKey(game.code), JSON.stringify(game), 'EX', SHELTER_TTL_SEC)
      .zadd(hostKey(game.hostUserId), game.updatedAt, game.code)
      .zremrangebyscore(hostKey(game.hostUserId), 0, game.updatedAt - SHELTER_TTL_SEC * 1000)
      .expire(hostKey(game.hostUserId), SHELTER_TTL_SEC)
      .exec()
  }

  async codesOf(hostUserId: string): Promise<string[]> {
    return getSharedRedis().zrevrange(hostKey(hostUserId), 0, 9)
  }
}

/** Для тестов и разработки без Redis. */
export class MemoryShelterStore implements ShelterStore {
  private readonly games = new Map<string, string>()

  async load(code: string): Promise<ShelterGame | null> {
    const raw = this.games.get(code)
    return raw ? withDefaults(JSON.parse(raw) as ShelterGame) : null
  }

  async save(game: ShelterGame): Promise<void> {
    this.games.set(game.code, JSON.stringify(game))
  }

  async codesOf(hostUserId: string): Promise<string[]> {
    return [...this.games.values()]
      .map((raw) => JSON.parse(raw) as ShelterGame)
      .filter((game) => game.hostUserId === hostUserId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((game) => game.code)
  }
}
