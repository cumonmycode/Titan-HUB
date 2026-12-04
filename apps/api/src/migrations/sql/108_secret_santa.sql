-- 108: Тайный Санта в Telegram (modules/tg/santa). Аддитивно, идемпотентно, на всех БД.
--
-- Имена таблиц содержат «secret» намеренно: text-to-SQL Tai (modules/ai/sql.ts)
-- отклоняет такие запросы, поэтому кто кому дарит не узнать даже владельцу.
--
-- secret_santa_games.status: open — идёт запись; review — запись закрыта, список у
-- организатора на подтверждении; drawn — пары разосланы; done / cancelled — конец.
-- posts — карточки в чатах: [{chatId, messageId, threadId}].
CREATE TABLE IF NOT EXISTS secret_santa_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'open',
  organizer_tg_id text NOT NULL,
  min_price integer NOT NULL,
  draw_at timestamptz NOT NULL,
  posts jsonb NOT NULL DEFAULT '[]'::jsonb,
  reminded_at timestamptz,
  review_sent_at timestamptz,
  drawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Одновременно идёт только одна игра клуба.
CREATE UNIQUE INDEX IF NOT EXISTS secret_santa_games_active_uq
  ON secret_santa_games ((true)) WHERE status IN ('open', 'review', 'drawn');

-- awaiting — чего бот ждёт следующим сообщением в личке: wish | ask | santa.
CREATE TABLE IF NOT EXISTS secret_santa_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES secret_santa_games(id) ON DELETE CASCADE,
  tg_id text NOT NULL,
  profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'in',
  wish text,
  dm_open boolean NOT NULL DEFAULT false,
  awaiting text,
  awaiting_at timestamptz,
  recipient_id uuid REFERENCES secret_santa_participants(id),
  delivered_at timestamptz,
  ready_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, tg_id)
);
-- У каждого подопечного ровно один Санта.
CREATE UNIQUE INDEX IF NOT EXISTS secret_santa_participants_recipient_uq
  ON secret_santa_participants (game_id, recipient_id) WHERE recipient_id IS NOT NULL;
