-- Люди на фото архива — это клиенты клуба: папку человека владелец привязывает к карточке
-- клиента, имя берётся оттуда. Клиента удалили — папка остаётся с последним именем.
ALTER TABLE smm_people ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS smm_people_profile_idx ON smm_people (profile_id) WHERE profile_id IS NOT NULL;
