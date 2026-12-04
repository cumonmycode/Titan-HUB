/** Хранение Тайного Санты: игра, участники, пары. Правила переходов — в транзакциях. */
import {
  santaGames, santaManagers, santaParticipants, eq, and, asc, inArray, isNull, isNotNull, lt, lte,
  type Database, type SantaAwaiting, type SantaGame, type SantaGameStatus, type SantaParticipant,
} from '@titan/database'
import { changedSantas, drawCycle, dropFromPairs, MIN_PLAYERS, reassign } from './draw.js'

const ACTIVE: SantaGameStatus[] = ['open', 'review', 'drawn']
/** Сколько бот ждёт текст после нажатия кнопки — дольше это уже обычный разговор с Tai. */
const AWAITING_TTL_MS = 60 * 60_000
const ARCHIVE_AFTER_MS = 60 * 86_400_000

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
type Pairs = Map<string, string>

/** Управляющий игрой — один человек, а не любой владелец. */
export async function isManager(db: Database, profileId: string | null | undefined): Promise<boolean> {
  if (!profileId) return false
  const rows = await db.select().from(santaManagers).where(eq(santaManagers.profileId, profileId)).limit(1)
  return rows.length > 0
}

export async function activeGame(db: Database): Promise<SantaGame | null> {
  const [row] = await db.select().from(santaGames).where(inArray(santaGames.status, ACTIVE)).limit(1)
  return row ?? null
}

export async function gameById(db: Database, id: string): Promise<SantaGame | null> {
  const [row] = await db.select().from(santaGames).where(eq(santaGames.id, id)).limit(1)
  return row ?? null
}

/** null — игра уже идёт (уникальный индекс). */
export async function createGame(db: Database, v: { organizerTgId: string; minPrice: number; drawAt: Date }): Promise<SantaGame | null> {
  const [row] = await db.insert(santaGames).values(v).onConflictDoNothing().returning()
  return row ?? null
}

export async function deleteGame(db: Database, id: string): Promise<void> {
  await db.delete(santaGames).where(eq(santaGames.id, id))
}

export async function markReviewSent(db: Database, id: string): Promise<void> {
  await db.update(santaGames).set({ reviewSentAt: new Date() }).where(eq(santaGames.id, id))
}

export async function archiveOld(db: Database): Promise<void> {
  await db.update(santaGames).set({ status: 'done' }).where(and(eq(santaGames.status, 'drawn'), lt(santaGames.drawnAt, new Date(Date.now() - ARCHIVE_AFTER_MS))))
}

export async function players(db: Database, gameId: string): Promise<SantaParticipant[]> {
  return db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in'))).orderBy(asc(santaParticipants.createdAt))
}

export async function participantByTg(db: Database, gameId: string, tgId: string): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.tgId, tgId))).limit(1)
  return row ?? null
}

export async function participantById(db: Database, id: string): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(eq(santaParticipants.id, id)).limit(1)
  return row ?? null
}

export async function santaOf(db: Database, p: SantaParticipant): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, p.gameId), eq(santaParticipants.recipientId, p.id))).limit(1)
  return row ?? null
}

export type JoinResult = { kind: 'joined'; participant: SantaParticipant } | { kind: 'already'; participant: SantaParticipant } | { kind: 'closed' } | { kind: 'other_account' }

/** Записать человека. Игра блокируется на чтение: закрытие записи не разминётся с нажатием. */
export async function join(db: Database, gameId: string, v: { tgId: string; profileId: string | null; name: string }): Promise<JoinResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('share')
    if (game?.status !== 'open') return { kind: 'closed' }
    const [mine] = await tx.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.tgId, v.tgId))).limit(1)
    if (mine?.status === 'in') return { kind: 'already', participant: mine }
    if (v.profileId) {
      const [twin] = await tx.select({ id: santaParticipants.id }).from(santaParticipants)
        .where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.profileId, v.profileId), eq(santaParticipants.status, 'in'))).limit(1)
      if (twin) return { kind: 'other_account' }
    }
    const [row] = await tx.insert(santaParticipants).values({ gameId, ...v }).onConflictDoUpdate({
      target: [santaParticipants.gameId, santaParticipants.tgId],
      set: { status: 'in', name: v.name, profileId: v.profileId },
    }).returning()
    return { kind: 'joined', participant: row! }
  })
}

/** Отказаться можно, пока идёт запись. */
export async function leave(db: Database, gameId: string, v: { tgId: string; profileId: string | null; name: string }): Promise<'left' | 'closed'> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('share')
    if (game?.status !== 'open') return 'closed'
    await tx.insert(santaParticipants).values({ gameId, ...v, status: 'out' }).onConflictDoUpdate({
      target: [santaParticipants.gameId, santaParticipants.tgId],
      set: { status: 'out', awaiting: null },
    })
    return 'left'
  })
}

export async function patchParticipant(db: Database, id: string, patch: Partial<Pick<SantaParticipant, 'dmOpen' | 'deliveredAt' | 'readyAt'>>): Promise<void> {
  await db.update(santaParticipants).set(patch).where(eq(santaParticipants.id, id))
}

export async function setAwaiting(db: Database, id: string, awaiting: SantaAwaiting | null): Promise<void> {
  await db.update(santaParticipants).set({ awaiting, awaitingAt: awaiting ? new Date() : null }).where(eq(santaParticipants.id, id))
}

/** Чего бот сейчас ждёт от участника; просроченное ожидание не считается. */
export function awaitingOf(p: SantaParticipant): SantaAwaiting | null {
  return p.status === 'in' && p.awaiting && p.awaitingAt && Date.now() - p.awaitingAt.getTime() < AWAITING_TTL_MS ? p.awaiting : null
}

// ─── Пары ────────────────────────────────────────────────────────────────────

const playersIn = (tx: Tx, gameId: string) =>
  tx.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in')))

const pairsOf = (list: SantaParticipant[]): Pairs => new Map(list.flatMap((p) => (p.recipientId ? [[p.id, p.recipientId] as const] : [])))

/** Записать новые пары; менявшимся Сантам подопечного предстоит прислать заново. */
async function writePairs(tx: Tx, before: Pairs, after: Pairs): Promise<string[]> {
  const changed = changedSantas(before, after)
  if (!changed.length) return changed
  // Сначала освобождаем: у каждого подопечного может быть только один Санта (уникальный индекс).
  await tx.update(santaParticipants).set({ recipientId: null, deliveredAt: null, readyAt: null, awaiting: null }).where(inArray(santaParticipants.id, changed))
  for (const id of changed) await tx.update(santaParticipants).set({ recipientId: after.get(id)! }).where(eq(santaParticipants.id, id))
  return changed
}

const clearPairs = (tx: Tx, gameId: string) =>
  tx.update(santaParticipants).set({ recipientId: null }).where(eq(santaParticipants.gameId, gameId))

/** Закрыть запись: дальше список проверяет управляющий. */
export async function closeEntry(db: Database, gameId: string, opts: { onlyIfDue: boolean }): Promise<SantaGame | null> {
  const [game] = await db.update(santaGames).set({ status: 'review', reviewSentAt: null })
    .where(and(eq(santaGames.id, gameId), eq(santaGames.status, 'open'), opts.onlyIfDue ? lte(santaGames.drawAt, new Date()) : undefined)).returning()
  return game ?? null
}

export type DrawResult = 'ok' | 'state' | 'few'

/** Жеребьёвка: черновик пар, который видит только управляющий. Повторный вызов перемешивает. */
export async function drawPairs(db: Database, gameId: string): Promise<DrawResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    if (game?.status !== 'review') return 'state'
    const list = await playersIn(tx, gameId)
    if (list.length < MIN_PLAYERS) return 'few'
    await writePairs(tx, pairsOf(list), drawCycle(list.map((p) => p.id)))
    return 'ok'
  })
}

/** Продлить запись: черновик пар больше не нужен. */
export async function reopenEntry(db: Database, gameId: string, drawAt: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx.update(santaGames).set({ status: 'open', drawAt, reviewSentAt: null })
      .where(and(eq(santaGames.id, gameId), eq(santaGames.status, 'review'))).returning({ id: santaGames.id })
    if (rows.length) await clearPairs(tx, gameId)
    return rows.length > 0
  })
}

export async function cancelGame(db: Database, gameId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx.update(santaGames).set({ status: 'cancelled' })
      .where(and(eq(santaGames.id, gameId), inArray(santaGames.status, ACTIVE))).returning({ id: santaGames.id })
    if (rows.length) await clearPairs(tx, gameId)
    return rows.length > 0
  })
}

/** Подтвердить черновик — с этого момента пары уходят участникам. Только один раз. */
export async function approvePairs(db: Database, gameId: string): Promise<DrawResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    if (game?.status !== 'review') return 'state'
    const list = await playersIn(tx, gameId)
    if (list.length < MIN_PLAYERS || pairsOf(list).size !== list.length) return 'few'
    await tx.update(santaGames).set({ status: 'drawn', drawnAt: new Date() }).where(eq(santaGames.id, gameId))
    return 'ok'
  })
}

export type PairsChange = { ok: true; game: SantaGame; changed: SantaParticipant[] } | { ok: false; reason: 'state' | 'few' }

async function changedRows(tx: Tx, ids: string[]): Promise<SantaParticipant[]> {
  return ids.length ? tx.select().from(santaParticipants).where(inArray(santaParticipants.id, ids)) : []
}

/** Управляющий отдал Санте другого подопечного. */
export async function setPair(db: Database, gameId: string, santaId: string, recipientId: string): Promise<PairsChange> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    if (game?.status !== 'review' && game?.status !== 'drawn') return { ok: false, reason: 'state' }
    const before = pairsOf(await playersIn(tx, gameId))
    if (santaId === recipientId || !before.has(santaId) || !before.has(recipientId)) return { ok: false, reason: 'state' }
    const changed = await writePairs(tx, before, reassign(before, santaId, recipientId))
    return { ok: true, game, changed: await changedRows(tx, changed) }
  })
}

/** Управляющий убрал участника; если пары уже составлены, его Санта получает его подопечного. */
export async function removePlayer(db: Database, gameId: string, participantId: string): Promise<PairsChange> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    const list = await playersIn(tx, gameId)
    if (!game || !ACTIVE.includes(game.status) || !list.some((p) => p.id === participantId)) return { ok: false, reason: 'state' }
    const few = list.length <= MIN_PLAYERS
    if (few && game.status === 'drawn') return { ok: false, reason: 'few' }
    const before = pairsOf(list)
    await tx.update(santaParticipants).set({ status: 'out', recipientId: null, awaiting: null }).where(eq(santaParticipants.id, participantId))
    if (few) {
      await clearPairs(tx, gameId)
      return { ok: true, game, changed: [] }
    }
    const changed = await writePairs(tx, before, dropFromPairs(before, participantId))
    return { ok: true, game, changed: await changedRows(tx, changed) }
  })
}

/** Кому ещё не отправили подопечного, хотя личка открыта. */
export async function undelivered(db: Database, gameId: string): Promise<SantaParticipant[]> {
  return db.select().from(santaParticipants).where(and(
    eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in'), eq(santaParticipants.dmOpen, true),
    isNotNull(santaParticipants.recipientId), isNull(santaParticipants.deliveredAt),
  ))
}

/** Строка — эта отправка наша, со свежим подопечным; null — её уже сделал другой. */
export async function claimDelivery(db: Database, id: string): Promise<SantaParticipant | null> {
  const [row] = await db.update(santaParticipants).set({ deliveredAt: new Date() })
    .where(and(eq(santaParticipants.id, id), isNull(santaParticipants.deliveredAt))).returning()
  return row ?? null
}
