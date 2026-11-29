import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Zone, ZonePhoto } from '../../src/modules/smm/knowledge.js'
import { pickZoneRefs, refsText } from '../../src/modules/smm/zone-refs.js'

const photo = (id: string, view: string): ZonePhoto => ({ id, url: `https://x/${id}.jpg`, view, viewByOwner: false })
const zone: Zone = {
  id: 'z', code: 'З4', title: 'Зал', sort: 4, ownerText: '', aiText: '', anchor: '', progress: null, error: null, aiAt: null,
  photos: [
    photo('a', 'от входа к бару: овальный стол в центре'),
    photo('b', 'у окна, крупно диван'),
    photo('c', 'от бара к входу: справа стойка бара, в конце двойная дверь в коридор'),
    photo('d', ''),
  ],
}
const ids = (photos: ZonePhoto[]) => photos.map((p) => p.id)

describe('подбор фото зоны под сцену', () => {
  it('ракурсы, выбранные Tai, идут первыми', () => {
    assert.deepEqual(ids(pickZoneRefs(zone, { views: [4, 2] })), ['d', 'b', 'a'])
  })
  it('без выбора — ракурс, чьё описание ближе к сцене', () => {
    assert.equal(pickZoneRefs(zone, { scene: 'бармен за стойкой бара наливает' })[0]?.id, 'c')
  })
  it('несуществующие номера и повторы не ломают выбор', () => {
    assert.deepEqual(ids(pickZoneRefs(zone, { views: [9, 3, 3] })), ['c', 'a', 'b'])
  })
  it('без зоны — пусто', () => {
    assert.deepEqual(pickZoneRefs(undefined), [])
  })
  it('подпись референсов — только для описанных ракурсов', () => {
    assert.equal(refsText(pickZoneRefs(zone, { views: [3, 4] })), 'Откуда сняты фото помещения: референс 1 — от бара к входу: справа стойка бара, в конце двойная дверь в коридор; референс 3 — от входа к бару: овальный стол в центре.')
    assert.equal(refsText([photo('d', '')]), '')
  })
})
