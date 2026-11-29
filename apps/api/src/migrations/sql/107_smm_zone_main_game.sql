-- Главный игровой зал клуба: игры в мафию по умолчанию рисуются здесь (у Titan — большая
-- кабинка, тёмная, свет только над круглым столом). Одна зона на клуб.
ALTER TABLE smm_zones ADD COLUMN IF NOT EXISTS main_game boolean NOT NULL DEFAULT false;
