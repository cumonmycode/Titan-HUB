-- 109: Тайный Санта работает только в личке с Tai — карточек и напоминаний в чатах нет.
ALTER TABLE secret_santa_games DROP COLUMN IF EXISTS posts;
ALTER TABLE secret_santa_games DROP COLUMN IF EXISTS reminded_at;
