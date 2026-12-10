/**
 * Локальный предпросмотр тем экрана меню без базы: страница tv-menu.html и поддельный
 * /api/.../public с образом темы из настоящего каталога (apps/api/.../themes).
 *
 *   cd apps/api && npx tsx ../../scripts/tv-themes/serve.ts [порт]
 *   http://localhost:4710/screen/00000000-0000-0000-0000-000000000000?theme=newyear&variant=light
 *
 * Меню — scripts/tv-themes/demo-menu.json. ?date=2026-12-31 — «сегодня» для праздников.
 */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lookFor, resolveLook } from '../../apps/api/src/modules/screens/themes/index.js'

const here = dirname(fileURLToPath(import.meta.url))
const page = join(here, '../../apps/web/public/tv-menu.html')
const demo = JSON.parse(readFileSync(join(here, 'demo-menu.json'), 'utf8')) as { clubName: string; sections: unknown[] }
const port = Number(process.argv[2] ?? 4710)

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`)
  if (url.pathname === '/menu' || url.pathname.startsWith('/screen/')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(readFileSync(page))
    return
  }
  if (url.pathname.endsWith('/public')) {
    const q = url.searchParams
    const date = q.get('date')
    const now = date ? new Date(`${date}T12:00:00+03:00`) : new Date()
    const look = q.get('theme')
      ? lookFor(q.get('theme')!, q.get('variant') === 'light' ? 'light' : 'dark')
      : resolveLook({ theme: 'night', appearance: 'auto', holidayAuto: true }, now)
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({
      id: null, name: 'Предпросмотр', kind: 'menu', rotation: 0, clubName: demo.clubName,
      theme: look.key, variant: look.variant, look, bandSec: 600,
      playlist: [{ kind: 'menu', imageUrl: null, durationSec: 600, transition: 'fade', transitionMs: 900, fit: 'contain' }],
      slides: [], sections: demo.sections,
    }))
    return
  }
  res.writeHead(404).end()
}).listen(port, () => process.stdout.write(`http://localhost:${port}/menu\n`))
