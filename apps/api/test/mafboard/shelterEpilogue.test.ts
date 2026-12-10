import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { startDemo } from '../../src/modules/mafboard/shelter/demo.js'
import { applyHost, createGame, type HostCommand, type Random } from '../../src/modules/mafboard/shelter/engine.js'
import {
  epilogueFacts, epilogueKey, linkPeople, parseEpilogue, writeEpilogue, type EpilogueStory, type FetchLike,
} from '../../src/modules/mafboard/shelter/epilogue.js'
import { ShelterHub } from '../../src/modules/mafboard/shelter/hub.js'
import { MemoryShelterStore } from '../../src/modules/mafboard/shelter/store.js'
import type { ShelterGame } from '../../src/modules/mafboard/shelter/types.js'
import { hostView } from '../../src/modules/mafboard/shelter/views.js'

function seeded(seed = 7): Random {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const NOW = 3_000_000
const seat = { id: 'guestSeat01', secret: 'demo-secret-demo-secret-demo-secret' }

const STORY: EpilogueStory = {
  outcome: 'partial',
  headline: 'Выжили не все',
  verdict: 'Еды хватило, врача не было.',
  story: ['Первые дни прошли спокойно.', 'К концу срока вышли трое.'],
  people: [{ name: 'Аня', fate: 'survived', role: 'Чинила генератор', story: 'Аня держала свет все три года.' }],
}

function finished(): ShelterGame {
  const random = seeded()
  const game = startDemo(createGame({ code: 'EPILO', hostUserId: 'host-1', deckId: 'standard', now: NOW, random }), seat, NOW, random)
  return applyHost(game, { type: 'finish' }, NOW, random)
}

const answer = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { 'content-type': 'application/json' } })

describe('«Убежище»: итог партии', () => {
  it('факты: катастрофа, убежище, выжившие с картами и оставшиеся снаружи', () => {
    const game = finished()
    const facts = epilogueFacts(game)
    assert.match(facts, /^КАТАСТРОФА: /)
    assert.match(facts, /Срок в убежище: /)
    const inside = game.players.filter((p) => p.status === 'alive')
    assert.ok(inside.length > 0)
    for (const p of inside) assert.ok(facts.includes(p.name), p.name)
    assert.match(facts, /Профессия: /)
    assert.match(facts, /ОСТАЛИСЬ СНАРУЖИ/)
  })

  it('ключ одинаков для одной партии и меняется с составом убежища', () => {
    const game = finished()
    assert.equal(epilogueKey(game), epilogueKey(finished()))
    const [first, ...rest] = game.players
    const fewer = { ...game, players: [{ ...first!, status: 'exiled' as const }, ...rest] }
    assert.notEqual(epilogueKey(game), epilogueKey(fewer))
  })

  it('истории привязываются к игрокам по имени без учёта регистра', () => {
    const game = finished()
    const [first] = game.players
    const linked = linkPeople({ ...STORY, people: [{ name: ` ${first!.name.toUpperCase()} `, fate: 'outside', role: '', story: 'Ушёл в лес.' }] }, game)
    assert.equal(linked.people[0]!.playerId, first!.id)
    assert.equal(linked.people[0]!.name, first!.name)
  })

  it('разбирает JSON в обёртке и отбрасывает мусор', () => {
    assert.deepEqual(parseEpilogue('```json\n' + JSON.stringify(STORY) + '\n```'), STORY)
    assert.equal(parseEpilogue('не знаю'), null)
    assert.equal(parseEpilogue(JSON.stringify({ ...STORY, outcome: 'maybe' })), null)
  })

  it('пишет итог с ключом Tai и повторяет запрос, если ответ не разобран', async () => {
    const bodies: string[] = []
    const replies = [answer('ерунда'), answer(JSON.stringify(STORY))]
    const fake: FetchLike = async (_url, init) => {
      bodies.push(String(init.body))
      assert.equal((init.headers as Record<string, string>)['Authorization'], 'Bearer tai-key')
      return replies.shift()!
    }
    const game = finished()
    const story = await writeEpilogue(game, fake, async () => 'tai-key')
    assert.deepEqual(story, linkPeople(STORY, game))
    assert.ok(story!.people[0]!.playerId)
    assert.equal(bodies.length, 2)
    assert.match(JSON.parse(bodies[0]!).messages[1].content, /КАТАСТРОФА/)
  })

  it('без ключа итога нет, модель не вызывается', async () => {
    let called = false
    const fake: FetchLike = async () => {
      called = true
      return answer('{}')
    }
    const story = await writeEpilogue(finished(), fake, async () => {
      throw new Error('Ключ ИИ не настроен')
    })
    assert.equal(story, null)
    assert.equal(called, false)
  })
})

describe('«Убежище»: итог в комнате', () => {
  type HubInternals = { rooms: Map<string, { game: ShelterGame }>; hostCommand: (room: unknown, cmd: HostCommand) => void }

  async function setup(writer: (game: ShelterGame) => Promise<EpilogueStory | null>) {
    const hub = new ShelterHub(() => {
      throw new Error('не нужно')
    }, new MemoryShelterStore(), { now: () => NOW, random: seeded(3), writeEpilogue: writer })
    const game = await hub.create('host-1', 'standard', true)
    const inner = hub as unknown as HubInternals
    const room = inner.rooms.get(game.code)!
    return { hub, room, command: (cmd: HostCommand) => inner.hostCommand(room, cmd) }
  }

  const tick = () => new Promise((resolve) => setImmediate(resolve))

  it('после финала итог пишется и становится готовым', async () => {
    let release!: (story: EpilogueStory) => void
    const { hub, room, command } = await setup(() => new Promise((resolve) => (release = resolve)))
    command({ type: 'finish' })
    assert.equal(room.game.epilogue?.status, 'writing')
    assert.deepEqual(hostView(room.game, new Set()).epilogue, { status: 'writing' })
    release(STORY)
    await tick()
    assert.equal(room.game.epilogue?.status, 'ready')
    assert.deepEqual(hostView(room.game, new Set()).epilogue, { status: 'ready', ...STORY })
    hub.close()
  })

  it('модель не справилась — «не получилось», ведущий просит переписать', async () => {
    const results: (EpilogueStory | null)[] = [null, STORY]
    let calls = 0
    const { hub, room, command } = await setup(async () => {
      calls += 1
      return results.shift() ?? null
    })
    command({ type: 'finish' })
    await tick()
    assert.equal(room.game.epilogue?.status, 'failed')
    command({ type: 'rewriteEpilogue' })
    await tick()
    assert.equal(room.game.epilogue?.status, 'ready')
    assert.equal(calls, 2)
    hub.close()
  })

  it('вернули игрока из финала — итог убирается', async () => {
    const { hub, room, command } = await setup(async () => STORY)
    command({ type: 'startVoting' } as HostCommand)
    const victim = room.game.players.find((p) => p.status === 'alive')!
    command({ type: 'exile', playerId: victim.id })
    command({ type: 'finish' })
    await tick()
    assert.equal(room.game.epilogue?.status, 'ready')
    command({ type: 'restore', playerId: victim.id })
    assert.notEqual(room.game.phase, 'final')
    assert.equal(room.game.epilogue, null)
    hub.close()
  })

  it('переписать итог можно только в финале', async () => {
    const { hub, command } = await setup(async () => STORY)
    assert.throws(() => command({ type: 'rewriteEpilogue' }), /после финала/)
    hub.close()
  })
})
