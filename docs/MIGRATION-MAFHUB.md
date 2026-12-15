# Переезд titanpos.ru → mafhub.pro

Решение владельца 2026-12-14: платформа называется **MafHUB**, домен — **mafhub.pro**,
приложение Titan HUB — **MafHUB**, система входа — **HUB ID**. **My Titan** остаётся
названием приложения только клуба TITAN KBR. MafBoard (mafboard.com) и сайт клуба
(titanmafia.ru) не переезжают.

Сервер тот же: **95.170.111.169** (прод, РФ). Старый 144.31.136.58 не используется.

## Что сейчас на titanpos.ru (проверено 2026-12-14)

DNS — Cloudflare (`grace`/`sage.ns.cloudflare.com`), записи без проксирования
(серое облако), кроме `tg`.

| Имя | Куда смотрит | Что это |
|---|---|---|
| `titanpos.ru`, `www` | A 95.170.111.169 | HUB в браузере, `/api`, `/media`, `/apps/*` (APK, установщик Screen), `/wallet`, `/my-titan`, вебхуки |
| `admin` | A 95.170.111.169 | панель суперадмина, свой сертификат |
| `*` (маска) | A 95.170.111.169 | клубы: `kbr` (TITAN KBR), `demo`; здесь же `/menu`, `/screen`, `/residents` |
| `site` | через маску | зеркало сайта клуба (noindex) |
| `mafboard` | через маску | старый адрес сервера MafBoard для старых сборок → mafboard.com |
| `tg` | Cloudflare Worker (172.67.x / 104.21.x) | шлюз Telegram: исходящие запросы ботов и входящие вебхуки |
| TXT | `google-site-verification=…` | Search Console |

Клубы в реестре (`titan_control.clubs.subdomain`): `kbr.titanpos.ru`, `demo.titanpos.ru`.

## DNS для mafhub.pro

Сейчас у mafhub.pro нет NS-записей: домен ещё не делегирован. Добавьте его в **тот же
аккаунт Cloudflare**, что и titanpos.ru, — иначе не получится маршрут Worker для `tg` и
выпуск wildcard-сертификата через API. Все записи ниже — **DNS only (серое облако)**,
кроме `tg`.

| Тип | Имя | Значение | Зачем |
|---|---|---|---|
| A | `mafhub.pro` (@) | `95.170.111.169` | основной адрес MafHUB и API |
| A | `www` | `95.170.111.169` | www → основной |
| A | `admin` | `95.170.111.169` | панель владельца |
| A | `*` | `95.170.111.169` | все клубы (`kbr`, `demo`, новые) и `site` |
| A | `kbr` | `95.170.111.169` | явная запись клуба TITAN KBR (маска покрывает, но так надёжнее) |
| A | `demo` | `95.170.111.169` | демо-клуб |
| — | `tg` | Worker custom domain | **не A-запись**: добавить в Workers → titan-telegram-relay → Custom Domains (или маршрут в `wrangler.toml` и `wrangler deploy`) |
| CAA | `mafhub.pro` | `0 issue "letsencrypt.org"` | по желанию: сертификаты только от Let's Encrypt |
| TXT | `mafhub.pro` | `google-site-verification=…` | по желанию, когда добавите домен в Search Console |

Почты на домене нет — MX не нужен. Если появится, понадобятся MX, SPF, DKIM и DMARC.

## Сертификаты

| Сертификат | Имена | Как выпускать |
|---|---|---|
| `hub` — один на всё | `titanpos.ru`, `*.titanpos.ru`, `mafhub.pro`, `*.mafhub.pro` (www, admin, клубы, site) | DNS-01: certbot-dns-cloudflare с API-токеном Cloudflare. Токен — только на сервере, в репозиторий не коммитить |

Продление — штатный certbot.timer; `scripts/renew-ssl.sh` в репозитории устарел (копирует только titanpos.ru), на сервере работу делает deploy-хук.

## Главное правило переезда

**titanpos.ru не выключать.** В установленных приложениях адрес зашит: MafHUB/Titan HUB
(iOS и Android), My Titan, Titan Home на планшетах, Titan Menu на ТВ-приставке, Titan Screen
на Windows, старые сборки MafBoard и Studio, Telegram-вебхуки. Оба домена работают
параллельно, пока все устройства не обновятся. После этого со старого домена уходят
301-перенаправления **только для страниц людей**. `/api`, `/apps`, `/media`, `/menu`,
`/screen` и вебхуки отвечают на обоих доменах без перенаправления: POST после 301
ломается, а ТВ-приставки не обновляются сами.

## Сделано

- 2026-12-15: mafhub.pro делегирован в Cloudflare (`jen`/`wells`), зона активна; A-записи `@`, `www`, `admin`, `*`, `kbr`, `demo` → 95.170.111.169, CAA `letsencrypt.org`.
- 2026-12-15: сертификат `hub` (ECDSA, DNS-01) на `titanpos.ru`, `*.titanpos.ru`, `mafhub.pro`, `*.mafhub.pro` — `/etc/letsencrypt/live/hub`; токен Cloudflare — `/root/.secrets/cloudflare-mafhub.ini`, ему нужен доступ к ОБЕИМ зонам (старый `cloudflare.ini` — только titanpos.ru, для прежнего `wildcard-titanpos`). Хук `renewal-hooks/deploy/01-copy-certs.sh` копирует его в `nginx/ssl/hub-fullchain.pem` и `hub-privkey.pem`. Сертификат `mafhub.pro` (только новый домен) выпущен раньше и не используется.
- 2026-12-15: nginx и API принимают оба домена (шаг 3). Грабли: путь к сертификату по переменной (`ssl_certificate $var`) уронил TLS на всех доменах — ключ тогда читает рабочий процесс nginx, а ключи доступны только root. Только статические пути.
- 2026-12-15: главная mafhub.pro — описание проекта, заявка «Подключить клуб» (`POST /api/platform/leads` → Telegram владельцу) и вход HUB ID (`nginx/mafhub/index.html`).
- 2026-12-15: переезд (37ec04e3). Адреса по умолчанию в коде, документации и скриптах — mafhub.pro; название в интерфейсе — MafHUB. Без изменений остались только идентификаторы (`ru.titanpos.hub`, `ru.titan.hub`), `mafboard.titanpos.ru` (старые сборки MafBoard) и приём обоих доменов (`ROOT_DOMAINS=mafhub.pro,titanpos.ru`, nginx, проверка адреса клуба в MafBoard).
- 2026-12-15: страницы titanpos.ru и `*.titanpos.ru` — 301 на тот же адрес mafhub.pro (`titanpos.ru/` → `mafhub.pro/pos`, там теперь главная проекта). Без перенаправления на обоих доменах: `/api`, `/apps`, `/media`, `/screen`, `/tv-themes`, `/_next`, `/.well-known`, `/menu` (карты `$hub_keep_path`/`$hub_redirect` в nginx.conf).
- 2026-12-15: сервер. `.env`: API_URL, FRONTEND_URL, MINIO_PUBLIC_URL, WALLET_WEBAPP_URL, WEBAUTHN_* (RP = mafhub.pro, имя MafHUB), VAPID_SUBJECT → mafhub.pro, `ROOT_DOMAINS`; копия — `.env.bak-mafhub-20261215-110113`. `titan_control.clubs.subdomain`: kbr/demo → `*.mafhub.pro` (клуб на titanpos.ru находится по slug). Passkey, созданные на titanpos.ru, на mafhub.pro не работают: вход паролем → добавить ключ заново (и суперадмину на admin.mafhub.pro).
- 2026-12-15: приложения сами переносят сохранённый адрес клуба `*.titanpos.ru` → `*.mafhub.pro` со входом (MafHUB, Titan Home, Titan Menu). Проект iOS после prebuild называется `MafHUB` (идентификатор пакета прежний).
- Ждёт токена Cloudflare с правом Workers (`/root/.secrets/cloudflare-workers.token`): шлюз Telegram на `tg.mafhub.pro` (`infra/telegram-relay/wrangler.toml` уже с этим адресом и ORIGIN_HOST mafhub.pro), затем `TELEGRAM_API_ROOT`/`TELEGRAM_WEBHOOK_HOST` → tg.mafhub.pro и переустановка вебхуков. До того работает tg.titanpos.ru → titanpos.ru/api (не перенаправляется).

## Порядок работ

1. **Домен** — делегировать mafhub.pro в Cloudflare, завести DNS из таблицы выше (владелец).
2. **Сертификаты** — выпустить три пары, дописать `renew-ssl.sh`, проверить продление.
3. **Сервер принимает оба домена** — один PR, после него ничего не меняется для людей:
   - `clubResolver`: вместо одного `ROOT_DOMAIN` — список (`ROOT_DOMAINS=mafhub.pro,titanpos.ru`,
     первый — основной). Клуб находится по первой метке на любом из доменов: `kbr.mafhub.pro`
     и `kbr.titanpos.ru` — одна база;
   - nginx: в `server_name` добавить `mafhub.pro`, `www`, `admin`, `*.mafhub.pro`, `site.mafhub.pro`
     рядом со старыми именами и подключить новые сертификаты;
   - вебхуки Telegram (`lib/tgWebhook.ts`) и Worker (`infra/telegram-relay`: маршрут
     `tg.mafhub.pro`, `ORIGIN_HOST`) — новый домен, старый маршрут оставить;
   - ссылки, которые сервер отдаёт людям (бот, push, письма, `myTitanLinks`, установщики), — на mafhub.pro.
4. **Переключить env на сервере**: `API_URL`, `FRONTEND_URL`, `MINIO_PUBLIC_URL`,
   `WALLET_WEBAPP_URL`, `VAPID_SUBJECT`, `TELEGRAM_WEBHOOK_HOST`, `TELEGRAM_API_ROOT`
   (`tg.mafhub.pro`), `ROOT_DOMAINS`. Перевыставить вебхуки ботов. Бэкап БД перед деплоем.
5. **Passkey** привязаны к домену (`WEBAUTHN_RP_ID=titanpos.ru`): ключи сотрудников и
   **ваш ключ суперадмина** на mafhub.pro не подойдут. Порядок:
   - сначала войти в admin.titanpos.ru;
   - добавить новый ключ уже на admin.mafhub.pro;
   - только потом менять `SUPERADMIN_WEBAUTHN_*`.

   Сотрудники добавляют ключ заново после входа по паролю. У HUB ID ключи сразу на mafhub.pro.
6. **Приложения** — новые сборки с названием MafHUB и адресом по умолчанию `kbr.mafhub.pro`.
   Старый адрес, введённый вручную, по-прежнему принимается. Bundle ID (`ru.titan.hub` и др.)
   не менять: смена — это новое приложение в App Store без обновления у людей.
   Что меняется:
   - `apps/mobile` — `session.ts` (`<slug>.titanpos.ru`), `app-update.ts`, `screens-api.ts`,
     `site-api.ts`, экран входа;
   - `apps/client` — `app.json` `apiUrl`, `app-update.ts`;
   - `apps/home` — `session.ts`, `setup.tsx`;
   - `apps/tv-menu` — `SetupActivity.DEFAULT_ADDRESS`, подсказки в `strings.xml`;
   - `apps/screen-pc` — `hub.js`, `main.js`, `ui/index.html`;
   - `apps/site` — `SITE_CLUB_HOST`, `MY_TITAN_APK_BASE`;
   - `apps/wallet`, `apps/web` — комментарии и ссылки.

   Публикация: `scripts/publish-*.sh`, `/apps/*/latest.json` — на обоих доменах.
7. **Реестр клубов** — `clubs.subdomain` `kbr.titanpos.ru` → `kbr.mafhub.pro` (и `demo`) после
   шага 3, когда поиск по первой метке уже работает на обоих доменах.
8. **MafBoard и Studio** (репозиторий MafBoardStudio) — старые ссылки `mafboard.titanpos.ru`
   (`AppModel.swift`, `project.yml`, тесты, документация) заменить на `api.mafboard.com`.
   На mafhub.pro поддомен `mafboard` не заводим.
9. **Через 2–3 месяца**, когда в журнале nginx на titanpos.ru останутся только старые ТВ и
   вебхуки, — 301 для страниц людей. Домен titanpos.ru продлевать, пока на нём есть хоть одно
   устройство.

## Риски

- Wildcard-сертификат без API-токена Cloudflare не выпустить — без него клубы на
  `*.mafhub.pro` не откроются по HTTPS.
- Telegram шлёт вебхуки на один адрес. Перевыставлять, когда Worker на `tg.mafhub.pro`
  уже отвечает, иначе сообщения ботам потеряются.
- `Strict-Transport-Security … includeSubDomains` на новом домене включать только после того,
  как все поддомены получили сертификат.
- Пользовательские ссылки, уже разосланные людям (приглашения, QR на столах, наклейки
  ТВ-приставок), ведут на titanpos.ru — ещё одна причина не выключать старый домен.
