import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, it } from 'node:test'
import { Hono } from 'hono'
import { WebSocket } from 'ws'
import { routeUpgrades } from '../../src/modules/mafboard/relay.js'
import { createMafboardRouter } from '../../src/modules/mafboard/router.js'
import { ShelterHub } from '../../src/modules/mafboard/shelter/hub.js'
import { SHELTER_PATH, ShelterClose } from '../../src/modules/mafboard/shelter/protocol.js'
import { MemoryShelterStore } from '../../src/modules/mafboard/shelter/store.js'
import { createTestContext, signIn, type TestContext } from './helpers.js'

interface Fixture {
  ctx: TestContext
  hub: ShelterHub
  store: MemoryShelterStore
  server: Server
  app: Hono
  url: string
}

const opened: Fixture[] = []
const sockets: WebSocket[] = []

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate()
  for (const fixture of opened.splice(0)) {
    fixture.hub.close()
    await new Promise((resolve) => fixture.server.close(resolve))
  }
})

async function fixture(store = new MemoryShelterStore()): Promise<Fixture> {
  const ctx = createTestContext({ now: () => new Date(), limiter: { hit: async () => true } })
  const hub = new ShelterHub(() => ctx.deps, store)
  const app = new Hono().route('/api/mafboard', createMafboardRouter(() => ctx.deps, { shelter: () => hub }))
  const server = createServer((_request, response) => response.writeHead(404).end())
  routeUpgrades(server, { [SHELTER_PATH]: (request, socket, head) => hub.accept(request, socket, head) })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const result = { ctx, hub, store, server, app, url: `ws://127.0.0.1:${port}${SHELTER_PATH}` }
  opened.push(result)
  return result
}

/** Клиент: копит сообщения и умеет ждать нужное. */
class Client {
  readonly messages: any[] = []
  private waiters: { test: (m: any) => boolean; resolve: (m: any) => void }[] = []
  closed: { code: number } | null = null
  private nextId = 1

  constructor(readonly socket: WebSocket) {
    sockets.push(socket)
    socket.on('message', (data) => {
      const message = JSON.parse(String(data))
      this.messages.push(message)
      this.waiters = this.waiters.filter((w) => (w.test(message) ? (w.resolve(message), false) : true))
    })
    socket.on('close', (code) => {
      this.closed = { code }
    })
  }

  static async open(url: string, hello: object): Promise<Client> {
    const socket = new WebSocket(url)
    await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject))
    const client = new Client(socket)
    socket.send(JSON.stringify(hello))
    return client
  }

  wait(test: (m: any) => boolean, ms = 2000): Promise<any> {
    const found = this.messages.find(test)
    if (found) return Promise.resolve(found)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`нет сообщения: ${JSON.stringify(this.messages.slice(-3))}`)), ms)
      this.waiters.push({ test, resolve: (m) => (clearTimeout(timer), resolve(m)) })
    })
  }

  /** Снимок игры, удовлетворяющий условию. */
  state(test: (view: any) => boolean = () => true): Promise<any> {
    return this.wait((m) => m.type === 'state' && test(m.view)).then((m) => m.view)
  }

  async cmd(cmd: object): Promise<any> {
    const id = this.nextId++
    this.socket.send(JSON.stringify({ type: 'cmd', id, cmd }))
    return this.wait((m) => (m.type === 'ack' || m.type === 'error') && m.id === id)
  }

  closedWith(): Promise<number> {
    if (this.closed) return Promise.resolve(this.closed.code)
    return new Promise((resolve) => this.socket.once('close', (code) => resolve(code)))
  }
}

async function createGame(f: Fixture, token: string, deck = 'standard'): Promise<{ code: string; joinUrl: string }> {
  const response = await f.app.request('/api/mafboard/v1/shelter/games', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-real-ip': '10.0.0.1' },
    body: JSON.stringify({ deck }),
  })
  assert.equal(response.status, 201)
  return response.json() as Promise<{ code: string; joinUrl: string }>
}

describe('«Убежище» по WebSocket', () => {
  it('ведущий создаёт игру, игроки входят по коду, раздача приватна', async () => {
    const f = await fixture()
    const { accessToken } = await signIn(f.ctx)
    const { code, joinUrl } = await createGame(f, accessToken, 'adult')
    assert.match(code, /^[A-HJ-NP-Z2-9]{5}$/)
    assert.equal(joinUrl, `https://mafboard.com/u/${code}`)

    const host = await Client.open(f.url, { type: 'host', code, token: accessToken })
    await host.wait((m) => m.type === 'welcome' && m.role === 'host')

    const players: Client[] = []
    for (const name of ['Аня', 'Боря', 'Вика', 'Гоша', 'Даша']) {
      const player = await Client.open(f.url, { type: 'join', code: code.toLowerCase(), name })
      const welcome = await player.wait((m) => m.type === 'welcome')
      assert.ok(welcome.playerId && welcome.secret)
      players.push(player)
    }
    const lobby = await host.state((v) => v.players.length === 5 && v.players.every((p: any) => p.online))
    assert.equal(lobby.phase, 'lobby')
    assert.equal(lobby.deck.adult, true)

    assert.equal((await host.cmd({ type: 'start' })).type, 'ack')
    const anya = await players[0]!.state((v) => v.phase === 'reveal')
    const mine = anya.players.find((p: any) => p.id === anya.me.id)
    const other = anya.players.find((p: any) => p.id !== anya.me.id)
    assert.ok(mine.cards.every((c: any) => c.text))
    assert.ok(other.cards.every((c: any) => c.text === null))
    assert.equal(anya.hostOnline, true)

    // В первом раунде — только профессия.
    const wrong = await players[0]!.cmd({ type: 'reveal', kind: 'HOBBY' })
    assert.equal(wrong.code, 'profession_first')
    assert.equal((await players[0]!.cmd({ type: 'reveal', kind: 'PROF' })).type, 'ack')
    const seen = await players[1]!.state((v) => v.players[0]?.cards[0]?.revealed === true)
    assert.ok(seen.players[0].cards[0].text)

    // Игрок не может управлять игрой как ведущий.
    const notHost = await players[1]!.cmd({ type: 'start' })
    assert.equal(notHost.code, 'bad_request')
  })

  it('игрок возвращается по секрету, чужой секрет не подходит', async () => {
    const f = await fixture()
    const { accessToken } = await signIn(f.ctx)
    const { code } = await createGame(f, accessToken)
    const first = await Client.open(f.url, { type: 'join', code, name: 'Аня' })
    const welcome = await first.wait((m) => m.type === 'welcome')

    const back = await Client.open(f.url, { type: 'resume', code, playerId: welcome.playerId, secret: welcome.secret })
    await back.wait((m) => m.type === 'welcome' && m.playerId === welcome.playerId)
    assert.equal(await first.closedWith(), ShelterClose.replaced)

    const thief = await Client.open(f.url, { type: 'resume', code, playerId: welcome.playerId, secret: 'x'.repeat(32) })
    assert.equal(await thief.closedWith(), ShelterClose.unauthorized)
  })

  it('чужой ведущий и неверный код не входят', async () => {
    const f = await fixture()
    const { accessToken } = await signIn(f.ctx)
    const { code } = await createGame(f, accessToken)
    const other = await signIn(f.ctx, { id: 2002, is_bot: false, first_name: 'Лис', username: 'fox' })

    const intruder = await Client.open(f.url, { type: 'host', code, token: other.accessToken })
    assert.equal(await intruder.closedWith(), ShelterClose.unauthorized)
    const lost = await Client.open(f.url, { type: 'join', code: 'ZZZZZ', name: 'Аня' })
    assert.equal(await lost.closedWith(), ShelterClose.notFound)
  })

  it('удалённый ведущим игрок отключается', async () => {
    const f = await fixture()
    const { accessToken } = await signIn(f.ctx)
    const { code } = await createGame(f, accessToken)
    const host = await Client.open(f.url, { type: 'host', code, token: accessToken })
    const player = await Client.open(f.url, { type: 'join', code, name: 'Аня' })
    const { playerId } = await player.wait((m) => m.type === 'welcome')
    await host.state((v) => v.players.length === 1)
    await host.cmd({ type: 'kick', playerId })
    assert.equal(await player.closedWith(), ShelterClose.kicked)
    await host.state((v) => v.players.length === 0)
  })

  it('после перезапуска сервера игра поднимается из хранилища', async () => {
    const store = new MemoryShelterStore()
    const first = await fixture(store)
    const { accessToken } = await signIn(first.ctx)
    const { code } = await createGame(first, accessToken)
    const player = await Client.open(first.url, { type: 'join', code, name: 'Аня' })
    const welcome = await player.wait((m) => m.type === 'welcome')
    await new Promise((resolve) => setTimeout(resolve, 20))

    const second = await fixture(store)
    const back = await Client.open(second.url, { type: 'resume', code, playerId: welcome.playerId, secret: welcome.secret })
    const view = await back.state()
    assert.equal(view.me.name, 'Аня')
  })

  it('список незаконченных игр ведущего', async () => {
    const f = await fixture()
    const { accessToken } = await signIn(f.ctx)
    const { code } = await createGame(f, accessToken)
    const response = await f.app.request('/api/mafboard/v1/shelter/games', {
      headers: { authorization: `Bearer ${accessToken}`, 'x-real-ip': '10.0.0.1' },
    })
    const body = (await response.json()) as { games: { code: string }[] }
    assert.deepEqual(body.games.map((g) => g.code), [code])
  })
})
