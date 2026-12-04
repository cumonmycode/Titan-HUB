/** Отправки Тайного Санты: карточки в чатах, личные карточки, список организатору. */
import type { Database, SantaGame, SantaParticipant } from '@titan/database'
import { isBlocked, type SendResult } from '../../../lib/tgBot.js'
import { clubForDb, type TgClub } from '../club.js'
import * as repo from './repo.js'
import { botLink, drawnAnnouncement, organizerView, personalView, postView, reminderText, type View } from './text.js'

const REFRESH_DELAY_MS = 2_000
const SEND_PAUSE_MS = 60
const REMIND_BEFORE_MS = 18 * 3600_000 // 18:00 накануне
const REVIEW_REPEAT_MS = 20 * 3600_000

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const sendView = (club: TgClub, chatId: string | number, view: View): Promise<SendResult> =>
  club.bot.send(chatId, view.text, { html: true, markup: view.markup })

/** Обновить карточку во всех чатах, где она висит. */
export async function refreshPosts(club: TgClub, gameId: string): Promise<void> {
  const game = await repo.gameById(club.db, gameId)
  if (!game) return
  const view = postView(game, await repo.players(club.db, gameId), await club.bot.username())
  for (const post of game.posts) await club.bot.edit(post.chatId, post.messageId, view.text, { html: true, markup: view.markup })
}

// Нажатия идут пачкой, а Telegram ограничивает правки в группе — обновляем раз в пару секунд.
const pendingRefresh = new Map<string, NodeJS.Timeout>()
export function refreshSoon(club: TgClub, gameId: string): void {
  if (pendingRefresh.has(gameId)) return
  pendingRefresh.set(gameId, setTimeout(() => {
    pendingRefresh.delete(gameId)
    refreshPosts(club, gameId).catch((e) => console.error('[santa] карточка в чате не обновилась', e))
  }, REFRESH_DELAY_MS))
}

/** Опубликовать карточку в чате и запомнить её, чтобы обновлять счётчик. */
export async function publishPost(club: TgClub, game: SantaGame, chatId: number, threadId: number | null): Promise<boolean> {
  const view = postView(game, await repo.players(club.db, game.id), await club.bot.username())
  const sent = await club.bot.send(chatId, view.text, { html: true, markup: view.markup, threadId })
  if (!sent.ok) return false
  await repo.addPost(club.db, game.id, { chatId: String(chatId), messageId: sent.messageId, threadId })
  return true
}

/** Прислать участнику его карточку; после жеребьёвки это и есть доставка подопечного. */
export async function sendPersonal(club: TgClub, game: SantaGame, p: SantaParticipant): Promise<SendResult> {
  const recipient = p.recipientId ? await repo.participantById(club.db, p.recipientId) : null
  const sent = await sendView(club, p.tgId, personalView(game, p, recipient))
  if (sent.ok) await repo.patchParticipant(club.db, p.id, { dmOpen: true, ...(recipient && !p.deliveredAt ? { deliveredAt: new Date() } : {}) })
  else if (isBlocked(sent)) await repo.patchParticipant(club.db, p.id, { dmOpen: false })
  return sent
}

/** Разослать подопечных тем, кто их ещё не получил. Повторный вызов дублей не создаёт. */
export async function deliverPending(club: TgClub, game: SantaGame): Promise<void> {
  for (const p of await repo.undelivered(club.db, game.id)) {
    if (!(await repo.claimDelivery(club.db, p.id))) continue
    const sent = await sendPersonal(club, game, { ...p, deliveredAt: new Date() })
    // Не ушло — снимаем отметку: повторит тик, а заблокировавший бота откроет карточку сам.
    if (!sent.ok) await repo.patchParticipant(club.db, p.id, { deliveredAt: null })
    await pause(SEND_PAUSE_MS)
  }
}

export async function announceDrawn(club: TgClub, game: SantaGame, count: number): Promise<void> {
  const username = await club.bot.username()
  const markup = username ? { inline_keyboard: [[{ text: '🎁 Кому я дарю?', url: botLink(username) }]] } : undefined
  for (const post of game.posts) await club.bot.send(post.chatId, drawnAnnouncement(count), { markup, threadId: post.threadId, replyTo: post.messageId })
}

export async function sendReview(club: TgClub, game: SantaGame): Promise<void> {
  const sent = await sendView(club, game.organizerTgId, organizerView(game, await repo.players(club.db, game.id)))
  if (sent.ok) await repo.markReviewSent(club.db, game.id)
  else console.error(`[santa] список организатору не отправлен: ${sent.code} ${sent.error}`)
}

async function remindChats(club: TgClub, game: SantaGame): Promise<void> {
  const now = Date.now()
  const at = game.drawAt.getTime() - REMIND_BEFORE_MS
  // Игру запустили уже после времени напоминания — анонс и так свежий.
  if (game.remindedAt || now < at || game.createdAt.getTime() > at || !(await repo.claimReminder(club.db, game.id))) return
  const username = await club.bot.username()
  const list = await repo.players(club.db, game.id)
  const card = postView(game, list, username).markup
  const join = card && 'inline_keyboard' in card ? card.inline_keyboard : []
  const markup = { inline_keyboard: [...join, ...(username ? [[{ text: 'Открыть личку с Tai', url: botLink(username) }]] : [])] }
  for (const post of game.posts) await club.bot.send(post.chatId, reminderText(game, list), { html: true, markup, threadId: post.threadId, replyTo: post.messageId })
}

/** Тик раз в минуту: напоминание накануне, закрытие записи, список организатору, досылка. */
export async function santaTick(db: Database, clubId: string | null): Promise<void> {
  const game = await repo.activeGame(db)
  if (!game) return
  const club = await clubForDb(db, clubId)
  if (!club) return
  if (game.status === 'open') {
    const closed = await repo.closeIfDue(db, game.id)
    if (!closed) {
      await remindChats(club, game)
      return
    }
    await sendReview(club, closed)
    await refreshPosts(club, game.id)
  } else if (game.status === 'review') {
    if (!game.reviewSentAt || Date.now() - game.reviewSentAt.getTime() > REVIEW_REPEAT_MS) await sendReview(club, game)
  } else {
    await deliverPending(club, game)
    await repo.archiveOld(db)
  }
}
