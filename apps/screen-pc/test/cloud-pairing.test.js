'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createCloudPairing } = require('../src/cloud-pairing')

/** Таймеры, которые двигает тест: ни одного настоящего ожидания. */
function manualTimers() {
  const queue = []
  return {
    setTimeout: (fn, ms) => { const t = { fn, ms }; queue.push(t); return t },
    clearTimeout: (t) => { const i = queue.indexOf(t); if (i >= 0) queue.splice(i, 1) },
    async runNext(minMs = 1000) {
      const i = queue.findIndex((t) => t.ms >= minMs)
      const [t] = queue.splice(i, 1)
      await t.fn()
      await new Promise((r) => setImmediate(r))
    },
  }
}

const json = (status, body) => ({ status, json: async () => body })

test('код → «подтверждает» → клуб отдаёт секрет, и компьютер его забирает', async () => {
  const answers = [
    json(200, { code: '4729', requestId: 'r', pollSecret: 's'.repeat(20), expiresAt: '2026-12-15T10:02:00.000Z' }),
    json(200, { status: 'confirming', by: 'Kai' }),
    json(200, { status: 'confirmed', result: { kind: 'screen', host: 'https://kbr.mafhub.pro', secret: 'abc', label: 'Общий зал' } }),
  ]
  const calls = []
  const views = []
  const claimed = []
  const timers = manualTimers()
  const pairing = createCloudPairing({
    deviceId: 'pc-1',
    model: 'Windows',
    timers,
    fetchImpl: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return answers.shift() },
    onChange: (v) => views.push(v),
    onScreen: async (host, secret) => { claimed.push([host, secret]) },
  })
  pairing.start()
  await new Promise((r) => setImmediate(r))
  assert.equal(views.at(-1).code, '4729')
  assert.equal(views.at(-1).qrUrl, 'https://mafhub.pro/api/pairing/qr?code=4729&size=480')
  assert.deepEqual(calls[0], ['https://mafhub.pro/api/pairing/start', { deviceId: 'pc-1', model: 'Windows', app: 'desktop' }])
  await timers.runNext()
  assert.equal(views.at(-1).state, 'confirming')
  assert.equal(views.at(-1).by, 'Kai')
  await timers.runNext()
  assert.equal(views.at(-1).state, 'done')
  assert.deepEqual(claimed, [['https://kbr.mafhub.pro', 'abc']])
})

test('код истёк — показываем это и через 3 секунды просим новый', async () => {
  const answers = [
    json(200, { code: '1111', requestId: 'r', pollSecret: 's'.repeat(20), expiresAt: '2026-12-15T10:02:00.000Z' }),
    json(200, { status: 'expired' }),
    json(200, { code: '2222', requestId: 'r2', pollSecret: 't'.repeat(20), expiresAt: '2026-12-15T10:04:00.000Z' }),
  ]
  const views = []
  const timers = manualTimers()
  const pairing = createCloudPairing({
    deviceId: 'pc-1', model: '', timers,
    fetchImpl: async () => answers.shift(),
    onChange: (v) => views.push(v),
    onScreen: async () => {},
  })
  pairing.start()
  await new Promise((r) => setImmediate(r))
  await timers.runNext()
  assert.equal(views.at(-1).state, 'expired')
  await timers.runNext(3000)
  assert.equal(views.at(-1).code, '2222')
  pairing.stop()
})
