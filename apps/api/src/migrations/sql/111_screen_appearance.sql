-- 111: светлый и тёмный вид экрана меню, смена по расписанию и праздники сами.
--
-- appearance — 'dark' | 'light' | 'auto' (по расписанию: светлый с light_from до
-- dark_from по времени клуба, остальное время — тёмный). holiday_auto — в дни
-- праздника экран сам показывает его тему, потом возвращается к выбранной.
-- Тем стало 57 (каталог в apps/api/src/modules/screens/themes), их проверяет API,
-- поэтому ограничения на theme в БД нет. Аддитивно и идемпотентно, на всех БД клубов.

ALTER TABLE screens ADD COLUMN IF NOT EXISTS appearance text NOT NULL DEFAULT 'dark';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS light_from text NOT NULL DEFAULT '10:00';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS dark_from text NOT NULL DEFAULT '18:00';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS holiday_auto boolean NOT NULL DEFAULT false;

ALTER TABLE screens DROP CONSTRAINT IF EXISTS screens_appearance_check;
ALTER TABLE screens ADD CONSTRAINT screens_appearance_check CHECK (appearance IN ('dark', 'light', 'auto'));
