import { Hono, type Context } from 'hono'
import { z } from 'zod'

// ─────────────────────────────────────────────────────────────────────────────
// Заявки «Подключить клуб» с главной mafhub.pro (nginx/mafhub/index.html).
// Оплаты на сайте нет: заявка уходит владельцу платформы в Telegram, дальше —
// переписка. Модуль без БД и без Telegram-клиента: отправку и лимит подставляет
// index.ts, тесты — свои заглушки.
// ─────────────────────────────────────────────────────────────────────────────

export interface LeadsDeps {
  /** Отправить текст владельцу; true — доставлено. Не бросает. */
  notify(c: Context, text: string): Promise<boolean>
  /** true — запрос в пределах лимита. */
  allow(key: string, limit: number, windowSec: number): Promise<boolean>
  clientIp(c: Context): string
}

const LIMIT_PER_IP = { count: 5, windowSec: 60 * 60 }
const LIMIT_PER_PHONE = { count: 3, windowSec: 24 * 60 * 60 }

const text = (min: number, max: number) => z.string().trim().min(min).max(max)

export const LeadSchema = z.object({
  name: text(2, 80),
  club: text(2, 120),
  city: text(2, 80),
  phone: text(5, 32),
  telegram: z.string().trim().max(64).optional().default(''),
  comment: z.string().trim().max(1000).optional().default(''),
  /** Ловушка для ботов: поле скрыто, человек его не заполняет. */
  website: z.string().max(200).optional().default(''),
})
export type Lead = z.infer<typeof LeadSchema>

/** Номер в виде +7XXXXXXXXXX; null — не похоже на телефон. */
export function normalizeLeadPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) return `+7${digits.slice(1)}`
  if (digits.length === 10 && digits.startsWith('9')) return `+7${digits}`
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`
  return null
}

/** Ник Telegram без @ и ссылок; пусто, если в поле что-то другое. */
export function normalizeTelegram(raw: string): string {
  const nick = raw.trim().replace(/^(https?:\/\/)?(t\.me\/|telegram\.me\/)/i, '').replace(/^@/, '')
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(nick) ? nick : ''
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function formatLead(lead: Lead, phone: string, telegram: string): string {
  const lines = [
    '<b>MafHUB — заявка на подключение клуба</b>',
    '',
    `Клуб: <b>${escapeHtml(lead.club)}</b>`,
    `Город: ${escapeHtml(lead.city)}`,
    `Контакт: ${escapeHtml(lead.name)}`,
    `Телефон: ${escapeHtml(phone)}`,
  ]
  if (telegram) lines.push(`Telegram: @${escapeHtml(telegram)}`)
  if (lead.comment) lines.push('', escapeHtml(lead.comment))
  return lines.join('\n')
}

const fail = (c: Context, status: 400 | 429 | 503, error: string, message: string) =>
  c.json({ error, message }, status)

export function createLeadsRouter(deps: LeadsDeps): Hono {
  const router = new Hono()

  router.post('/leads', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    const parsed = LeadSchema.safeParse(body)
    if (!parsed.success) return fail(c, 400, 'invalid', 'Заполните имя, клуб, город и телефон.')
    const lead = parsed.data
    // Бот заполнил скрытое поле — делаем вид, что всё хорошо, и ничего не шлём.
    if (lead.website) return c.json({ ok: true })

    const phone = normalizeLeadPhone(lead.phone)
    if (!phone) return fail(c, 400, 'invalid_phone', 'Проверьте номер телефона.')

    const ip = deps.clientIp(c)
    const withinIp = await deps.allow(`mafhub:lead:ip:${ip}`, LIMIT_PER_IP.count, LIMIT_PER_IP.windowSec)
    const withinPhone = await deps.allow(`mafhub:lead:phone:${phone}`, LIMIT_PER_PHONE.count, LIMIT_PER_PHONE.windowSec)
    if (!withinIp || !withinPhone) return fail(c, 429, 'too_many', 'Заявка уже отправлена — мы скоро напишем.')

    const delivered = await deps.notify(c, formatLead(lead, phone, normalizeTelegram(lead.telegram)))
    if (!delivered) return fail(c, 503, 'not_delivered', 'Не получилось отправить заявку. Попробуйте ещё раз через минуту.')
    return c.json({ ok: true })
  })

  return router
}
