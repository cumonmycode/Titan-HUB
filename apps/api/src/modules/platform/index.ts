import type { Context } from 'hono'
import { clientIp } from '../../lib/clientIp.js'
import { getSharedRedis } from '../../lib/redis.js'
import { sendTelegramMessage } from '../../lib/telegram.js'
import type { AppEnv } from '../../types.js'
import { taiToken } from '../tg/club.js'
import { createLeadsRouter } from './leads.js'

// ─────────────────────────────────────────────────────────────────────────────
// Ручки платформы MafHUB (не клуба). Подключение: app.ts → app.route('/api/platform', platformRouter).
// Заявку получает владелец платформы: PLATFORM_OWNER_TG_ID, иначе MAFBOARD_ADMIN_TG_ID
// (тот же человек — ему MafBoard шлёт заявки на клубы). Шлёт Tai основного клуба,
// а если не вышло — бот MafBoard.
// ─────────────────────────────────────────────────────────────────────────────

function ownerChatId(): string | null {
  const raw = (process.env['PLATFORM_OWNER_TG_ID'] || process.env['MAFBOARD_ADMIN_TG_ID'] || '').trim()
  return /^-?\d{5,20}$/.test(raw) ? raw : null
}

async function notifyOwner(c: Context, text: string): Promise<boolean> {
  const chatId = ownerChatId()
  if (!chatId) {
    console.error('[platform] заявка не отправлена: не задан PLATFORM_OWNER_TG_ID / MAFBOARD_ADMIN_TG_ID')
    return false
  }
  const db = (c as Context<AppEnv>).var.db
  const tai = db ? await taiToken(db).catch(() => null) : null
  const tokens = [tai, process.env['MAFBOARD_BOT_TOKEN']].filter((t): t is string => !!t)
  for (const token of tokens) {
    const sent = await sendTelegramMessage(token, chatId, text, { parseMode: 'HTML' })
    if (sent.ok) return true
    console.error(`[platform] заявка не ушла через бота: ${sent.error ?? 'неизвестная ошибка'}`)
  }
  return false
}

async function allow(key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const results = await getSharedRedis().multi().set(key, '0', 'EX', windowSec, 'NX').incr(key).exec()
    const count = Number(results?.[1]?.[1])
    return !Number.isFinite(count) || count <= limit
  } catch {
    return true // без Redis заявку не теряем
  }
}

export const platformRouter = createLeadsRouter({ notify: notifyOwner, allow, clientIp })
