-- 110: Тайный Санта — без пожеланий; пары видит и переставляет только один человек.
--
-- Роли «владелец» мало: владельцев в клубе двое, и второй тоже может играть. Управляющий
-- задаётся здесь, а не в app_settings, чтобы его нельзя было сменить из HUB. Нет строки —
-- игру в этом клубе не запустить.
ALTER TABLE secret_santa_participants DROP COLUMN IF EXISTS wish;
CREATE TABLE IF NOT EXISTS secret_santa_managers (
  profile_id uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE
);
INSERT INTO secret_santa_managers (profile_id)
SELECT id FROM profiles WHERE id = '0f982e8c-c977-4cb9-9d1f-10d7b685881a' AND role = 'owner'
ON CONFLICT DO NOTHING;
