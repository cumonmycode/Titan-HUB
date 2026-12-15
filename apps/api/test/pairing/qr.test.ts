import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { pairQrPayload } from '../../src/modules/pairing/core.js'
import { createPairingRouter } from '../../src/modules/pairing/router.js'

describe('QR кода привязки', () => {
  it('ведёт в «Добавить устройство» MafHUB с кодом', () => {
    assert.equal(pairQrPayload('4729'), 'titanhub://manage/screens/pair?code=4729')
    assert.equal(pairQrPayload('47-29'), 'titanhub://manage/screens/pair?code=4729')
  })

  it('отдаёт PNG для кода из 4 цифр и отказывает на другом', async () => {
    const router = createPairingRouter()
    const ok = await router.request('/qr?code=4729')
    assert.equal(ok.status, 200)
    assert.equal(ok.headers.get('content-type'), 'image/png')
    const bytes = new Uint8Array(await ok.arrayBuffer())
    assert.deepEqual([...bytes.slice(1, 4)], [0x50, 0x4e, 0x47])
    const bad = await router.request('/qr?code=12')
    assert.equal(bad.status, 400)
  })
})
