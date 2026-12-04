import { pgTable, uuid, text, boolean, timestamp, integer, jsonb } from 'drizzle-orm/pg-core'
import { profiles } from './profiles.js'

export type SantaGameStatus = 'open' | 'review' | 'drawn' | 'done' | 'cancelled'
export type SantaAwaiting = 'wish' | 'ask' | 'santa'
export interface SantaPost {
  chatId: string
  messageId: number
  threadId: number | null
}

// Тайный Санта (миграция 108). Кто кому дарит, не показываем никому, кроме самого Санты:
// имена таблиц с «secret» закрыты для вопросов к базе (modules/ai/sql.ts).
export const santaGames = pgTable('secret_santa_games', {
  id: uuid('id').primaryKey().defaultRandom(),
  status: text('status').$type<SantaGameStatus>().notNull().default('open'),
  organizerTgId: text('organizer_tg_id').notNull(),
  minPrice: integer('min_price').notNull(),
  drawAt: timestamp('draw_at', { withTimezone: true }).notNull(),
  posts: jsonb('posts').$type<SantaPost[]>().notNull().default([]),
  remindedAt: timestamp('reminded_at', { withTimezone: true }),
  reviewSentAt: timestamp('review_sent_at', { withTimezone: true }),
  drawnAt: timestamp('drawn_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const santaParticipants = pgTable('secret_santa_participants', {
  id: uuid('id').primaryKey().defaultRandom(),
  gameId: uuid('game_id').notNull().references(() => santaGames.id, { onDelete: 'cascade' }),
  tgId: text('tg_id').notNull(),
  profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  status: text('status').$type<'in' | 'out'>().notNull().default('in'),
  wish: text('wish'),
  // Бот уже смог написать человеку в личку.
  dmOpen: boolean('dm_open').notNull().default(false),
  awaiting: text('awaiting').$type<SantaAwaiting>(),
  awaitingAt: timestamp('awaiting_at', { withTimezone: true }),
  recipientId: uuid('recipient_id'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type SantaGame = typeof santaGames.$inferSelect
export type SantaParticipant = typeof santaParticipants.$inferSelect
