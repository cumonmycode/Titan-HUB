/**
 * Сообщение новому клиенту в личку бота после окна «Доступ к чатам» в HUB:
 * в какие чаты клуба ему открыт доступ (кнопки-ссылки) и предложение поставить My Titan
 * (iPhone / Android). Анкете из My Titan приложение не предлагаем — оно у человека уже есть.
 */
import type { Profile } from '@titan/database'
import { listChats } from '../../lib/tgChats.js'
import { botActive, readAllChatConfigs } from '../../lib/tgChatConfig.js'
import { myTitanLinks } from '../../lib/myTitanLinks.js'
import type { InlineButton } from '../../lib/tgBot.js'
import type { TgClub } from './club.js'
import { accessReason, inviteFor, memberOf } from './access.js'

const MAX_LINKS = 8

export type WelcomeResult = { sent: true; chats: string[] } | { sent: false; reason: 'no_telegram' | 'blocked' }

export async function welcomeClient(club: TgClub, profile: Profile, opts: { app: boolean }): Promise<WelcomeResult> {
  if (!profile.tgId) return { sent: false, reason: 'no_telegram' }
  const tgId = profile.tgId
  const [chats, member] = await Promise.all([listChats(club.db), memberOf(club.db, tgId)])
  const configs = await readAllChatConfigs(club.db, chats.map((c) => c.id))
  const open = chats
    .map((ch) => ({ chatId: ch.id, title: ch.title ?? 'Чат клуба', config: configs.get(ch.id)! }))
    .filter(({ config }) => botActive(config) && config.mode !== 'notify' && accessReason(config.access, { ...member, profile }) != null)
    .slice(0, MAX_LINKS)

  const links = await Promise.all(open.map(async (c) => ({ title: c.title, url: c.config.access.invite ? await inviteFor(club, c.chatId, c.config, tgId).catch(() => null) : null })))
  const buttons: InlineButton[][] = links.filter((l): l is { title: string; url: string } => !!l.url).map((l) => [{ text: `💬 ${l.title}`, url: l.url }])
  const lines = [`Привет, ${profile.nickname}! Ты теперь в клубе ${club.name} ✨`]
  if (open.length) lines.push('', `Тебе открыт доступ в ${open.length > 1 ? 'чаты' : 'чат'}: ${open.map((c) => `«${c.title}»`).join(', ')}.`, buttons.length ? 'Заходи по кнопкам ниже 👇' : 'Ссылку пришлёт администратор.')
  if (opts.app) {
    const app = await myTitanLinks()
    lines.push('', 'Поставь приложение клуба My Titan: карта клуба, бонусы, депозит, оплата и трансляции. Вход — по номеру телефона, через меня.')
    buttons.push([{ text: '📱 iPhone', url: app.ios }, { text: '🤖 Android', url: app.android }])
  }
  const result = await club.bot.send(tgId, lines.join('\n'), buttons.length ? { markup: { inline_keyboard: buttons } } : {})
  return result.ok ? { sent: true, chats: open.map((c) => c.title) } : { sent: false, reason: 'blocked' }
}
