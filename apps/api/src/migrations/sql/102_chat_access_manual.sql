-- 102: доступ к Telegram-чатам клуба — решение владельца, а не автоматика.
--
-- profiles.chat_access_manual: true — в чаты клуба человек проходит только туда, куда его
-- отметили вручную (окно «Доступ к чатам» при заведении клиента или его карточка), правило
-- «по виду игры» на него не действует. У всех новых профилей — true; у существующих — false
-- (доступ по правилам сохраняется, пока владелец не тронет чаты в карточке клиента).
-- tai_contacts.phone: номер, которым человек поделился с Tai кнопкой Telegram —
-- без него Tai не выдаёт ссылки в чаты и не передаёт просьбу администратору.
-- Идемпотентно, на всех БД клубов.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS chat_access_manual boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ALTER COLUMN chat_access_manual SET DEFAULT true;
ALTER TABLE tai_contacts ADD COLUMN IF NOT EXISTS phone text;
