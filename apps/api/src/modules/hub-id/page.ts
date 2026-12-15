import type { Contour } from './catalog.js'

// ─────────────────────────────────────────────────────────────────────────────
// Страница HUB ID в браузере: вход (номер и пароль, ключ доступа, Telegram),
// регистрация с подтверждением в боте, сброс пароля и маленький профиль.
// Одна на оба контура: на mafhub.pro — MafHUB (фиолетовый), на mafboard.com — MafBoard
// (красный). Всё в одном файле, без сборки и внешних запросов, только к /api/hub-id.
// Пользовательский текст попадает на страницу только через textContent.
// ─────────────────────────────────────────────────────────────────────────────

interface Brand {
  title: string
  subtitle: string
  accent: string
  accentSoft: string
  app: string
}

const BRANDS: Record<Contour, Brand> = {
  mafhub: {
    title: 'HUB ID',
    subtitle: 'Один вход для MafHUB и приложений клубов',
    accent: '#8b5cf6',
    accentSoft: 'rgba(139, 92, 246, 0.16)',
    app: 'web',
  },
  mafboard: {
    title: 'MafBoard',
    subtitle: 'Войдите с HUB ID — тем же номером и паролем',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.16)',
    app: 'mafboard_web',
  },
}

export function renderLoginPage(contour: Contour): string {
  const brand = BRANDS[contour]
  const boot = JSON.stringify({ contour, app: brand.app, title: brand.title })
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex">
<title>${brand.title} — вход</title>
<style>
  :root { --accent: ${brand.accent}; --accent-soft: ${brand.accentSoft}; --bg: #0b0b10; --card: rgba(255,255,255,0.055);
    --line: rgba(255,255,255,0.10); --text: #f4f4f6; --muted: rgba(244,244,246,0.58); --danger: #f87171; --ok: #34d399; }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; background: var(--bg); color: var(--text);
    font: 16px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
  body { display: grid; place-items: center; padding: max(24px, env(safe-area-inset-top)) 16px 32px; min-height: 100dvh; overflow-x: hidden; }
  .glow { position: fixed; inset: -30vmax; pointer-events: none; z-index: 0;
    background: radial-gradient(40vmax 40vmax at 25% 20%, var(--accent-soft), transparent 70%),
                radial-gradient(35vmax 35vmax at 80% 85%, rgba(255,255,255,0.05), transparent 70%);
    animation: drift 24s ease-in-out infinite alternate; }
  @keyframes drift { to { transform: translate3d(4vmax, -3vmax, 0) rotate(8deg); } }
  @media (prefers-reduced-motion: reduce) { .glow, .view, .pulse::after { animation: none !important; } }
  main { position: relative; z-index: 1; width: 100%; max-width: 400px; }
  .mark { width: 56px; height: 56px; border-radius: 18px; margin: 0 auto 18px; display: grid; place-items: center;
    background: linear-gradient(145deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #000)); box-shadow: 0 12px 40px var(--accent-soft); }
  .mark span { font-weight: 700; font-size: 22px; letter-spacing: -0.02em; color: #fff; }
  h1 { margin: 0; text-align: center; font-size: 28px; letter-spacing: -0.02em; font-weight: 700; }
  .sub { margin: 6px 0 24px; text-align: center; color: var(--muted); font-size: 15px; }
  .hint { margin: 12px 0 0; font-size: 13px; text-align: center; color: var(--muted); }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 24px; padding: 20px;
    backdrop-filter: blur(24px) saturate(140%); -webkit-backdrop-filter: blur(24px) saturate(140%); }
  .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: rgba(255,255,255,0.05); border-radius: 14px; margin-bottom: 18px; }
  .tabs button { border: 0; background: transparent; color: var(--muted); padding: 9px; border-radius: 10px; font: inherit; font-weight: 600; font-size: 14px; cursor: pointer; transition: background .18s, color .18s; }
  .tabs button[aria-selected="true"] { background: rgba(255,255,255,0.10); color: var(--text); }
  label { display: block; font-size: 13px; color: var(--muted); margin: 12px 0 6px; }
  input[type=tel], input[type=password], input[type=text] { width: 100%; padding: 13px 14px; border-radius: 14px; border: 1px solid var(--line);
    background: rgba(0,0,0,0.25); color: var(--text); font: inherit; outline: none; transition: border-color .18s, box-shadow .18s; }
  input:focus { border-color: var(--accent); box-shadow: 0 0 0 4px var(--accent-soft); }
  .check { display: flex; gap: 10px; align-items: flex-start; margin: 14px 0 4px; font-size: 13px; color: var(--muted); }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .btn { display: block; width: 100%; margin-top: 16px; padding: 14px; border-radius: 14px; border: 0; font: inherit; font-weight: 650; cursor: pointer;
    background: var(--accent); color: #fff; text-align: center; text-decoration: none; transition: transform .12s, opacity .18s; }
  .btn:active { transform: scale(0.985); }
  .btn[disabled] { opacity: .55; cursor: default; }
  .btn.ghost { background: rgba(255,255,255,0.07); color: var(--text); border: 1px solid var(--line); margin-top: 10px; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .or { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12px; margin: 18px 0 2px; }
  .or::before, .or::after { content: ""; flex: 1; height: 1px; background: var(--line); }
  .link { background: none; border: 0; color: var(--muted); font: inherit; font-size: 14px; cursor: pointer; padding: 12px 0 0; display: block; margin: 0 auto; }
  .link:hover { color: var(--text); }
  .msg { min-height: 20px; margin-top: 12px; font-size: 14px; text-align: center; color: var(--danger); }
  .msg.ok { color: var(--ok); }
  .wait { text-align: center; padding: 8px 0; }
  .wait p { color: var(--muted); margin: 10px 0 0; font-size: 14px; }
  .pulse { width: 64px; height: 64px; margin: 6px auto 4px; border-radius: 50%; background: var(--accent-soft); display: grid; place-items: center; }
  .pulse::after { content: ""; width: 22px; height: 22px; border-radius: 50%; background: var(--accent); animation: beat 1.4s ease-in-out infinite; }
  @keyframes beat { 50% { transform: scale(1.35); opacity: .6; } }
  .profile .name { font-size: 20px; font-weight: 700; }
  .profile .meta { color: var(--muted); font-size: 14px; margin-top: 2px; }
  .pill { display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(255,255,255,0.07); font-size: 12px; margin: 10px 6px 0 0; color: var(--muted); }
  .pill.on { background: var(--accent-soft); color: var(--text); }
  .list { margin-top: 14px; }
  .list div { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
  .list button { background: none; border: 0; color: var(--danger); font: inherit; font-size: 13px; cursor: pointer; }
  [hidden] { display: none !important; }
  .view { animation: in .2s ease-out; }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
  footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 18px; }
</style>
</head>
<body>
<div class="glow" aria-hidden="true"></div>
<main>
  <div class="mark" aria-hidden="true"><span>${contour === 'mafboard' ? 'M' : 'H'}</span></div>
  <h1>${brand.title}</h1>
  <p class="sub">${brand.subtitle}</p>

  <section class="card">
    <div id="v-auth" class="view">
      <div class="tabs" role="tablist">
        <button role="tab" id="t-login" aria-selected="true">Вход</button>
        <button role="tab" id="t-register" aria-selected="false">Регистрация</button>
      </div>

      <form id="f-login" autocomplete="on">
        <label for="l-phone">Номер телефона</label>
        <input id="l-phone" type="tel" inputmode="tel" autocomplete="username" placeholder="+7 900 000-00-00" required>
        <label for="l-pass">Пароль</label>
        <input id="l-pass" type="password" autocomplete="current-password" required>
        <button class="btn" type="submit">Войти</button>
        <div class="or">или</div>
        <div class="row">
          <button class="btn ghost" type="button" id="b-passkey">Ключ доступа</button>
          <button class="btn ghost" type="button" id="b-telegram">Telegram</button>
        </div>
        <button class="link" type="button" id="b-forgot">Забыли пароль?</button>
      </form>

      <form id="f-register" hidden autocomplete="on">
        <label for="r-name">Как вас зовут</label>
        <input id="r-name" type="text" autocomplete="name" required maxlength="80">
        <label for="r-phone">Номер телефона</label>
        <input id="r-phone" type="tel" inputmode="tel" autocomplete="username" placeholder="+7 900 000-00-00" required>
        <label for="r-pass">Пароль</label>
        <input id="r-pass" type="password" autocomplete="new-password" minlength="8" required>
        <label class="check"><input id="r-consent" type="checkbox" required>
          <span>Согласен на обработку персональных данных — номера телефона и имени — для входа в приложения MafHUB и MafBoard</span></label>
        <button class="btn" type="submit">Создать HUB ID</button>
        <p class="hint">Номер подтвердите в Telegram-боте — без SMS и почты</p>
      </form>
    </div>

    <div id="v-forgot" class="view" hidden>
      <form id="f-forgot">
        <label for="f-phone">Номер, к которому привязан HUB ID</label>
        <input id="f-phone" type="tel" inputmode="tel" autocomplete="username" required>
        <button class="btn" type="submit">Продолжить в Telegram</button>
        <p class="hint">Подтвердить можно только из Telegram, привязанного к аккаунту. Нет доступа к нему — напишите владельцу</p>
      </form>
      <button class="link" type="button" data-back>Назад</button>
    </div>

    <div id="v-wait" class="view wait" hidden>
      <div class="pulse" aria-hidden="true"></div>
      <strong id="w-title">Подтвердите в Telegram</strong>
      <p id="w-text">Откройте бота и нажмите «Поделиться номером»</p>
      <a class="btn" id="w-open" target="_blank" rel="noopener">Открыть бота</a>
      <button class="link" type="button" data-back>Отмена</button>
    </div>

    <div id="v-newpass" class="view" hidden>
      <form id="f-newpass">
        <label for="n-pass">Новый пароль</label>
        <input id="n-pass" type="password" autocomplete="new-password" minlength="8" required>
        <button class="btn" type="submit">Сохранить и войти</button>
      </form>
    </div>

    <div id="v-profile" class="view profile" hidden>
      <div class="name" id="p-name"></div>
      <div class="meta" id="p-phone"></div>
      <div id="p-pills"></div>
      <form id="f-complete" hidden>
        <p class="hint" style="text-align:left;margin-top:16px">Дозаполните профиль, чтобы входить и по паролю</p>
        <label for="c-name">Имя</label>
        <input id="c-name" type="text" autocomplete="name" maxlength="80">
        <label for="c-pass">Пароль</label>
        <input id="c-pass" type="password" autocomplete="new-password" minlength="8">
        <button class="btn" type="submit">Сохранить</button>
      </form>
      <div class="list" id="p-keys"></div>
      <button class="btn ghost" type="button" id="b-addkey">Добавить ключ доступа</button>
      <button class="link" type="button" id="b-logout">Выйти</button>
    </div>

    <div class="msg" id="msg" role="status" aria-live="polite"></div>
  </section>
  <footer>HUB ID · вход без SMS, подтверждение в Telegram</footer>
</main>
<script>
(() => {
  const BOOT = ${boot};
  const API = location.pathname.replace(/\\/+$/, '') + '/v1';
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
  }
  $('t-login').onclick = () => setTab(false);
  $('t-register').onclick = () => setTab(true);
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { stopPoll(); pending = null; show('v-auth'); }; });

  function waitFor(ticket, kind) {
    pending = { ticket, kind };
    $('w-open').href = ticket.botUrl;
    $('w-title').textContent = kind === 'reset' ? 'Подтвердите сброс в Telegram' : 'Подтвердите в Telegram';
    $('w-text').textContent = kind === 'reset' ? 'Откройте бота с того Telegram, что привязан к аккаунту' : 'Откройте бота и поделитесь номером — он должен совпасть';
    show('v-wait');
    window.open(ticket.botUrl, '_blank', 'noopener');
    const tick = async () => {
      try {
        const r = await call('/tickets/poll', { ticketId: ticket.ticketId, secret: ticket.pollSecret });
        if (r.status === 'pending') { pollTimer = setTimeout(tick, 2000); return; }
        if (r.status === 'confirmed' && r.kind === 'reset') { show('v-newpass'); return; }
        if (r.status === 'confirmed') { save(r.session); return profile(); }
        show('v-auth'); say(r.status === 'rejected' ? 'Подтверждение отклонено в боте' : 'Ссылка устарела — начните заново');
      } catch (e) { show('v-auth'); say(e.message); }
    };
    pollTimer = setTimeout(tick, 2000);
  }

  $('f-login').onsubmit = async (ev) => {
    ev.preventDefault();
    try { save(await call('/login', { ...base(), phone: $('l-phone').value, password: $('l-pass').value })); profile(); }
    catch (e) { say(e.message); }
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
    try { save(await call('/password/reset/finish', { ticketId: pending.ticket.ticketId, secret: pending.ticket.pollSecret, password: $('n-pass').value })); pending = null; profile(); }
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

  $('b-passkey').onclick = async () => {
    if (!passkeysOk()) return say('Этот браузер не умеет ключи доступа');
    try {
      const { challengeId, options } = await call('/passkeys/login/options', { contour: BOOT.contour });
      const cred = await navigator.credentials.get({ publicKey: { ...options, challenge: b64(options.challenge),
        allowCredentials: (options.allowCredentials || []).map((c) => ({ ...c, id: b64(c.id) })) } });
      save(await call('/passkeys/login/verify', { ...base(), challengeId, response: credJSON(cred) }));
      profile();
    } catch (e) { say(e.name === 'NotAllowedError' ? 'Вход по ключу отменён' : e.message); }
  };
  $('b-addkey').onclick = async () => {
    if (!passkeysOk()) return say('Этот браузер не умеет ключи доступа');
    try {
      const o = await authed('/me/passkeys/options', {});
      const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: b64(o.challenge), user: { ...o.user, id: b64(o.user.id) },
        excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64(c.id) })) } });
      await authed('/me/passkeys', { response: credJSON(cred), name: device() });
      await profile(); say('Ключ добавлен', true);
    } catch (e) { say(e.name === 'NotAllowedError' ? 'Добавление ключа отменено' : e.message); }
  };

  function pill(text, on) { const s = document.createElement('span'); s.className = 'pill' + (on ? ' on' : ''); s.textContent = text; return s; }

  async function profile() {
    stopPoll();
    try {
      const me = await authed('/me');
      const a = me.account;
      $('p-name').textContent = a.displayName || 'Без имени';
      $('p-phone').textContent = a.phone;
      $('p-pills').replaceChildren(
        pill(a.telegram.linked ? 'Telegram привязан' + (a.telegram.username ? ' · @' + a.telegram.username : '') : 'Telegram не привязан', a.telegram.linked),
        pill(a.hasPassword ? 'Пароль задан' : 'Без пароля', a.hasPassword),
        pill(me.passkeys.length ? 'Ключей: ' + me.passkeys.length : 'Без ключа доступа', me.passkeys.length > 0));
      $('f-complete').hidden = !a.needsProfile;
      $('c-name').value = a.displayName || '';
      const keys = $('p-keys'); keys.replaceChildren();
      me.passkeys.forEach((k) => {
        const row = document.createElement('div'); const name = document.createElement('span'); name.textContent = k.name;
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

  if (load()) profile(); else show('v-auth');
})();
</script>
</body>
</html>`
}
