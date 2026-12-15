'use strict'
/**
 * Привязка кодом из 4 цифр или QR через mafhub.pro (HUB ID, доска Pairing).
 * Компьютер ещё не знает клуба: просит код у площадки и опрашивает его. Сотрудник с правом
 * «Устройства» подтверждает в MafHUB — приходят адрес клуба и одноразовый секрет, дальше
 * обычный claim. Код живёт 2 минуты; истёк — через 3 секунды новый, без нажатий.
 *
 * Состояние для окна: { code, expiresAt, qrUrl, state: waiting|confirming|expired|offline|done, by }.
 */
const PLATFORM = 'https://mafhub.pro'
const POLL_MS = 2_000
const RETRY_MS = 10_000
const RENEW_MS = 3_000
const TIMEOUT_MS = 10_000

function createCloudPairing({ deviceId, model, onChange, onScreen, fetchImpl = fetch, platform = PLATFORM, timers = { setTimeout, clearTimeout } }) {
  let running = false
  let timer = null
  let ticket = null
  let view = null

  const set = (next) => { view = next; onChange(view) }
  const later = (ms, fn) => { if (running) timer = timers.setTimeout(() => { if (running) void fn() }, ms) }

  async function post(path, body) {
    const controller = new AbortController()
    const t = timers.setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const res = await fetchImpl(`${platform}/api/pairing${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      return { status: res.status, json: await res.json().catch(() => null) }
    } finally {
      timers.clearTimeout(t)
    }
  }

  async function begin() {
    try {
      const { status, json } = await post('/start', { deviceId, model: String(model || '').slice(0, 100), app: 'desktop' })
      if (status !== 200 || !/^\d{4}$/.test(json?.code ?? '')) throw new Error(`start ${status}`)
      ticket = { requestId: json.requestId, pollSecret: json.pollSecret }
      set({ code: json.code, expiresAt: json.expiresAt, qrUrl: `${platform}/api/pairing/qr?code=${json.code}&size=480`, state: 'waiting', by: null })
      later(POLL_MS, poll)
    } catch {
      set({ ...(view ?? { code: null, expiresAt: null, qrUrl: null, by: null }), state: 'offline' })
      later(RETRY_MS, begin)
    }
  }

  async function poll() {
    let json = null
    try {
      json = (await post('/poll', ticket)).json
    } catch {
      return later(POLL_MS * 2, poll)
    }
    if (json?.status === 'confirming') set({ ...view, state: 'confirming', by: json.by || null })
    if (json?.status === 'expired') {
      set({ ...view, state: 'expired' })
      return later(RENEW_MS, begin)
    }
    if (json?.status === 'confirmed' && json.result?.kind === 'screen') {
      running = false
      set({ ...view, state: 'done', by: json.result.label || null })
      try {
        await onScreen(json.result.host, json.result.secret)
      } catch (error) {
        set({ ...view, state: 'offline', error: error.message })
        start()
      }
      return
    }
    later(POLL_MS, poll)
  }

  function start() {
    if (running) return
    running = true
    void begin()
  }

  function stop() {
    running = false
    if (timer) timers.clearTimeout(timer)
    timer = null
    view = null
  }

  return { start, stop, view: () => view }
}

module.exports = { createCloudPairing, PLATFORM }
