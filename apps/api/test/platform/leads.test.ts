import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLeadsRouter, normalizeLeadPhone, normalizeTelegram, type LeadsDeps } from '../../src/modules/platform/leads.js'

interface Harness {
  sent: string[]
  hits: string[]
  deps: LeadsDeps
}

function harness(opts: { delivered?: boolean; blocked?: string } = {}): Harness {
  const sent: string[] = []
  const hits: string[] = []
  return {
    sent,
    hits,
    deps: {
      notify: async (_c, text) => {
        sent.push(text)
        return opts.delivered ?? true
      },
      allow: async (key) => {
        hits.push(key)
        return !(opts.blocked && key.includes(opts.blocked))
      },
      clientIp: () => '203.0.113.7',
    },
  }
}

const valid = { name: 'Иван', club: 'Клуб <Мафия>', city: 'Казань', phone: '8 (999) 000-11-22', telegram: 'https://t.me/ivan_club', comment: '12 столов' }

async function post(deps: LeadsDeps, body: unknown) {
  const app = createLeadsRouter(deps)
  const res = await app.request('/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

test('заявка уходит владельцу с телефоном +7 и ником, HTML экранирован', async () => {
  const h = harness()
  const res = await post(h.deps, valid)
  assert.equal(res.status, 200)
  assert.equal(h.sent.length, 1)
  const text = h.sent[0] ?? ''
  assert.match(text, /Клуб: <b>Клуб &lt;Мафия&gt;<\/b>/)
  assert.match(text, /Телефон: \+79990001122/)
  assert.match(text, /Telegram: @ivan_club/)
  assert.match(text, /12 столов/)
})

test('без обязательных полей — 400 и ничего не отправлено', async () => {
  const h = harness()
  const res = await post(h.deps, { name: 'И', club: '', city: 'Казань', phone: '+79990001122' })
  assert.equal(res.status, 400)
  assert.equal(h.sent.length, 0)
})

test('неверный телефон — 400', async () => {
  const h = harness()
  const res = await post(h.deps, { ...valid, phone: '12345' })
  assert.equal(res.status, 400)
  assert.equal(res.json['error'], 'invalid_phone')
})

test('заполненная ловушка: ответ ok, но заявка не уходит и лимит не тратится', async () => {
  const h = harness()
  const res = await post(h.deps, { ...valid, website: 'spam.example' })
  assert.equal(res.status, 200)
  assert.equal(h.sent.length, 0)
  assert.equal(h.hits.length, 0)
})

test('лимит по IP или телефону — 429', async () => {
  const byIp = harness({ blocked: ':ip:' })
  assert.equal((await post(byIp.deps, valid)).status, 429)
  const byPhone = harness({ blocked: ':phone:' })
  assert.equal((await post(byPhone.deps, valid)).status, 429)
  assert.equal(byPhone.sent.length, 0)
})

test('не доставлено — 503, чтобы человек попробовал ещё раз', async () => {
  const h = harness({ delivered: false })
  assert.equal((await post(h.deps, valid)).status, 503)
})

test('кривой JSON — 400', async () => {
  const app = createLeadsRouter(harness().deps)
  const res = await app.request('/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' })
  assert.equal(res.status, 400)
})

test('нормализация телефона и ника', () => {
  assert.equal(normalizeLeadPhone('+7 999 000-11-22'), '+79990001122')
  assert.equal(normalizeLeadPhone('9990001122'), '+79990001122')
  assert.equal(normalizeLeadPhone('+375 29 123-45-67'), '+375291234567')
  assert.equal(normalizeLeadPhone('123'), null)
  assert.equal(normalizeTelegram('@Club_Admin'), 'Club_Admin')
  assert.equal(normalizeTelegram('t.me/club_admin'), 'club_admin')
  assert.equal(normalizeTelegram('не скажу'), '')
})
