-- Старые залы в архиве и люди на фото.
--
-- smm_library.old_venue — фото снято в старом зале (красном или фиолетовом), которого
--   больше нет: сцены там Tai не рисует, людей с такого фото брать можно.
-- smm_library.venue_checked — Tai уже посмотрел, где снято фото.
--
-- smm_people — люди с фото архива: папка на человека. Имя пишет владелец; пока имени
--   нет — папка «Без имени». consent — человек согласен, чтобы по его фото генерировали
--   картинки с ним (без отметки его фото в генерацию не идут).
-- smm_people_photos — на каких фото архива человек есть (face — рамка лица в долях
--   кадра {x,y,w,h}, чтобы показать обложку папки крупно).
ALTER TABLE smm_library ADD COLUMN IF NOT EXISTS old_venue boolean NOT NULL DEFAULT false;
ALTER TABLE smm_library ADD COLUMN IF NOT EXISTS venue_checked boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS smm_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  consent boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  cover_drive_id text,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS smm_people_photos (
  person_id uuid NOT NULL REFERENCES smm_people(id) ON DELETE CASCADE,
  drive_id text NOT NULL,
  face jsonb,
  PRIMARY KEY (person_id, drive_id)
);
CREATE INDEX IF NOT EXISTS smm_people_photos_drive_idx ON smm_people_photos (drive_id);
