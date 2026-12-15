import type { Contour } from './catalog.js'

// ─────────────────────────────────────────────────────────────────────────────
// Страница HUB ID в браузере (доски WebModal, Buttons, Telegram, Passkey — «Неоновый шёлк»):
// вход (номер и пароль, Passkey, Telegram), регистрация с подтверждением в боте, сброс
// пароля и маленький профиль с ключами. Одна на оба контура: mafhub.pro (/api/hub-id, /id,
// окно id.mafhub.pro) и mafboard.com. Всё в одном файле, без сборки и внешних запросов,
// только к /api/hub-id. Пользовательский текст попадает на страницу только через textContent.
//
// Один Passkey на оба домена (RP ID mafhub.pro). Браузер, который не умеет связанные домены
// (WebAuthn Related Origins), на mafboard.com открывает окно id.mafhub.pro?return=…: ключ
// срабатывает там, а сессия возвращается в открывшую страницу через postMessage — только
// на адреса из RETURN_ORIGINS.
// ─────────────────────────────────────────────────────────────────────────────

interface Brand {
  product: string
  title: string
  subtitle: string
  app: string
  domain: string
}

const BRANDS: Record<Contour, Brand> = {
  mafhub: {
    product: 'MafHUB',
    title: 'HUB ID',
    subtitle: 'Один HUB ID для MafHUB, My HUB и MafBoard',
    app: 'web',
    domain: 'mafhub.pro',
  },
  mafboard: {
    product: 'MafBoard',
    title: 'MafBoard',
    subtitle: 'Один HUB ID для MafHUB, My HUB и MafBoard',
    app: 'mafboard_web',
    domain: 'mafboard.com',
  },
}

/** Куда окно id.mafhub.pro может вернуть сессию (точные адреса). */
const RETURN_ORIGINS = ['https://mafboard.com', 'https://www.mafboard.com', 'https://mafhub.pro', 'https://www.mafhub.pro']
/** Окно входа по ключу для браузеров без связанных доменов. */
const PASSKEY_WINDOW = 'https://id.mafhub.pro/'

/** Шёлковые волны фона: три ленты, медленно плывут (без отскока, 18–26 с). */
const SILK = `<svg class="silk" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#0C0616"/><stop offset=".38" stop-color="#2B1260"/><stop offset=".55" stop-color="#7645F3"/><stop offset=".68" stop-color="#22104A"/><stop offset="1" stop-color="#0A0512"/></linearGradient>
    <linearGradient id="g2" x1="0" x2="1"><stop offset="0" stop-color="#0B0512"/><stop offset=".3" stop-color="#3A0F45"/><stop offset=".5" stop-color="#C026D3"/><stop offset=".62" stop-color="#3B0D4A"/><stop offset="1" stop-color="#090410"/></linearGradient>
    <linearGradient id="edge" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#E9D5FF" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <g class="w w1"><path d="M-200 520 C 200 380, 520 640, 900 520 S 1500 380, 1700 470 L 1700 900 L -200 900 Z" fill="url(#g1)"/><path d="M-200 520 C 200 380, 520 640, 900 520 S 1500 380, 1700 470" stroke="url(#edge)" stroke-width="2" fill="none"/></g>
  <g class="w w2"><path d="M-200 640 C 260 560, 620 760, 1000 660 S 1560 560, 1700 640 L 1700 900 L -200 900 Z" fill="url(#g2)" opacity=".9"/><path d="M-200 640 C 260 560, 620 760, 1000 660 S 1560 560, 1700 640" stroke="url(#edge)" stroke-width="1.5" fill="none"/></g>
  <g class="w w3"><path d="M-200 790 C 300 720, 700 880, 1100 800 S 1600 740, 1700 790 L 1700 900 L -200 900 Z" fill="#0A0512" opacity=".95"/></g>
</svg>`

const ICON = {
  phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B9B2C9" stroke-width="2"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/></svg>',
  lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B9B2C9" stroke-width="2"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
  user: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B9B2C9" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  face: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#DDD6EA" stroke-width="2" stroke-linecap="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9v4h-1M9.5 15.5c1.4 1.2 3.6 1.2 5 0"/></svg>',
  faceInk: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1B0B33" stroke-width="2" stroke-linecap="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9v4h-1M9.5 15.5c1.4 1.2 3.6 1.2 5 0"/></svg>',
  tg: '<svg width="17" height="17" viewBox="0 0 24 24" fill="#7DD3FC"><path d="M21.5 3.6 2.9 10.8c-1.3.5-1.2 1.3-.2 1.6l4.8 1.5 1.8 5.6c.2.7.4.9.9.9.4 0 .6-.2.9-.4l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.9-1.7z"/></svg>',
  tgWhite: '<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M21.5 3.6 2.9 10.8c-1.3.5-1.2 1.3-.2 1.6l4.8 1.5 1.8 5.6c.2.7.4.9.9.9.4 0 .6-.2.9-.4l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.9-1.7z"/></svg>',
}

const MARK = `<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(-24 24 24)" fill="none" stroke="#E879F9" stroke-width="3"/><circle cx="24" cy="24" r="9" fill="none" stroke="#fff" stroke-width="3"/></svg>`

export function renderLoginPage(contour: Contour): string {
  const brand = BRANDS[contour]
  const boot = JSON.stringify({ contour, app: brand.app, title: brand.title, returnOrigins: RETURN_ORIGINS, passkeyWindow: PASSKEY_WINDOW })
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex">
<title>${brand.title} — вход</title>
<style>
  :root { --bg: #07050C; --text: #F5F3FF; --label: #DDD6EA; --muted: #B9B2C9; --faint: #8A8499; --lilac: #C4B5FD;
    --pink: #E879F9; --violet: #7645F3; --ink: #1B0B33; --tg: #7DD3FC; --danger: #FCA5A5; --ok: #86EFAC;
    --ease: cubic-bezier(.16,1,.3,1); }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; background: var(--bg); color: var(--text);
    font: 15px/1.45 Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
  body { display: grid; place-items: center; padding: max(28px, env(safe-area-inset-top)) 16px 36px; min-height: 100dvh; overflow-x: hidden; }
  .silk { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; }
  .silk .w { animation: float 22s ease-in-out infinite alternate; transform-origin: center; }
  .silk .w2 { animation-duration: 26s; animation-delay: -6s; }
  .silk .w3 { animation-duration: 18s; animation-delay: -3s; }
  @keyframes float { to { transform: translate3d(-60px, -18px, 0) scaleY(1.04); } }
  .glow { position: fixed; inset: 0; pointer-events: none; z-index: 0;
    background: radial-gradient(60vmax 50vmax at 30% 15%, rgba(118,69,243,.38), transparent 60%); }
  @media (prefers-reduced-motion: reduce) { .silk .w, .view, .pulse span, .sheen, .ring path { animation: none !important; } }
  main { position: relative; z-index: 1; width: 100%; max-width: 420px; }
  .card { position: relative; padding: 30px 28px 18px;
    background: linear-gradient(170deg, rgba(60,38,110,.62) 0%, rgba(16,10,30,.9) 62%, rgba(12,8,22,.94) 100%);
    backdrop-filter: blur(20px) saturate(140%); -webkit-backdrop-filter: blur(20px) saturate(140%);
    clip-path: polygon(30px 0, 100% 0, 100% calc(100% - 30px), calc(100% - 30px) 100%, 0 100%, 0 30px);
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); animation: rise .4s var(--ease) both; }
  .shard { position: absolute; z-index: 2; width: 30px; height: 30px; background: linear-gradient(135deg, rgba(233,213,255,.55), rgba(118,69,243,.15)); pointer-events: none; }
  .shard.tl { left: -12px; top: -12px; clip-path: polygon(0 0, 100% 0, 0 100%); }
  .shard.br { right: -12px; bottom: -12px; clip-path: polygon(100% 0, 100% 100%, 0 100%); }
  @keyframes rise { from { opacity: 0; transform: translateY(14px) scale(.98); } }
  h1 { margin: 0; font: 800 27px/1.15 Montserrat, Inter, sans-serif; letter-spacing: -.02em; }
  h1 em, .accent { font-style: normal; background: linear-gradient(90deg, #C4B5FD, #E879F9 55%, #F0ABFC); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .sub { margin: 6px 0 18px; color: var(--muted); font-size: 14px; }
  .hint { margin: 12px 0 0; font-size: 12.5px; text-align: center; color: var(--faint); }
  label { display: block; font-size: 12.5px; font-weight: 600; color: var(--label); margin: 12px 0 7px; }
  .field { display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 14px; background: rgba(255,255,255,.06);
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); transition: box-shadow .18s; }
  .field:focus-within { box-shadow: inset 0 0 0 1px #E879F9, 0 0 0 4px rgba(217,70,239,.14); }
  .field svg { flex: none; opacity: .7; }
  .field b { font-weight: 600; }
  .field input { flex: 1; min-width: 0; padding: 14px 0; border: 0; background: none; color: var(--text); font: inherit; font-size: 16px; outline: none; }
  .field input::placeholder { color: rgba(245,243,255,.35); }
  .shake { animation: shake .42s linear; }
  @keyframes shake { 17% { transform: translateX(-9px) } 33% { transform: translateX(9px) } 50% { transform: translateX(-7px) } 67% { transform: translateX(7px) } 83% { transform: translateX(-3px) } }
  .check { display: flex; gap: 10px; align-items: flex-start; margin: 14px 0 4px; font-size: 12.5px; color: var(--muted); }
  .check input { margin-top: 3px; accent-color: var(--violet); }
  .btn { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; margin-top: 16px;
    height: 50px; border-radius: 14px; border: 0; font: 700 15px Inter, sans-serif; cursor: pointer; text-decoration: none;
    background: linear-gradient(180deg, #F5EBFF 0%, #D8B4FE 48%, #B57BFF 100%); color: var(--ink);
    box-shadow: 0 10px 30px -10px rgba(181,123,255,.8); transition: transform .12s var(--ease), opacity .18s; }
  .btn:active { transform: scale(.97); }
  .btn[disabled] { opacity: .5; cursor: default; }
  .sheen { position: absolute; top: 0; bottom: 0; width: 36%; left: -40%; transform: skewX(-20deg);
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.65), transparent); animation: sheen 4s ease-in-out infinite; }
  @keyframes sheen { 0%, 55% { left: -40%; } 100% { left: 120%; } }
  .btn.ghost { background: rgba(255,255,255,.06); color: var(--text); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); font-weight: 650; height: 46px; margin-top: 0; }
  .btn.ghost:hover { background: rgba(255,255,255,.09); }
  .btn.ghost:active { box-shadow: inset 0 0 0 1px #C4B5FD, 0 0 22px rgba(196,181,253,.35); }
  .btn.ghost.tg:active { box-shadow: inset 0 0 0 1px #7DD3FC, 0 0 22px rgba(56,189,248,.35); }
  .btn.ghost.wait { color: var(--lilac); }
  .btn.ghost.bad { box-shadow: inset 0 0 0 1px rgba(248,113,113,.6); background: rgba(127,29,29,.25); color: var(--danger); }
  .btn.tgfill { background: linear-gradient(180deg, #5CC8F5, #1E96C8); color: #fff; box-shadow: 0 10px 30px -12px rgba(56,189,248,.9); }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .or { display: flex; align-items: center; gap: 12px; color: var(--faint); font-size: 10.5px; font-weight: 600; letter-spacing: .14em; margin: 18px 0 12px; }
  .or::before, .or::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.16)); }
  .or::after { transform: scaleX(-1); }
  .link { background: none; border: 0; color: var(--muted); font: inherit; font-size: 14px; cursor: pointer; padding: 12px 0 0; display: block; margin: 0 auto; }
  .link b { color: var(--lilac); }
  .link:hover { color: var(--text); }
  .msg { min-height: 20px; margin-top: 12px; font-size: 13.5px; text-align: center; color: var(--danger); }
  .msg.ok { color: var(--ok); }
  .foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 14px; padding-top: 12px;
    border-top: 1px solid rgba(255,255,255,.08); font-size: 12px; color: var(--faint); }
  .foot span { display: inline-flex; align-items: center; gap: 6px; }
  .foot a { color: var(--faint); text-decoration: none; }
  .wait { text-align: center; padding: 6px 0; }
  .wait strong { display: block; font: 800 20px Montserrat, Inter, sans-serif; margin-top: 6px; }
  .wait p { color: var(--muted); margin: 8px 0 0; font-size: 13.5px; }
  .pulse { position: relative; width: 120px; height: 120px; margin: 0 auto; display: grid; place-items: center; }
  .pulse span { position: absolute; inset: 15px; border-radius: 50%; border: 2px solid #38BDF8; opacity: 0; animation: ping 2.4s var(--ease) infinite; }
  .pulse span:nth-child(2) { animation-delay: .8s; } .pulse span:nth-child(3) { animation-delay: 1.6s; }
  @keyframes ping { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }
  .pulse i { width: 62px; height: 62px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(180deg, #5CC8F5, #1E96C8); box-shadow: 0 0 30px rgba(56,189,248,.6); }
  .bar { height: 4px; border-radius: 2px; background: rgba(255,255,255,.1); margin-top: 16px; overflow: hidden; }
  .bar div { height: 100%; width: 100%; transform-origin: left; background: linear-gradient(90deg, #7DD3FC, #38BDF8); transition: transform 1s linear; }
  .avatar { position: relative; width: 92px; height: 92px; margin: 2px auto 12px; border-radius: 50%; padding: 3px; background: linear-gradient(135deg, #A78BFA, #F0ABFC); box-shadow: 0 0 36px rgba(217,70,239,.4); }
  .avatar span { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; background: #1A1230; font: 800 34px Montserrat, Inter, sans-serif; }
  .ring { position: absolute; right: -4px; bottom: 2px; width: 30px; height: 30px; border-radius: 50%; background: #F5F3FF; display: grid; place-items: center; }
  .ring path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: draw .42s .26s var(--ease) forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  .profile { text-align: center; }
  .profile .name { font: 800 22px Montserrat, Inter, sans-serif; }
  .profile .meta { color: var(--muted); font-size: 14px; margin-top: 2px; }
  .pill { display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 999px; background: rgba(255,255,255,.06); font-size: 12px; margin: 10px 3px 0; color: var(--muted); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
  .pill.on { background: rgba(118,69,243,.22); color: var(--text); box-shadow: inset 0 0 0 1px rgba(196,181,253,.4); }
  .list { margin-top: 16px; text-align: left; }
  .list div { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 14px; margin-top: 8px; border-radius: 14px; background: rgba(255,255,255,.05); font-size: 13.5px; }
  .list small { display: block; color: var(--faint); font-size: 11.5px; }
  .list small.old { color: var(--danger); }
  .list button { background: none; border: 0; color: var(--danger); font: inherit; font-size: 12.5px; cursor: pointer; }
  .offer { margin-top: 16px; padding: 18px; border-radius: 18px; background: rgba(118,69,243,.14); box-shadow: inset 0 0 0 1px rgba(196,181,253,.3); }
  .offer strong { display: block; font: 800 18px Montserrat, Inter, sans-serif; }
  .offer p { margin: 6px 0 0; color: var(--muted); font-size: 13px; }
  [hidden] { display: none !important; }
  .view { animation: in .22s var(--ease); }
  @keyframes in { from { opacity: 0; transform: translateY(8px); } }
  @media (max-width: 420px) { .card { padding: 26px 20px 16px; } h1 { font-size: 24px; } }
</style>
</head>
<body>
${SILK}
<div class="glow" aria-hidden="true"></div>
<main>
  <section class="card">
    <div id="v-auth" class="view">
      <h1 id="h-auth">Вход в <em>${brand.product}</em></h1>
      <p class="sub">${brand.subtitle}</p>
      <div role="tablist" hidden>
        <button role="tab" id="t-login" aria-selected="true">Вход</button>
        <button role="tab" id="t-register" aria-selected="false">Регистрация</button>
      </div>

      <form id="f-login" autocomplete="on">
        <label for="l-phone">Номер телефона</label>
        <div class="field">${ICON.phone}<b>+7</b><input id="l-phone" type="tel" inputmode="tel" autocomplete="username webauthn" placeholder="999 000-00-00" required></div>
        <label for="l-pass">Пароль HUB ID</label>
        <div class="field">${ICON.lock}<input id="l-pass" type="password" autocomplete="current-password" required></div>
        <button class="btn" type="submit"><span class="sheen"></span>Продолжить →</button>
        <div class="or">ИЛИ ВОЙТИ ЧЕРЕЗ</div>
        <div class="row">
          <button class="btn ghost" type="button" id="b-passkey">${ICON.face}<span>Passkey</span></button>
          <button class="btn ghost tg" type="button" id="b-telegram">${ICON.tg}<span>Telegram</span></button>
        </div>
        <button class="link" type="button" id="b-create">Нет HUB ID? <b>Создать</b></button>
        <button class="link" type="button" id="b-forgot">Забыли пароль?</button>
      </form>

      <form id="f-register" hidden autocomplete="on">
        <label for="r-name">Как вас зовут</label>
        <div class="field">${ICON.user}<input id="r-name" type="text" autocomplete="name" required maxlength="80"></div>
        <label for="r-phone">Номер телефона</label>
        <div class="field">${ICON.phone}<b>+7</b><input id="r-phone" type="tel" inputmode="tel" autocomplete="username" placeholder="999 000-00-00" required></div>
        <label for="r-pass">Пароль</label>
        <div class="field">${ICON.lock}<input id="r-pass" type="password" autocomplete="new-password" minlength="8" required></div>
        <label class="check"><input id="r-consent" type="checkbox" required>
          <span>Согласен на обработку персональных данных — номера телефона и имени — для входа в приложения MafHUB и MafBoard</span></label>
        <button class="btn" type="submit"><span class="sheen"></span>Создать HUB ID</button>
        <p class="hint">Номер подтвердите в Telegram-боте — без SMS и почты</p>
        <button class="link" type="button" id="b-haveid">Уже есть HUB ID? <b>Войти</b></button>
      </form>
    </div>

    <div id="v-forgot" class="view" hidden>
      <h1>Сброс <em>пароля</em></h1>
      <p class="sub">Подтвердим в Telegram, привязанном к HUB ID</p>
      <form id="f-forgot">
        <label for="f-phone">Номер, к которому привязан HUB ID</label>
        <div class="field">${ICON.phone}<b>+7</b><input id="f-phone" type="tel" inputmode="tel" autocomplete="username" required></div>
        <button class="btn tgfill" type="submit">${ICON.tg}Продолжить в Telegram</button>
        <p class="hint">Нет доступа к тому Telegram — напишите владельцу клуба</p>
      </form>
      <button class="link" type="button" data-back>Назад</button>
    </div>

    <div id="v-wait" class="view wait" hidden>
      <div class="pulse" aria-hidden="true"><span></span><span></span><span></span><i>${ICON.tgWhite}</i></div>
      <strong id="w-title">Подтвердите в Telegram</strong>
      <p id="w-text">Откройте бота и нажмите «Поделиться номером»</p>
      <div class="bar" aria-hidden="true"><div id="w-bar"></div></div>
      <a class="btn tgfill" id="w-open" target="_blank" rel="noopener">${ICON.tg}Открыть бота</a>
      <button class="link" type="button" data-back>Отмена</button>
    </div>

    <div id="v-newpass" class="view" hidden>
      <h1>Новый <em>пароль</em></h1>
      <p class="sub">Один для MafHUB, My HUB и MafBoard</p>
      <form id="f-newpass">
        <label for="n-pass">Новый пароль</label>
        <div class="field">${ICON.lock}<input id="n-pass" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn" type="submit"><span class="sheen"></span>Сохранить и войти</button>
      </form>
    </div>

    <div id="v-profile" class="view profile" hidden>
      <div class="avatar" aria-hidden="true"><span id="p-letter">H</span><div class="ring"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#6D28D9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>
      <div class="name" id="p-name"></div>
      <div class="meta" id="p-phone"></div>
      <div id="p-pills"></div>
      <div class="offer" id="p-offer" hidden>
        <strong>Входите <span class="accent">по лицу</span></strong>
        <p id="p-offer-text">Без пароля и кодов. Один ключ для mafhub.pro и mafboard.com — сохранится в «Паролях» на всех ваших устройствах.</p>
        <button class="btn" type="button" id="b-addkey"><span class="sheen"></span>${ICON.faceInk}Создать Passkey</button>
        <button class="btn ghost" type="button" id="b-later" style="margin-top:10px">Не сейчас</button>
      </div>
      <form id="f-complete" hidden style="text-align:left">
        <p class="hint" style="text-align:left;margin-top:16px">Дозаполните профиль, чтобы входить и по паролю</p>
        <label for="c-name">Имя</label>
        <div class="field">${ICON.user}<input id="c-name" type="text" autocomplete="name" maxlength="80"></div>
        <label for="c-pass">Пароль</label>
        <div class="field">${ICON.lock}<input id="c-pass" type="password" autocomplete="new-password" minlength="8"></div>
        <button class="btn" type="submit"><span class="sheen"></span>Сохранить</button>
      </form>
      <div class="list" id="p-keys"></div>
      <button class="link" type="button" id="b-logout">Выйти</button>
    </div>

    <div class="msg" id="msg" role="status" aria-live="polite"></div>
    <div class="foot"><span>${MARK}HUB ID · ${brand.domain}</span><span><a href="https://mafhub.pro/privacy" target="_blank" rel="noopener">Политика</a> · <a href="https://t.me/tigran_ai_bot" target="_blank" rel="noopener">Помощь</a></span></div>
  </section>
  <i class="shard tl" aria-hidden="true"></i><i class="shard br" aria-hidden="true"></i>
</main>
<script>
(() => {
  const BOOT = ${boot};
  const PRODUCT = ${JSON.stringify(brand.product)};
  const RETURN_TO = (() => { const r = new URLSearchParams(location.search).get('return'); return r && BOOT.returnOrigins.includes(r) && window.opener ? r : null; })();
  // Страница живёт и на /api/hub-id, и на /id, и в корне id.mafhub.pro — ручки всегда здесь.
  const API = '/api/hub-id/v1';
  const STORE = 'hub-id:' + BOOT.contour;
  const $ = (id) => document.getElementById(id);
  const views = ['v-auth', 'v-forgot', 'v-wait', 'v-newpass', 'v-profile'];
  let pollTimer = null;
  let pending = null;

  const device = () => {
    const ua = navigator.userAgent;
    const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'устройство';
    return 'Браузер · ' + os;
  };
  const say = (text, ok) => { const m = $('msg'); m.textContent = text || ''; m.className = 'msg' + (ok ? ' ok' : ''); };
  const show = (id) => { views.forEach((v) => { $(v).hidden = v !== id; }); say(''); };
  const save = (s) => localStorage.setItem(STORE, JSON.stringify({ access: s.accessToken, refresh: s.refreshToken }));
  const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { return null; } };
  const stopPoll = () => { if (pollTimer) clearTimeout(pollTimer); pollTimer = null; };

  async function call(path, body, token, method) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const res = await fetch(API + path, { method: method || (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || 'Не получилось. Попробуйте ещё раз'); e.code = data.error; e.status = res.status; throw e; }
    return data;
  }

  async function authed(path, body, method) {
    const s = load();
    if (!s) { const e = new Error('Войдите снова'); e.status = 401; throw e; }
    try { return await call(path, body, s.access, method); }
    catch (e) {
      if (e.status !== 401) throw e;
      const next = await call('/refresh', { refreshToken: s.refresh });
      save(next);
      return call(path, body, next.accessToken, method);
    }
  }

  const base = () => ({ contour: BOOT.contour, app: BOOT.app, deviceName: device() });

  function setTab(register) {
    $('t-login').setAttribute('aria-selected', String(!register));
    $('t-register').setAttribute('aria-selected', String(register));
    $('f-login').hidden = register; $('f-register').hidden = !register; say('');
    $('h-auth').replaceChildren(document.createTextNode(register ? 'Создать ' : 'Вход в '), Object.assign(document.createElement('em'), { textContent: register ? 'HUB ID' : PRODUCT }));
  }
  $('b-create').onclick = () => setTab(true);
  $('b-haveid').onclick = () => setTab(false);
  const shake = (el) => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); if (navigator.vibrate) navigator.vibrate(30); };
  const fail = (text, el) => { say(text); shake(el || document.querySelector('.card')); };
  $('t-login').onclick = () => setTab(false);
  $('t-register').onclick = () => setTab(true);
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { stopPoll(); pending = null; show('v-auth'); }; });

  function waitFor(ticket, kind) {
    pending = { ticket, kind };
    $('w-open').href = ticket.botUrl;
    $('w-title').textContent = kind === 'reset' ? 'Подтвердите сброс в Telegram' : 'Подтвердите в Telegram';
    $('w-text').textContent = kind === 'reset' ? 'Откройте бота с того Telegram, что привязан к аккаунту' : 'Откройте бота и поделитесь номером — он должен совпасть';
    show('v-wait');
    const bar = $('w-bar'); const started = Date.now(); const life = 5 * 60 * 1000;
    bar.style.transform = 'scaleX(1)';
    const drain = setInterval(() => { if (!pending) return clearInterval(drain); bar.style.transform = 'scaleX(' + Math.max(0, 1 - (Date.now() - started) / life) + ')'; }, 1000);
    window.open(ticket.botUrl, '_blank', 'noopener');
    const tick = async () => {
      try {
        const r = await call('/tickets/poll', { ticketId: ticket.ticketId, secret: ticket.pollSecret });
        if (r.status === 'pending') { pollTimer = setTimeout(tick, 2000); return; }
        if (r.status === 'confirmed' && r.kind === 'reset') { show('v-newpass'); return; }
        if (r.status === 'confirmed') { pending = null; return signedIn(r.session); }
        show('v-auth'); say(r.status === 'rejected' ? 'Подтверждение отклонено в боте' : 'Ссылка устарела — начните заново');
      } catch (e) { show('v-auth'); say(e.message); }
    };
    pollTimer = setTimeout(tick, 2000);
  }

  $('f-login').onsubmit = async (ev) => {
    ev.preventDefault();
    try { signedIn(await call('/login', { ...base(), phone: $('l-phone').value, password: $('l-pass').value })); }
    catch (e) { fail(e.message, $('f-login')); }
  };
  $('f-register').onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const t = await call('/register', { ...base(), displayName: $('r-name').value, phone: $('r-phone').value, password: $('r-pass').value, consent: $('r-consent').checked });
      waitFor(t, 'register');
    } catch (e) { say(e.message); }
  };
  $('b-telegram').onclick = async () => { try { waitFor(await call('/telegram/start', base()), 'telegram'); } catch (e) { say(e.message); } };
  $('b-forgot').onclick = () => show('v-forgot');
  $('f-forgot').onsubmit = async (ev) => {
    ev.preventDefault();
    try { waitFor(await call('/password/reset', { ...base(), phone: $('f-phone').value }), 'reset'); } catch (e) { say(e.message); }
  };
  $('f-newpass').onsubmit = async (ev) => {
    ev.preventDefault();
    if (!pending) return show('v-auth');
    try { const s = await call('/password/reset/finish', { ticketId: pending.ticket.ticketId, secret: pending.ticket.pollSecret, password: $('n-pass').value }); pending = null; signedIn(s); }
    catch (e) { say(e.message); }
  };

  // ── Passkey: JSON-опции сервера ⇄ WebAuthn браузера ──
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
  const enc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const credJSON = (cred) => {
    const r = cred.response, out = { id: cred.id, rawId: enc(cred.rawId), type: cred.type, clientExtensionResults: cred.getClientExtensionResults(), response: { clientDataJSON: enc(r.clientDataJSON) } };
    if (cred.authenticatorAttachment) out.authenticatorAttachment = cred.authenticatorAttachment;
    if (r.attestationObject) { out.response.attestationObject = enc(r.attestationObject); out.response.transports = r.getTransports ? r.getTransports() : []; }
    if (r.authenticatorData) { out.response.authenticatorData = enc(r.authenticatorData); out.response.signature = enc(r.signature); if (r.userHandle) out.response.userHandle = enc(r.userHandle); }
    return out;
  };
  const passkeysOk = () => !!(window.PublicKeyCredential && navigator.credentials);

  // Сессия получена: окно id.mafhub.pro отдаёт её открывшей странице (только из RETURN_ORIGINS), иначе — профиль.
  function signedIn(session) {
    if (RETURN_TO) { window.opener.postMessage({ type: 'hub-id:session', session }, RETURN_TO); window.close(); return; }
    save(session); profile();
  }
  // Связанные домены (Chrome/Edge 128+, Safari 18+): ключ mafhub.pro работает и на mafboard.com прямо здесь.
  async function relatedOriginsOk() {
    if (/(^|\.)mafhub\.pro$/.test(location.hostname)) return true;
    try { const caps = await PublicKeyCredential.getClientCapabilities(); return !!caps.relatedOrigins; } catch { return false; }
  }
  // Браузер без связанных доменов: окно id.mafhub.pro, ключ срабатывает там, сессия приходит сообщением.
  function passkeyWindow() {
    const url = BOOT.passkeyWindow + '?contour=' + BOOT.contour + '&return=' + encodeURIComponent(location.origin) + '&passkey=1';
    const w = window.open(url, 'hub-id', 'width=460,height=640');
    if (!w) return fail('Разрешите всплывающее окно для входа по ключу', $('b-passkey'));
    const onMsg = (ev) => {
      if (ev.origin !== new URL(BOOT.passkeyWindow).origin || !ev.data || ev.data.type !== 'hub-id:session') return;
      window.removeEventListener('message', onMsg); save(ev.data.session); profile();
    };
    window.addEventListener('message', onMsg);
  }
  const keyBtn = (state) => {
    const b = $('b-passkey'), t = b.querySelector('span');
    b.classList.toggle('wait', state === 'wait'); b.classList.toggle('bad', state === 'bad');
    b.disabled = state === 'wait';
    t.textContent = state === 'wait' ? 'Подтвердите лицом' : state === 'bad' ? 'Ключ не подошёл' : 'Passkey';
    if (state === 'bad') { shake(b); setTimeout(() => keyBtn('idle'), 1800); }
  };
  async function passkeyLogin(conditional) {
    const { challengeId, options } = await call('/passkeys/login/options', { contour: BOOT.contour });
    const cred = await navigator.credentials.get({ mediation: conditional ? 'conditional' : undefined, publicKey: { ...options, challenge: b64(options.challenge),
      allowCredentials: (options.allowCredentials || []).map((c) => ({ ...c, id: b64(c.id) })) } });
    if (!conditional) keyBtn('wait');
    signedIn(await call('/passkeys/login/verify', { ...base(), challengeId, response: credJSON(cred) }));
  }
  $('b-passkey').onclick = async () => {
    if (!passkeysOk()) return fail('Этот браузер не умеет ключи доступа — войдите через Telegram', $('b-passkey'));
    if (!(await relatedOriginsOk())) return passkeyWindow();
    keyBtn('wait');
    try { await passkeyLogin(false); keyBtn('idle'); }
    catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'AbortError') { keyBtn('idle'); say('Можно войти через Telegram'); return; }
      keyBtn('bad'); say(e.code === 'passkey_outdated' ? 'Ключ устарел — войдите через Telegram и создайте новый' : e.message);
    }
  };
  // Подсказка ключа прямо в поле номера (autofill), если браузер умеет.
  (async () => {
    try {
      if (!passkeysOk() || !PublicKeyCredential.isConditionalMediationAvailable || !(await PublicKeyCredential.isConditionalMediationAvailable())) return;
      if (!(await relatedOriginsOk())) return;
      await passkeyLogin(true);
    } catch { /* подсказку закрыли или ключа нет — обычный вход */ }
  })();
  $('b-addkey').onclick = async () => {
    if (!passkeysOk()) return say('Этот браузер не умеет ключи доступа');
    try {
      const o = await authed('/me/passkeys/options', {});
      const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: b64(o.challenge), user: { ...o.user, id: b64(o.user.id) },
        excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64(c.id) })) } });
      await authed('/me/passkeys', { response: credJSON(cred), name: device() });
      await profile(); say('Ключ создан — в следующий раз одно касание', true);
    } catch (e) { say(e.name === 'NotAllowedError' ? 'Добавление ключа отменено' : e.message); }
  };

  function pill(text, on) { const s = document.createElement('span'); s.className = 'pill' + (on ? ' on' : ''); s.textContent = text; return s; }

  async function profile() {
    stopPoll();
    try {
      const me = await authed('/me');
      const a = me.account;
      $('p-name').textContent = a.displayName || 'Без имени';
      $('p-letter').textContent = (a.displayName || 'H').trim().charAt(0).toUpperCase();
      const fresh = me.passkeys.filter((k) => !k.outdated);
      $('p-offer').hidden = fresh.length > 0 || !passkeysOk() || sessionStorage.getItem('hub-id:later') === '1';
      $('p-phone').textContent = a.phone;
      $('p-pills').replaceChildren(
        pill(a.telegram.linked ? 'Telegram привязан' + (a.telegram.username ? ' · @' + a.telegram.username : '') : 'Telegram не привязан', a.telegram.linked),
        pill(a.hasPassword ? 'Пароль задан' : 'Без пароля', a.hasPassword),
        pill(fresh.length ? 'Passkey · ' + fresh.length : 'Без Passkey', fresh.length > 0));
      $('f-complete').hidden = !a.needsProfile;
      $('c-name').value = a.displayName || '';
      const keys = $('p-keys'); keys.replaceChildren();
      me.passkeys.forEach((k) => {
        const row = document.createElement('div'); const name = document.createElement('span'); name.textContent = k.name;
        const sub = document.createElement('small'); sub.className = k.outdated ? 'old' : '';
        sub.textContent = k.outdated ? 'Старый ключ mafboard.com — больше не подходит' : 'mafhub.pro · mafboard.com';
        name.append(sub);
        const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Удалить';
        del.onclick = async () => { try { await authed('/me/passkeys/' + encodeURIComponent(k.id), null, 'DELETE'); profile(); } catch (e) { say(e.message); } };
        row.append(name, del); keys.append(row);
      });
      show('v-profile');
    } catch (e) { localStorage.removeItem(STORE); show('v-auth'); if (e.status !== 401) say(e.message); }
  }

  $('f-complete').onsubmit = async (ev) => {
    ev.preventDefault();
    const patch = {};
    if ($('c-name').value.trim()) patch.displayName = $('c-name').value;
    if ($('c-pass').value) patch.password = $('c-pass').value;
    try { await authed('/me', patch, 'PATCH'); await profile(); say('Сохранено', true); } catch (e) { say(e.message); }
  };
  $('b-logout').onclick = async () => { try { await authed('/me/logout', {}); } catch {} localStorage.removeItem(STORE); show('v-auth'); };

  // Окно id.mafhub.pro: системное окно ключа требует нажатия, поэтому кнопку жмёт человек.
  if (RETURN_TO) { show('v-auth'); say('Нажмите Passkey — вход вернётся на ' + new URL(RETURN_TO).host, true); }
  else if (load()) profile(); else show('v-auth');
  $('b-later').onclick = () => { sessionStorage.setItem('hub-id:later', '1'); $('p-offer').hidden = true; };
})();
</script>
</body>
</html>`
}
