import { randomBytes, randomInt } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import { DESKTOP_PLATFORMS } from '../config.js'
import { ipKey, type DepsResolver, type MafboardDeps } from '../router.js'
import { sha256, verifyAccessToken } from '../tokens.js'
import { botIds, botsAct, startDemo } from './demo.js'
import { epilogueKey, writeEpilogue, type EpilogueStory } from './epilogue.js'
import { NarrationCache, narrationTag } from './narration.js'
import { applyHost, applyPlayer, createGame, joinPlayer, type HostCommand, type PlayerCommand } from './engine.js'
import {
  CODE_ALPHABET, commandEnvelopeSchema, helloSchema, hostCommandSchema, playerCommandSchema, ShelterClose, type Hello,
} from './protocol.js'
import type { ShelterStore } from './store.js'
import { ShelterError, type DeckId, type ShelterGame } from './types.js'
import { hostView, playerView } from './views.js'

// ─────────────────────────────────────────────────────────────────────────────
// Комнаты «Убежища». Игра — в памяти процесса, снимок после каждого хода — в хранилище
// (Redis): после перезапуска API комната поднимается при первом подключении. Ведущий
// входит токеном MafBoard (только с телефона), игрок — по имени, а возвращается по
// секрету, который хранит его браузер. Экземпляр API один; при нескольких нужен Redis pub/sub.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_FRAME_BYTES = 8 * 1024
const AUTH_TIMEOUT_MS = 10_000
/** Задержка ответа ботов в демо-игре. */
const BOT_DELAY_MS = 900
const PING_EVERY_MS = 25_000
const CMDS_PER_SEC = 10
const CONNECT_LIMIT = { count: 120, windowSec: 600 }
const JOIN_LIMIT = { count: 40, windowSec: 600 }
/** Пустая комната выгружается из памяти через 30 минут — снимок остаётся в хранилище. */
const IDLE_UNLOAD_MS = 30 * 60_000

interface Conn {
  socket: WebSocket
  role: 'host' | 'player'
  playerId: string | null
  alive: boolean
  windowStartedAt: number
  inWindow: number
}

interface Room {
  game: ShelterGame
  conns: Set<Conn>
  saving: Promise<void>
  idleSince: number | null
}

export interface ShelterHubOptions {
  now?: () => number
  random?: () => number
  /** Кто пишет итог партии (в тестах — заглушка вместо модели). */
  writeEpilogue?: (game: ShelterGame) => Promise<EpilogueStory | null>
  /** Кто озвучивает итог (в тестах — заглушка вместо Polza). */
  synthesizeNarration?: (story: EpilogueStory) => Promise<Buffer | null>
}

export class ShelterHub {
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false })
  private readonly rooms = new Map<string, Room>()
  private readonly loading = new Map<string, Promise<Room | null>>()
  private readonly timer: NodeJS.Timeout
  private readonly now: () => number
  private readonly random: () => number
  private readonly epilogueWriter: (game: ShelterGame) => Promise<EpilogueStory | null>
  /** Итоги, которые модель пишет прямо сейчас: «код:ключ». */
  private readonly writing = new Set<string>()
  /** Озвучка готовых итогов для ведущего. */
  private readonly narration: NarrationCache

  constructor(
    private readonly resolveDeps: DepsResolver,
    private readonly store: ShelterStore,
    options: ShelterHubOptions = {},
  ) {
    this.now = options.now ?? Date.now
    this.random = options.random ?? Math.random
    this.epilogueWriter = options.writeEpilogue ?? ((game) => writeEpilogue(game))
    this.narration = new NarrationCache(options.synthesizeNarration)
    this.timer = setInterval(() => this.sweep(), PING_EVERY_MS)
    this.timer.unref()
  }

  // ─── Создание игры (REST) ────────────────────────────────────────────────

  async create(hostUserId: string, deckId: DeckId, demo = false): Promise<ShelterGame> {
    let code = ''
    for (let attempt = 0; attempt < 20 && !code; attempt += 1) {
      const candidate = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
      if (!this.rooms.has(candidate) && !(await this.store.load(candidate))) code = candidate
    }
    if (!code) throw new Error('не удалось подобрать код игры')
    const fresh = createGame({ code, hostUserId, deckId, now: this.now(), random: this.random })
    const seat = { id: randomBytes(9).toString('base64url'), secret: randomBytes(24).toString('base64url') }
    const game = demo ? botsAct(startDemo(fresh, seat, this.now(), this.random), this.now(), this.random) : fresh
    this.rooms.set(code, { game, conns: new Set(), saving: Promise.resolve(), idleSince: this.now() })
    await this.store.save(game)
    return game
  }

  /** Незаконченные игры ведущего, свежие первыми. */
  async activeOf(hostUserId: string): Promise<ShelterGame[]> {
    const codes = await this.store.codesOf(hostUserId)
    const games = await Promise.all(codes.map((code) => this.room(code).then((room) => room?.game ?? null)))
    return games.filter((game): game is ShelterGame => game !== null && game.hostUserId === hostUserId && game.phase !== 'final')
  }

  // ─── WebSocket ───────────────────────────────────────────────────────────

  async accept(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const deps = this.resolveDeps()
    if ('error' in deps) return reject(socket, 503)
    const ip = requestIp(request)
    const allowed = await deps.limiter.hit(`mb:shelter:ws:${ipKey(ip)}`, CONNECT_LIMIT.count, CONNECT_LIMIT.windowSec)
    if (!allowed) return reject(socket, 429)
    this.server.handleUpgrade(request, socket, head, (ws) => this.awaitHello(ws, deps, ip))
  }

  private awaitHello(socket: WebSocket, deps: MafboardDeps, ip: string): void {
    socket.on('error', () => socket.terminate())
    const timer = setTimeout(() => socket.close(ShelterClose.unauthorized, 'hello timeout'), AUTH_TIMEOUT_MS)
    socket.once('close', () => clearTimeout(timer))
    socket.once('message', (data, isBinary) => {
      clearTimeout(timer)
      const early = () => socket.close(ShelterClose.badRequest, 'wait for welcome')
      socket.on('message', early)
      void this.hello(socket, deps, ip, data, isBinary)
        .then((entry) => {
          socket.off('message', early)
          if (entry && socket.readyState === WebSocket.OPEN) this.attach(entry.room, entry.conn)
        })
        .catch((error: unknown) => {
          console.error('[mafboard] убежище: ошибка входа', error instanceof Error ? error.message : 'неизвестная ошибка')
          socket.close(1011, 'internal error')
        })
    })
  }

  private async hello(socket: WebSocket, deps: MafboardDeps, ip: string, data: RawData, isBinary: boolean): Promise<{ room: Room; conn: Conn } | null> {
    const refuse = (code: number, reason: string, message?: string) => {
      if (message) send(socket, { type: 'error', code: reason, message })
      socket.close(code, reason)
      return null
    }
    if (isBinary) return refuse(ShelterClose.badRequest, 'text only')
    const parsed = helloSchema.safeParse(parseJson(data))
    if (!parsed.success) return refuse(ShelterClose.badRequest, 'bad hello')
    const hello: Hello = parsed.data
    const room = await this.room(hello.code)
    if (!room) return refuse(ShelterClose.notFound, 'no_game', 'Игра не найдена — проверьте код')
    const base = { socket, alive: true, windowStartedAt: this.now(), inWindow: 0 }

    if (hello.type === 'host') {
      const userId = await hostUser(deps, hello.token)
      if (!userId || userId !== room.game.hostUserId) return refuse(ShelterClose.unauthorized, 'unauthorized', 'Это не ваша игра')
      send(socket, { type: 'welcome', role: 'host' })
      return { room, conn: { ...base, role: 'host', playerId: null } }
    }

    if (hello.type === 'resume') {
      const player = room.game.players.find((p) => p.id === hello.playerId)
      if (!player || player.secretHash !== sha256(hello.secret)) return refuse(ShelterClose.unauthorized, 'unknown_player', 'Вас нет в этой игре')
      send(socket, { type: 'welcome', role: 'player', playerId: player.id })
      return { room, conn: { ...base, role: 'player', playerId: player.id } }
    }

    if (!(await deps.limiter.hit(`mb:shelter:join:${ipKey(ip)}`, JOIN_LIMIT.count, JOIN_LIMIT.windowSec))) {
      return refuse(ShelterClose.tooFast, 'too_fast', 'Слишком много попыток — подождите')
    }
    const playerId = randomBytes(9).toString('base64url')
    const secret = randomBytes(24).toString('base64url')
    try {
      this.commit(room, joinPlayer(room.game, { id: playerId, name: hello.name, secretHash: sha256(secret), now: this.now() }))
    } catch (error) {
      if (error instanceof ShelterError) return refuse(ShelterClose.badRequest, error.code, error.message)
      throw error
    }
    send(socket, { type: 'welcome', role: 'player', playerId, secret })
    return { room, conn: { ...base, role: 'player', playerId } }
  }

  private attach(room: Room, conn: Conn): void {
    // Один телефон на игрока: новое соединение заменяет старое (например, после смены сети).
    if (conn.playerId) {
      for (const other of room.conns) {
        if (other.playerId === conn.playerId) {
          room.conns.delete(other)
          other.socket.close(ShelterClose.replaced, 'replaced')
        }
      }
    }
    room.conns.add(conn)
    room.idleSince = null
    conn.socket.on('pong', () => {
      conn.alive = true
    })
    conn.socket.on('message', (data, isBinary) => this.onMessage(room, conn, data, isBinary))
    conn.socket.on('close', () => {
      if (!room.conns.delete(conn)) return
      if (!room.conns.size) room.idleSince = this.now()
      this.broadcast(room)
    })
    this.broadcast(room)
  }

  private onMessage(room: Room, conn: Conn, data: RawData, isBinary: boolean): void {
    const now = this.now()
    if (now - conn.windowStartedAt >= 1000) {
      conn.windowStartedAt = now
      conn.inWindow = 0
    }
    conn.inWindow += 1
    if (conn.inWindow > CMDS_PER_SEC) return void conn.socket.close(ShelterClose.tooFast, 'too many commands')
    if (isBinary) return void conn.socket.close(ShelterClose.badRequest, 'text only')
    const raw = parseJson(data)
    if (raw && typeof raw === 'object' && (raw as { type?: unknown }).type === 'ping') return send(conn.socket, { type: 'pong' })
    const envelope = commandEnvelopeSchema.safeParse(raw)
    if (!envelope.success) return send(conn.socket, { type: 'error', code: 'bad_request', message: 'Непонятная команда' })
    const id = envelope.data.id
    try {
      if (conn.role === 'host') {
        const cmd = hostCommandSchema.safeParse(envelope.data.cmd)
        if (!cmd.success) return send(conn.socket, { type: 'error', id, code: 'bad_request', message: 'Непонятная команда' })
        this.hostCommand(room, cmd.data as HostCommand)
      } else {
        const cmd = playerCommandSchema.safeParse(envelope.data.cmd)
        if (!cmd.success) return send(conn.socket, { type: 'error', id, code: 'bad_request', message: 'Непонятная команда' })
        this.commit(room, applyPlayer(room.game, conn.playerId!, cmd.data as PlayerCommand, now))
      }
      this.wakeBots(room)
      send(conn.socket, { type: 'ack', id })
    } catch (error) {
      if (!(error instanceof ShelterError)) {
        console.error('[mafboard] убежище: команда упала', error instanceof Error ? error.message : 'неизвестная ошибка')
        return send(conn.socket, { type: 'error', id, code: 'internal', message: 'Что-то пошло не так' })
      }
      send(conn.socket, { type: 'error', id, code: error.code, message: error.message })
    }
  }

  private hostCommand(room: Room, command: HostCommand): void {
    const kickedId = command.type === 'kick' ? command.playerId : null
    this.commit(room, applyHost(room.game, command, this.now(), this.random))
    if (!kickedId) return
    for (const conn of [...room.conns]) {
      if (conn.playerId !== kickedId) continue
      room.conns.delete(conn)
      send(conn.socket, { type: 'error', code: 'kicked', message: 'Ведущий убрал вас из игры' })
      conn.socket.close(ShelterClose.kicked, 'kicked')
    }
  }

  /** В демо-игре боты отвечают с небольшой задержкой — как живые игроки. */
  private wakeBots(room: Room): void {
    if (!room.game.demo) return
    const version = room.game.version
    setTimeout(() => {
      if (room.game.version !== version) return
      try {
        this.commit(room, botsAct(room.game, this.now(), this.random))
      } catch (error) {
        console.error('[mafboard] убежище: боты демо не сходили', error instanceof Error ? error.message : error)
      }
    }, BOT_DELAY_MS).unref()
  }

  /** Новая версия игры: разослать всем и сохранить снимок (сохранения идут по очереди). */
  private commit(room: Room, game: ShelterGame): void {
    if (game === room.game) return
    room.game = game
    room.saving = room.saving
      .then(() => this.store.save(game))
      .catch((error: unknown) => console.error('[mafboard] убежище: снимок не сохранён', error instanceof Error ? error.message : error))
    this.broadcast(room)
    this.ensureEpilogue(room)
  }

  /**
   * Итог партии: в финале модель пишет рассказ о выживших. Ключ — состав убежища:
   * вернули игрока или переиграли финал — итог пишется заново, ушли из финала — убирается.
   */
  private ensureEpilogue(room: Room): void {
    const game = room.game
    if (game.phase !== 'final') {
      if (game.epilogue) this.commit(room, this.bump({ ...game, epilogue: null }))
      return
    }
    const key = epilogueKey(game)
    const job = `${game.code}:${key}`
    if (this.writing.has(job)) return
    if (game.epilogue && game.epilogue.key === key && game.epilogue.status !== 'writing') return
    this.writing.add(job)
    if (game.epilogue?.status !== 'writing' || game.epilogue.key !== key) {
      this.commit(room, this.bump({ ...game, epilogue: { status: 'writing', key } }))
    }
    this.epilogueWriter(game)
      .catch((error: unknown) => {
        console.error('[mafboard] убежище: итог упал', error instanceof Error ? error.message : error)
        return null
      })
      .then((story) => {
        this.writing.delete(job)
        const current = room.game
        if (current.phase !== 'final' || epilogueKey(current) !== key || current.epilogue?.status !== 'writing') return
        this.commit(room, this.bump({ ...current, epilogue: story ? { status: 'ready', key, ...story } : { status: 'failed', key } }))
        // Озвучку готовим сразу: к нажатию «Слушать» файл уже будет.
        if (story) void this.narration.get(narrationTag(story), story)
      })
  }

  /** Озвучка итога по метке из адреса; null — итог другой или не озвучился. */
  async narrationOf(code: string, tag: string): Promise<Buffer | null> {
    const room = await this.room(code.toUpperCase())
    const e = room?.game.epilogue
    if (!room || room.game.phase !== 'final' || e?.status !== 'ready' || narrationTag(e) !== tag) return null
    return this.narration.get(tag, e)
  }

  private bump(game: ShelterGame): ShelterGame {
    return { ...game, version: game.version + 1, updatedAt: this.now() }
  }

  private broadcast(room: Room): void {
    const online = new Set<string>()
    for (const conn of room.conns) if (conn.playerId) online.add(conn.playerId)
    for (const id of botIds(room.game)) online.add(id)
    const hostOnline = [...room.conns].some((conn) => conn.role === 'host')
    for (const conn of room.conns) {
      if (conn.role === 'host') send(conn.socket, { type: 'state', view: hostView(room.game, online) })
      else if (conn.playerId && room.game.players.some((p) => p.id === conn.playerId)) {
        send(conn.socket, { type: 'state', view: { ...playerView(room.game, conn.playerId, online), hostOnline } })
      }
    }
  }

  private async room(code: string): Promise<Room | null> {
    const ready = this.rooms.get(code)
    if (ready) return ready
    const pending = this.loading.get(code)
    if (pending) return pending
    const load = this.store
      .load(code)
      .then((game) => {
        if (!game) return null
        const room: Room = this.rooms.get(code) ?? { game, conns: new Set(), saving: Promise.resolve(), idleSince: this.now() }
        this.rooms.set(code, room)
        this.ensureEpilogue(room)
        return room
      })
      .finally(() => this.loading.delete(code))
    this.loading.set(code, load)
    return load
  }

  private sweep(): void {
    const now = this.now()
    for (const [code, room] of this.rooms) {
      for (const conn of room.conns) {
        if (!conn.alive) {
          conn.socket.terminate()
          continue
        }
        conn.alive = false
        conn.socket.ping()
      }
      if (!room.conns.size && room.idleSince !== null && now - room.idleSince > IDLE_UNLOAD_MS) this.rooms.delete(code)
    }
  }

  close(): void {
    clearInterval(this.timer)
    for (const client of this.server.clients) client.close(1001, 'server stopping')
    this.server.close()
  }
}

/** Ведущий — вошедший пользователь MafBoard с телефона (ноутбуку студии игра недоступна). */
async function hostUser(deps: MafboardDeps, token: string): Promise<string | null> {
  const claims = await verifyAccessToken(token, deps.config)
  const session = claims ? await deps.repo.sessionById(claims.sessionId) : null
  if (!session || session.revokedAt || session.userId !== claims?.userId) return null
  if (session.platform != null && DESKTOP_PLATFORMS.has(session.platform)) return null
  return session.userId
}

function parseJson(data: RawData): unknown {
  try {
    const text = Array.isArray(data) ? Buffer.concat(data).toString('utf8') : Buffer.from(data as ArrayBuffer).toString('utf8')
    return JSON.parse(text)
  } catch {
    return null
  }
}

function send(socket: WebSocket, message: object): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

function reject(socket: Duplex, status: 429 | 503): void {
  const reason = status === 429 ? 'Too Many Requests' : 'Service Unavailable'
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

function requestIp(request: IncomingMessage): string {
  const realIp = request.headers['x-real-ip']
  if (typeof realIp === 'string' && realIp) return realIp
  const forwarded = request.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',').pop()?.trim() || 'unknown'
  return request.socket.remoteAddress ?? 'unknown'
}
