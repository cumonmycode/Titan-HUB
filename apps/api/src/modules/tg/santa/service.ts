/** Отправки Тайного Санты — только в личку: карточки участников и список организатору. */
import type { Database, SantaGame, SantaParticipant } from '@titan/database'
import { isBlocked, type SendResult } from '../../../lib/tgBot.js'
import { clubForDb, type TgClub } from '../club.js'
import * as repo from './repo.js'
import { MSG, organizerView, personalView, type View } from './text.js'

const SEND_PAUSE_MS = 60
const REVIEW_REPEAT_MS = 20 * 3600_000

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const sendView = (club: TgClub, chatId: string | number, view: View): Promise<SendResult> =>
  club.bot.send(chatId, view.text, { html: true, markup: view.markup })

/** Прислать участнику его карточку; после жеребьёвки это и есть доставка подопечного. */
export async function sendPersonal(club: TgClub, game: SantaGame, p: SantaParticipant): Promise<SendResult> {
  // До подтверждения в базе уже лежит черновик пар — человеку он не виден.
  const recipient = game.status === 'drawn' && p.recipientId ? await repo.participantById(club.db, p.recipientId) : null
  const sent = await sendView(club, p.tgId, personalView(game, p, recipient))
  if (sent.ok) await repo.patchParticipant(club.db, p.id, { dmOpen: true, ...(recipient && !p.deliveredAt ? { deliveredAt: new Date() } : {}) })
  else if (isBlocked(sent)) await repo.patchParticipant(club.db, p.id, { dmOpen: false })
  return sent
}

/** Разослать подопечных тем, кто их ещё не получил. Повторный вызов дублей не создаёт. */
export async function deliverPending(club: TgClub, game: SantaGame): Promise<void> {
  for (const p of await repo.undelivered(club.db, game.id)) {
    const mine = await repo.claimDelivery(club.db, p.id)
    if (!mine) continue
    const sent = await sendPersonal(club, game, mine)
    // Не ушло — снимаем отметку: повторит тик, а заблокировавший бота откроет карточку сам.
    if (!sent.ok) await repo.patchParticipant(club.db, p.id, { deliveredAt: null })
    await pause(SEND_PAUSE_MS)
  }
}

/** После рассылки у кого-то сменился подопечный: предупредить и прислать нового. */
export async function notifyChanged(club: TgClub, game: SantaGame, changed: SantaParticipant[]): Promise<void> {
  if (game.status !== 'drawn') return
  for (const p of changed) if (p.dmOpen) await club.bot.send(p.tgId, MSG.changed, { html: true })
  await deliverPending(club, game)
}

/** Управляющий проверил пары — рассылаем всем участникам, кому они дарят. */
export async function approveAndSend(club: TgClub, gameId: string): Promise<repo.DrawResult> {
  const r = await repo.approvePairs(club.db, gameId)
  const game = r === 'ok' ? await repo.gameById(club.db, gameId) : null
  // Сорвётся на полпути — остальным дошлёт минутный тик.
  if (game) await deliverPending(club, game).catch((e) => console.error('[santa] рассылка прервалась', e))
  return r
}

export async function sendReview(club: TgClub, game: SantaGame): Promise<void> {
  const sent = await sendView(club, game.organizerTgId, organizerView(game, await repo.players(club.db, game.id)))
  if (sent.ok) await repo.markReviewSent(club.db, game.id)
  else console.error(`[santa] список организатору не отправлен: ${sent.code} ${sent.error}`)
}

/** Тик раз в минуту: закрытие записи, список организатору, досылка. */
export async function santaTick(db: Database, clubId: string | null): Promise<void> {
  const game = await repo.activeGame(db)
  if (!game) return
  const club = await clubForDb(db, clubId)
  if (!club) return
  if (game.status === 'open') {
    const closed = await repo.closeEntry(db, game.id, { onlyIfDue: true })
    if (closed) await sendReview(club, closed)
  } else if (game.status === 'review') {
    if (!game.reviewSentAt || Date.now() - game.reviewSentAt.getTime() > REVIEW_REPEAT_MS) await sendReview(club, game)
  } else {
    await deliverPending(club, game)
    await repo.archiveOld(db)
  }
}
