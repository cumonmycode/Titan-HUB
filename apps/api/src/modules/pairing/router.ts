import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppEnv } from '../../types.js'
import { clientIp } from '../../lib/clientIp.js'
import { getSharedRedis } from '../../lib/redis.js'
import QRCode from 'qrcode'
import { PairError, pairQrPayload, pollPairing, startPairing, type PairStore } from './core.js'

// ─────────────────────────────────────────────────────────────────────────────
// Привязка со стороны экрана: код и опрос. Без входа — экран ещё ничей.
// Экран ходит на mafhub.pro (клуба он не знает); после подтверждения получает
// адрес клуба и дальше работает с ним, как раньше (/screens/device/claim).
// ─────────────────────────────────────────────────────────────────────────────

/** Не больше 30 кодов за 10 минут с одного адреса: перебор кодов экраном не нужен. */
const START_LIMIT = 30
const START_WINDOW_SEC = 600

export function redisPairStore(): PairStore {
  const redis = getSharedRedis()
  return {
    get: (key) => redis.get(key),
    set: async (key, value, ttlSec) => { await redis.set(key, value, 'EX', ttlSec) },
    setNew: async (key, value, ttlSec) => (await redis.set(key, value, 'EX', ttlSec, 'NX')) === 'OK',
    incr: async (key, ttlSec) => {
      const n = await redis.incr(key)
      if (n === 1) await redis.expire(key, ttlSec)
      return n
    },
    ttl: (key) => redis.ttl(key),
    del: async (key) => { await redis.del(key) },
  }
}

const StartSchema = z.object({
  deviceId: z.string().trim().min(4).max(100),
  model: z.string().trim().max(100).optional(),
  app: z.enum(['menu', 'launcher', 'desktop', 'tablet']).default('menu'),
})

const PollSchema = z.object({
  requestId: z.string().uuid(),
  pollSecret: z.string().min(16).max(100),
})

export function createPairingRouter(store: () => PairStore = redisPairStore) {
  const router = new Hono<AppEnv>()

  router.post('/start', zValidator('json', StartSchema), async (c) => {
    const s = store()
    try {
      const hits = await s.incr(`pair:start:${clientIp(c)}`, START_WINDOW_SEC)
      if (hits > START_LIMIT) return c.json({ error: 'Слишком много кодов — подождите несколько минут' }, 429)
      return c.json(await startPairing(s, c.req.valid('json')))
    } catch (error) {
      if (error instanceof PairError) return c.json({ error: error.message }, 503)
      console.error('[pairing] код не выдан', error)
      return c.json({ error: 'Привязка временно недоступна' }, 503)
    }
  })

  router.post('/poll', zValidator('json', PollSchema), async (c) => {
    const { requestId, pollSecret } = c.req.valid('json')
    try {
      return c.json(await pollPairing(store(), requestId, pollSecret))
    } catch (error) {
      console.error('[pairing] опрос не удался', error)
      return c.json({ error: 'Привязка временно недоступна' }, 503)
    }
  })

  // QR кода для экрана: картинку рисует сервер, у приставок своей библиотеки нет.
  // Код и так виден на экране, поэтому картинка ничего не раскрывает.
  router.get('/qr', async (c) => {
    const code = c.req.query('code') ?? ''
    if (!/^\d{4}$/.test(code)) return c.json({ error: 'Нужен код из 4 цифр' }, 400)
    const size = Math.min(1024, Math.max(128, Number(c.req.query('size')) || 512))
    const png = await QRCode.toBuffer(pairQrPayload(code), { type: 'png', width: size, margin: 1, errorCorrectionLevel: 'M' })
    return c.body(new Uint8Array(png), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=120' })
  })

  return router
}

export const pairingRouter = createPairingRouter()
