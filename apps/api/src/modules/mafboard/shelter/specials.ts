import type { Trait } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Особые условия: что выбирает игрок, разыгрывая карту, и что сервер делает, когда
// ведущий подтвердит. Ключ — текст действия карты (он уникален в колоде).
// Социальные карты («Допрос», «Кляп») сервер не исполняет — их показывают всем,
// а сыграть сцену помогает ведущий. Карты без записи в таблице — так же.
// ─────────────────────────────────────────────────────────────────────────────

/** Кого выбирает игрок. anyPlayer — любой в игре, включая себя. */
export type Pick = 'none' | 'player' | 'anyPlayer' | 'players2' | 'players3' | 'exiled' | 'shelter'
/** Какую категорию называет игрок (если карта требует). */
export type ChooseKind = 'any' | 'ownClosed' | 'ownOpen' | 'targetClosed' | 'targetOpen'
/** На кого действует шаг. target — первый выбранный, targets — все выбранные. */
export type Who = 'self' | 'target' | 'targets' | 'all' | 'others' | 'left' | 'right' | 'women' | 'men' | 'random' | 'lastExiled'
/** Сколько длится эффект: раунд, следующий раунд, два раунда, одно голосование, до конца игры. */
export type Until = 'round' | 'nextRound' | 'twoRounds' | 'voting' | 'game'
export type KindRef = Trait | 'chosen'

export type ModKind =
  | 'weight' // голос считается за factor
  | 'against' // +n голосов против
  | 'immune' // против него не голосуют
  | 'noVote' // не голосует
  | 'proxy' // голосует так же, как тот, кто сыграл
  | 'pact' // не голосуют друг против друга
  | 'follow' // если изгонят первого — уходит и второй
  | 'ghost' // изгнанный голосует
  | 'ghostAfterExile' // после изгнания голосует ещё раунд
  | 'blockSpecials' // не играет особые условия
  | 'shield' // особые условия на него не действуют
  | 'protectCard' // на эту карту не влияют
  | 'tieBreak' // решает при ничьей
  | 'extraExile' // в раунде изгоняют на одного больше
  | 'noExile' // в раунде не изгоняют
  | 'leastVotes' // изгоняют того, у кого меньше всех голосов
  | 'secondPlace' // изгоняют второго по голосам
  | 'redirect' // голоса против него уходят соседу слева
  | 'spyVote' // видит, за кого голосует цель
  | 'couple' // пара (решения — у ведущего)
  | 'mark' // чёрная метка

export interface ModSpec {
  mod: ModKind
  who: Who
  until: Until
  factor?: number
  n?: number
  /** Для парных эффектов: второй участник (по умолчанию — тот, кто сыграл). */
  other?: Who
  kind?: KindRef
}

export type Op =
  | { op: 'swap'; kinds: KindRef[]; with?: 'target' | 'left' | 'right' | 'neighbours' }
  | { op: 'swapRandomClosed'; count: number }
  | { op: 'take'; kind: Trait; from: 'target' }
  | { op: 'give'; kind: Trait }
  | { op: 'discard'; who: Who; kind: Trait }
  | { op: 'copy'; kind: Trait; from: 'self' | 'target'; to: Who }
  | { op: 'rotate'; kind: KindRef; dir: 'left' | 'right' | 'opposite'; among?: 'targets' }
  | { op: 'shuffle'; kind: Trait; onlyOpen?: boolean }
  | { op: 'reveal'; who: Who; kinds: KindRef[] }
  | { op: 'revealAll'; who: Who }
  | { op: 'freeReveal'; who: Who; count?: number }
  | { op: 'hide'; who: Who; kinds: KindRef[] }
  | { op: 'suspend'; who: Who; keep?: Trait }
  | { op: 'peek'; who: Who; kinds: KindRef[] | 'all' | 'closed' | 'randomClosed' }
  | { op: 'peekShelter' }
  | { op: 'redraw'; who: Who; kinds: KindRef[] }
  | { op: 'extraCard'; kind: Trait }
  | { op: 'setText'; who: Who; kind: Trait; text: string }
  | { op: 'age'; who: Who; delta: number }
  | { op: 'mod'; spec: ModSpec }
  | { op: 'unlink'; who: Who | 'everyone' }
  | { op: 'seats'; delta: number }
  | { op: 'revealShelter' }
  | { op: 'addShelter'; text: string }
  | { op: 'shelterItem'; state: 'broken' | 'destroyed' | 'fixed' }
  | { op: 'catastrophe' }
  | { op: 'restore'; who: 'target' | 'lastExiled' }
  | { op: 'exile'; who: 'self' | 'target' }
  | { op: 'cancelExile' }
  | { op: 'voteNow' }
  | { op: 'revote' }
  | { op: 'timer'; seconds: number; label: string }
  | { op: 'cancel'; scope: 'last' | 'againstMe' | 'round' }

export interface SpecialSpec {
  pick: Pick
  chooseKind?: ChooseKind
  ops: Op[]
  /** Когда карту можно сыграть. */
  when?: 'round1' | 'beforeVote'
}

// ─── Короткие конструкторы ──────────────────────────────────────────────────

const say: SpecialSpec = { pick: 'none', ops: [] }
const sayTo: SpecialSpec = { pick: 'player', ops: [] }
const sayTo2: SpecialSpec = { pick: 'players2', ops: [] }
const at = (pick: Pick, ...ops: Op[]): SpecialSpec => ({ pick, ops })
const self = (...ops: Op[]): SpecialSpec => ({ pick: 'none', ops })
const mod = (m: ModKind, who: Who, until: Until, extra: Partial<ModSpec> = {}): Op => ({ op: 'mod', spec: { mod: m, who, until, ...extra } })
const swap = (...kinds: Trait[]): SpecialSpec => at('player', { op: 'swap', kinds })
const take = (kind: Trait): SpecialSpec => at('player', { op: 'take', kind, from: 'target' })
const reveal = (who: Who, ...kinds: KindRef[]): Op => ({ op: 'reveal', who, kinds })
const free = (who: Who, count = 1): Op => ({ op: 'freeReveal', who, count })
const peek = (who: Who, kinds: KindRef[] | 'all' | 'closed' | 'randomClosed'): Op => ({ op: 'peek', who, kinds })
const redraw = (who: Who, ...kinds: KindRef[]): Op => ({ op: 'redraw', who, kinds })
const heal = (who: Who, text = 'Здоров'): Op => ({ op: 'setText', who, kind: 'HEALTH', text })
const weight = (who: Who, factor: number, until: Until = 'round'): Op => mod('weight', who, until, { factor })
const against = (who: Who, n: number, until: Until = 'round'): Op => mod('against', who, until, { n })
const immune = (who: Who, until: Until = 'round'): Op => mod('immune', who, until)
const noVote = (who: Who, until: Until = 'round'): Op => mod('noVote', who, until)
const withKind = (spec: SpecialSpec, chooseKind: ChooseKind): SpecialSpec => ({ ...spec, chooseKind })

// ─── Таблица ────────────────────────────────────────────────────────────────

const SPECS: Record<string, SpecialSpec> = {
  // Стандарт
  'В этом раунде у каждого только 20 секунд на речь.': say,
  'Задай игроку 3 вопроса, он отвечает только честно.': sayTo,
  'В убежище появилось ружьё и 20 патронов.': self({ op: 'addShelter', text: 'Ружьё и 20 патронов' }),
  'Выбранный игрок закрывает одну открытую карту, её больше не учитывают.': withKind(at('player', { op: 'hide', who: 'target', kinds: ['chosen'] }), 'targetOpen'),
  'В этом раунде изгоняют двоих.': self(mod('extraExile', 'self', 'round')),
  'Все закрывают по одной открытой карте на раунд.': self({ op: 'suspend', who: 'all' }),
  'Замени здоровье любого игрока на «Абсолютно здоров».': at('anyPlayer', heal('target', 'Абсолютно здоров')),
  'Повторите прошлое голосование с теми же кандидатами.': self({ op: 'revote' }),
  'Вылечи свою болезнь.': self(heal('self')),
  'В этом раунде сразу голосование, без обсуждения.': self({ op: 'voteNow' }),
  'Убежищу −3 месяца еды.': say,
  'Тебе нужно в два раза меньше еды.': say,
  'Запрети обсуждать одну карту в этом раунде.': say,
  'Тайно посмотри факт любого игрока.': at('player', peek('target', ['FACT'])),
  'Отмени изгнание в этом раунде.': self({ op: 'cancelExile' }),
  'После изгнания ты голосуешь ещё один раунд.': self(mod('ghostAfterExile', 'self', 'game')),
  'Уничтожь один предмет убежища.': at('shelter', { op: 'shelterItem', state: 'destroyed' }),
  'Передай эту карту игроку — в финале он уходит при ничьей.': at('player', mod('mark', 'target', 'game')),
  'Замени свою профессию на верхнюю из колоды.': self(redraw('self', 'PROF')),
  'Все игроки прямо сейчас открывают по одной карте.': self(free('all')),
  'Обменяйся профессией с любым игроком.': swap('PROF'),
  'Разорви любой союз или пакт.': at('player', { op: 'unlink', who: 'target' }),
  'В этом раунде голосуют на бумажках.': say,
  'Игрок показывает тебе свою профессию.': at('player', peek('target', ['PROF'])),
  'У тебя +30 секунд на речь в каждом раунде до конца игры.': say,
  'Снаружи есть выжившие — в финале убежище получает +1 место.': self({ op: 'seats', delta: 1 }),
  'Выбранный игрок получает копию твоего хобби.': at('player', { op: 'copy', kind: 'HOBBY', from: 'self', to: 'target' }),
  'Выбранному игроку нужна двойная порция еды.': sayTo,
  'Перетяни любую свою закрытую карту.': withKind(self(redraw('self', 'chosen')), 'ownClosed'),
  'На одну твою карту нельзя повлиять до конца игры.': withKind(self(mod('protectCard', 'self', 'game', { kind: 'chosen' })), 'any'),
  'В убежище починен один сломанный предмет.': at('shelter', { op: 'shelterItem', state: 'fixed' }),
  'Обменяйся биологией с любым игроком.': swap('BIO'),
  'Выбранный игрок раскрывает свою худшую карту (по своему мнению).': at('player', free('target')),
  'Забери багаж игрока; он остаётся без багажа.': take('BAG'),
  'Раскрой одну скрытую карту убежища.': self({ op: 'revealShelter' }),
  'Твоя профессия становится такой же, как у выбранного игрока.': at('player', { op: 'copy', kind: 'PROF', from: 'target', to: 'self' }),
  'Ты решаешь, кто говорит первым, до конца игры.': say,
  'В убежище −1 место (только в первом раунде).': { ...self({ op: 'seats', delta: -1 }), when: 'round1' },
  'Замени своё здоровье на случайное из колоды.': self(redraw('self', 'HEALTH')),
  'Верни в игру изгнанного игрока (один раз за игру).': at('exiled', { op: 'restore', who: 'target' }),
  'Твоя болезнь передаётся соседям слева и справа.': self({ op: 'copy', kind: 'HEALTH', from: 'self', to: 'left' }, { op: 'copy', kind: 'HEALTH', from: 'self', to: 'right' }),
  'Замени карту катастрофы на новую.': self({ op: 'catastrophe' }),
  'Твоё хобби считается второй профессией.': say,
  'Эффект карты, сыгранной на тебя, применяется к сыгравшему.': say,
  'Выбранный игрок не может играть особые карты в этом раунде.': at('player', mod('blockSpecials', 'target', 'round')),
  'В этом раунде изгнанного выбирает монетка между двумя лидерами голосования.': say,
  'Узнай до голосования, за кого проголосует выбранный игрок.': at('player', mod('spyVote', 'self', 'round', { other: 'target' })),
  'Изгнанный в этом раунде говорит минуту и забирает с собой карту убежища.': say,
  'Отмени карту, сыгранную против тебя.': self({ op: 'cancel', scope: 'againstMe' }),
  'При изгнании раскрой любую карту любого игрока.': say,
  'Игрок честно отвечает «да/нет», правда ли его последнее заявление.': sayTo,
  'Выбранный игрок раскрывает карту или отдаёт багаж.': sayTo,
  'Отмени свадьбу или пакт между любыми игроками.': at('player', { op: 'unlink', who: 'target' }),
  'Возьми багаж изгнанного игрока себе.': at('exiled', { op: 'take', kind: 'BAG', from: 'target' }),
  'В этом раунде выбранный игрок получает +1 голос против себя.': at('player', against('target', 1)),
  'Придумай и прочитай факт о себе, его нельзя проверять.': say,
  'Верни себе карту, которую у тебя забрали.': say,
  'Если игрок солгал о своей карте — он раскрывает все карты.': sayTo,
  'Стань на 20 лет моложе.': self({ op: 'age', who: 'self', delta: -20 }),
  'Все игроки сбрасывают багаж и берут новый.': self(redraw('all', 'BAG')),
  'Тайно посмотри одну закрытую карту любого игрока.': withKind(at('player', peek('target', ['chosen'])), 'targetClosed'),
  'Объяви двух игроков парой — если изгонят одного, второй решает, уйти ли с ним.': at('players2', mod('couple', 'target', 'game', { other: 'targets' })),
  'Поменяйся порядком хода с любым игроком.': sayTo,
  'Скопируй эффект последней сыгранной особой карты.': say,
  'При изгнании передай свой багаж любому игроку.': say,
  'Отмени итог одного голосования — переголосуйте.': self({ op: 'revote' }),
  'Выбранный игрок пропускает голосование этого раунда.': at('player', noVote('target')),
  'Обменяйся багажом с любым игроком.': swap('BAG'),
  'Обменяйся с игроком слева картами одной категории (на твой выбор).': withKind(self({ op: 'swap', kinds: ['chosen'], with: 'left' }), 'any'),
  'Все передают хобби соседу справа.': self({ op: 'rotate', kind: 'HOBBY', dir: 'right' }),
  'Уйди сам вместо игрока, которого изгоняют.': self({ op: 'restore', who: 'lastExiled' }, { op: 'exile', who: 'self' }),
  'Назови, кого изгонят — если угадал, получаешь иммунитет на раунд.': sayTo,
  'Держи эту карту закрытой — в финале твой голос решающий.': say,
  'Если тебя изгнали, первый голосовавший против тебя раскрывает здоровье.': say,
  'При ничьей решаешь ты.': self(mod('tieBreak', 'self', 'round')),
  'Если тебя изгоняют, выбери игрока, который уйдёт с тобой.': at('player', mod('follow', 'self', 'game', { other: 'target' })),
  'Сломай любой предмет убежища.': at('shelter', { op: 'shelterItem', state: 'broken' }),
  'Отдай багаж игроку — в этом раунде он голосует как ты.': at('player', { op: 'give', kind: 'BAG' }, mod('proxy', 'target', 'round')),
  'Против тебя нельзя голосовать в этом раунде (сыграй до голосования).': { ...self(immune('self')), when: 'beforeVote' },
  'Обменяйся фактом с любым игроком.': swap('FACT'),
  'Выбранный игрок стареет на 30 лет.': at('player', { op: 'age', who: 'target', delta: 30 }),
  'Голоса против тебя в этом раунде уходят игроку слева.': self(mod('redirect', 'self', 'round')),
  'В убежище появилась аптечка.': self({ op: 'addShelter', text: 'Аптечка' }),
  'Раскрой свою профессию — её нельзя менять картами.': self(reveal('self', 'PROF'), mod('protectCard', 'self', 'game', { kind: 'PROF' })),
  'Все игроки перетягивают биологию.': self(redraw('all', 'BIO')),
  'Выбранный игрок молчит весь следующий круг обсуждения.': sayTo,
  'Тайно посмотри здоровье всех игроков.': self(peek('others', ['HEALTH'])),
  'На одном голосовании твой голос считается за два.': self(weight('self', 2, 'voting')),
  'В убежище +1 место.': self({ op: 'seats', delta: 1 }),
  'Перетяни свою карту биологии.': self(redraw('self', 'BIO')),
  'Перед голосованием все слушают тебя ещё минуту.': self({ op: 'timer', seconds: 60, label: 'Агитация' }),
  'Обменяйся здоровьем с любым игроком.': swap('HEALTH'),
  'Выбери союзника — вы не голосуете друг против друга до конца игры.': at('player', mod('pact', 'target', 'game')),
  'Защищай одного игрока — его изгоняют только вместе с тобой.': at('player', mod('follow', 'target', 'game', { other: 'self' })),
  'Убежищу +6 месяцев еды.': say,
  'Раскрой свою худшую карту и получи двойной голос в следующем раунде.': self(free('self'), weight('self', 2, 'nextRound')),
  'Раскрой все карты одного изгнанного игрока.': at('exiled', { op: 'revealAll', who: 'target' }),

  // 18+
  'Все меняются одной картой с соседом справа — категорию выбираешь ты.': withKind(self({ op: 'rotate', kind: 'chosen', dir: 'right' }), 'any'),
  'Все меняются фактами с соседом справа.': self({ op: 'rotate', kind: 'FACT', dir: 'right' }),
  'Выбранный игрок больше не может играть против тебя особые карты.': sayTo,
  'Твоё здоровье нельзя раскрыть или поменять картами.': self(mod('protectCard', 'self', 'game', { kind: 'HEALTH' })),
  'Возьми ещё одну карту багажа.': self({ op: 'extraCard', kind: 'BAG' }),
  'Тайно посмотри все карты одного игрока.': at('player', peek('target', 'all')),
  'Все перетягивают биологию.': self(redraw('all', 'BIO')),
  'Тайно передай записку одному игроку, вслух её читать нельзя.': sayTo,
  'Выбранный игрок получает +2 голоса против себя.': at('player', against('target', 2)),
  'Изгнанный игрок голосует в этом раунде.': at('exiled', mod('ghost', 'target', 'round')),
  'Все женщины раскрывают по карте.': self(free('women')),
  'Раскрой две свои карты — получи иммунитет на раунд.': self(free('self', 2), immune('self')),
  'Выбранный игрок выполняет одно твоё игровое требование.': sayTo,
  'Перетяни своё здоровье.': self(redraw('self', 'HEALTH')),
  'Тайно посмотри любую карту убежища.': self({ op: 'peekShelter' }),
  'Вылечи любую болезнь любого игрока.': at('anyPlayer', heal('target')),
  'Выбранный игрок молчит два круга.': sayTo,
  'Забери себе багаж любого игрока.': take('BAG'),
  'Отмени любую карту, сыгранную на тебя.': self({ op: 'cancel', scope: 'againstMe' }),
  'Выбранный игрок тайно показывает тебе одну закрытую карту.': at('player', peek('target', 'randomClosed')),
  'Раскрой карту — все хлопают, а у тебя двойной голос в следующем раунде.': self(free('self'), weight('self', 2, 'nextRound')),
  'Перетяни одну карту выбранного игрока.': withKind(at('player', redraw('target', 'chosen')), 'any'),
  'Ничего пикантного — просто иммунитет на раунд.': self(immune('self')),
  'Раскрой всем одну закрытую карту выбранного игрока.': withKind(at('player', reveal('target', 'chosen')), 'targetClosed'),
  'Объяви двух игроков парой — их изгоняют только вместе.': at('players2', mod('follow', 'target', 'game', { other: 'targets' })),
  'Тайно посмотри все закрытые карты выбранного игрока.': at('player', peek('target', 'closed')),
  'Выбранный игрок перетягивает здоровье.': at('player', redraw('target', 'HEALTH')),
  'Ты и двое выбранных неприкосновенны в этом раунде, но в следующем один из вас уходит.': at('players2', immune('self'), immune('targets')),
  'Игрок слева раскрывает карту, которую ты назовёшь.': withKind(self(reveal('left', 'chosen')), 'any'),
  'Прикуй себя к игроку — изгоняют только вдвоём.': at('player', mod('follow', 'self', 'game', { other: 'target' }), mod('follow', 'target', 'game', { other: 'self' })),
  'Последний голосовавший против тебя раскрывает факт.': say,
  'Верни себе карту, сброшенную в прошлом раунде.': say,
  'Отдай свой голос любому игроку — он голосует дважды.': at('player', weight('self', 0), weight('target', 2)),
  'Выбранный игрок до конца игры голосует как ты, но ты защищаешь его от изгнания.': at('player', mod('proxy', 'target', 'game')),
  'Все мужчины раскрывают по карте.': self(free('men')),
  'Задай любому игроку вопрос — ответ только правда.': sayTo,
  'Все голосуют против выбранного игрока, кроме тех, кто раскроет карту.': sayTo,
  'Выбранный игрок два раунда не голосует, но и против него не голосуют.': at('player', noVote('target', 'twoRounds'), immune('target', 'twoRounds')),
  'Выбранный игрок пропускает обсуждение.': sayTo,
  'Налей — выбранный игрок раскрывает карту.': at('player', free('target')),
  'Каждый говорит тебе комплимент, кто отказался — +1 голос против себя.': say,
  'Соберите все профессии, перемешайте и раздайте заново.': self({ op: 'shuffle', kind: 'PROF' }),
  'Выйди из своего союза без последствий.': self({ op: 'unlink', who: 'self' }),
  'Назначь двух игроков — они голосуют только вместе.': sayTo2,
  'Выбранный игрок раскрывает здоровье или получает +1 голос.': sayTo,
  'При изгнании твой союзник отдаёт тебе свой багаж.': say,
  'Выбери партнёра — в этом раунде вас можно изгнать только вдвоём.': at('player', mod('follow', 'self', 'round', { other: 'target' }), mod('follow', 'target', 'round', { other: 'self' })),
  'Кто солгал о своей карте — раскрывает все карты.': say,
  'Выбранный игрок молчит весь круг обсуждения.': sayTo,
  'Выбранный игрок говорит только «да» и «нет».': sayTo,
  'Ты и выбранный игрок неприкосновенны один раунд.': at('player', immune('self'), immune('target')),
  'Голос выбранного игрока не считается в этом раунде.': at('player', noVote('target')),
  'Два игрока на твой выбор раскрывают биологию.': at('players2', reveal('targets', 'BIO')),
  'Обменяйся двумя открытыми картами с выбранным игроком.': sayTo,
  'Обменяйся одной закрытой картой с выбранным игроком.': withKind(at('player', { op: 'swap', kinds: ['chosen'] }), 'ownClosed'),
  'Раскрой одну карту убежища.': self({ op: 'revealShelter' }),
  'Защити одну свою карту от любых эффектов.': withKind(self(mod('protectCard', 'self', 'game', { kind: 'chosen' })), 'any'),
  'Выбранный игрок не играет карты в этом раунде.': at('player', mod('blockSpecials', 'target', 'round')),
  'Изгнанного выбирает кубик среди трёх лидеров голосования.': say,
  'Все раскрывают по одной закрытой карте.': self(free('all')),
  'Раскрой всем одну закрытую карту любого игрока.': withKind(at('player', reveal('target', 'chosen')), 'targetClosed'),
  'Дай любому игроку иммунитет на раунд.': at('anyPlayer', immune('target')),
  'Раскрой свой факт и получи иммунитет на раунд.': self(reveal('self', 'FACT'), immune('self')),
  'Разорви все союзы в игре.': self({ op: 'unlink', who: 'everyone' }),
  'Обсуждение продлевается ещё на круг.': say,
  'Выбранный игрок голосует против того, кого ты назовёшь.': sayTo,
  'Выбранный игрок отдаёт тебе багаж.': take('BAG'),
  'Раскрой биологию — следующий голос против тебя не считается.': self(reveal('self', 'BIO'), against('self', -1)),
  'Трое игроков на твой выбор передают багаж по кругу.': at('players3', { op: 'rotate', kind: 'BAG', dir: 'right', among: 'targets' }),
  'Выбранный игрок пропускает следующий круг обсуждения.': sayTo,
  'В этом раунде ты задаёшь порядок речей и вопросы.': say,
  '+3 месяца бухла — переголосуйте раунд.': self({ op: 'revote' }),
  'Отмени последнюю сыгранную особую карту.': self({ op: 'cancel', scope: 'last' }),
  'Вы с игроком справа голосуете одним голосом на двоих.': say,
  'Изгнанный в этом раунде забирает с собой любой предмет убежища.': say,
  'Уничтожь предмет убежища.': at('shelter', { op: 'shelterItem', state: 'destroyed' }),
  'Обменяйся фактом с выбранным игроком.': swap('FACT'),
  'Все сбрасывают багаж, убежище забирает всё себе.': say,
  'Выбранный игрок пропускает голосование.': at('player', noVote('target')),
  'В этом раунде речи без ограничения по времени.': say,
  'Объяви ложную карту о себе — до конца раунда её нельзя оспорить.': say,
  'До конца игры пользуйся багажом другого игрока как своим.': sayTo,
  'В этом раунде изгнанного выбирают только мужчины.': say,
  'Обменяйся биологией с выбранным игроком.': swap('BIO'),
  'Разорви любой союз или пару.': at('player', { op: 'unlink', who: 'target' }),
  'Замени карту катастрофы.': self({ op: 'catastrophe' }),
  'В одном голосовании твой голос ×3.': self(weight('self', 3, 'voting')),
  'Игрок справа голосует как ты.': self(mod('proxy', 'right', 'round')),
  'Стань на 15 лет моложе.': self({ op: 'age', who: 'self', delta: -15 }),
  'Каждый за 20 секунд продаёт себя — ты даёшь иммунитет одному.': at('player', immune('target')),
  'Замени катастрофу, в убежище −1 место.': self({ op: 'catastrophe' }, { op: 'seats', delta: -1 }),
  'Все закрывают открытые карты, кроме профессии, на раунд.': self({ op: 'suspend', who: 'all', keep: 'PROF' }),
  'Выбранный игрок до конца игры говорит сразу после тебя.': sayTo,
  'Отмени все особые карты, сыгранные в этом раунде.': self({ op: 'cancel', scope: 'round' }),
  'Не голосуй в этом раунде, но раскрой одну карту.': self(noVote('self'), free('self')),
  'Все раскрывают биологию.': self(reveal('all', 'BIO')),
  'Замени здоровье двух игроков на «Здоров».': at('players2', heal('targets')),
  'Выбранный игрок голосует первым и вслух.': sayTo,
  'Покинь убежище и забери с собой одного игрока.': at('player', { op: 'exile', who: 'self' }, { op: 'exile', who: 'target' }),
  'Возьми чужой голос сейчас — вернёшь в следующем раунде.': say,
  'Обменяйся двумя закрытыми картами с игроком не глядя.': at('player', { op: 'swapRandomClosed', count: 2 }),
  'Изгнанный в этом раунде голосует ещё раз.': self(mod('ghost', 'lastExiled', 'round')),
  'Верни себе карту, которую у тебя поменяли.': say,
  'В этом раунде изгоняют того, у кого меньше всего голосов.': self(mod('leastVotes', 'self', 'round')),
  'Вы с выбранным игроком не можете голосовать друг против друга до конца игры.': at('player', mod('pact', 'target', 'game')),
  'Выбранный игрок раскрывает самую пошлую свою карту.': at('player', free('target')),
  'Все меняются хобби с соседом напротив.': self({ op: 'rotate', kind: 'HOBBY', dir: 'opposite' }),
  'Соберите открытые хобби, перемешайте и раздайте заново.': self({ op: 'shuffle', kind: 'HOBBY', onlyOpen: true }),
  'В этом раунде особые карты на тебя не действуют.': self(mod('shield', 'self', 'round')),
  'Переиграйте последнее голосование.': self({ op: 'revote' }),
  'В этом раунде выбранный игрок голосует как ты скажешь.': at('player', mod('proxy', 'target', 'round')),
  'Выбранный игрок сбрасывает багаж.': at('player', { op: 'discard', who: 'target', kind: 'BAG' }),
  '30 секунд стебёшь игрока — если он засмеялся, раскрывает карту.': sayTo,
  'Раскрой все свои карты — иммунитет на два раунда.': self({ op: 'revealAll', who: 'self' }, immune('self', 'twoRounds')),
  'Проголосуй дважды, но раскрой карту.': self(weight('self', 2, 'voting'), free('self')),
  'Выбранный игрок показывает тебе профессию и факт.': at('player', peek('target', ['PROF', 'FACT'])),
  'Выбранный игрок раскрывает свою самую стыдную карту.': at('player', free('target')),
  'Ничего не происходит, но все тебе аплодируют стоя.': say,
  'Уйди сам и освободи место изгнанному.': self({ op: 'restore', who: 'lastExiled' }, { op: 'exile', who: 'self' }),
  '«забери в плен» игрока — раунд он голосует как ты, пока не скажет «ананас» и не раскроет карту.': at('player', mod('proxy', 'target', 'round')),
  'Голосование прямо сейчас, без обсуждения.': self({ op: 'voteNow' }),
  'Все закрывают одну открытую карту на этот раунд.': self({ op: 'suspend', who: 'all' }),
  'Самый заголосованный остаётся, уходит второй по голосам.': self(mod('secondPlace', 'self', 'round')),
  'Продай голос — получи иммунитет на раунд.': at('player', weight('self', 0), weight('target', 2), immune('self')),
  'Назови игрока — если против него 3+ голоса, у тебя иммунитет.': sayTo,
  'Три игрока на твой выбор не могут голосовать друг против друга в этом раунде.': at('players3', mod('pact', 'targets', 'round', { other: 'targets' })),
  'Твой голос считается за два.': self(weight('self', 2)),
  'В игру возвращается последний изгнанный.': self({ op: 'restore', who: 'lastExiled' }),
  'Выбранный игрок голосует по монетке.': sayTo,
  'Игрок слева получает +1 голос против себя.': self(against('left', 1)),
  'Все прямо сейчас раскрывают здоровье.': self(reveal('all', 'HEALTH')),
  'Выбранный игрок раскрывает хобби.': at('player', reveal('target', 'HOBBY')),
  'Все закрывают по одной открытой карте.': self({ op: 'suspend', who: 'all' }),
  'Выбранный игрок раскрывает две карты.': at('player', free('target', 2)),
  'Все передают одну закрытую карту соседу слева.': say,
  '10 секунд тишины — кто заговорил, получает +1 голос против.': self({ op: 'timer', seconds: 10, label: 'Тишина' }),
  'Обсуждение заканчивается прямо сейчас.': say,
  'Голосуй против союзника без последствий.': say,
  'Переголосуйте раунд, пока все пьяные.': self({ op: 'revote' }),
  'В финале твой голос решает всё.': say,
  'На всё обсуждение раунда — одна минута.': self({ op: 'timer', seconds: 60, label: 'Обсуждение' }),
  'Игрок справа раскрывает факт.': self(reveal('right', 'FACT')),
  'Замени любую свою открытую карту на верхнюю из колоды.': withKind(self(redraw('self', 'chosen')), 'ownOpen'),
  'Двое выбранных игроков раскрывают факты.': at('players2', reveal('targets', 'FACT')),
  'Игрок, проголосовавший против тебя, раскрывает факт.': say,
  'Крутите бутылку — на кого укажет, раскрывает здоровье.': self(reveal('random', 'HEALTH')),
  'Выбранный игрок получает +1 голос против себя.': at('player', against('target', 1)),
  'Повтори эффект своей прошлой особой карты.': say,
  'Выбранный игрок говорит последним.': sayTo,
  'В этом раунде больше никто не играет особые карты.': self(mod('blockSpecials', 'others', 'round')),
  'Выбранный игрок голосует за того, кого ты назовёшь.': sayTo,
  'Против тебя не голосуют, но и ты не голосуешь.': self(immune('self'), noVote('self')),
  'Все раскрывают здоровье, начиная с тебя.': self(reveal('all', 'HEALTH')),
  'В этом раунде у всех по 15 секунд на речь.': say,
  'Перетяни свою биологию.': self(redraw('self', 'BIO')),
  'Игрок выбирает — раскрыть факт или отдать тебе багаж.': sayTo,
  'Отдай свой голос игроку слева.': self(weight('self', 0), weight('left', 2)),
  'До конца игры ничьи решаешь ты.': self(mod('tieBreak', 'self', 'game')),
  'Этот раунд все говорят матом — кто сказал приличное слово, +1 голос против.': say,
  'Выбранный игрок отдаёт тебе свой голос в этом раунде.': at('player', weight('target', 0), weight('self', 2)),
  'Выбранный игрок пропускает весь раунд.': at('player', noVote('target')),
  'Перераспредели все союзы в игре на свой вкус.': say,
  'Проголосуй первым — твой голос считается за два.': self(weight('self', 2, 'voting')),
  'Продай свой голос — забери багаж покупателя.': at('player', { op: 'take', kind: 'BAG', from: 'target' }, weight('self', 0), weight('target', 2)),
  'Каждый игрок прямо сейчас открывает по карте.': self(free('all')),
  'Все раскрывают свою худшую карту.': self(free('all')),
  'Выбранный игрок не голосует в этом раунде.': at('player', noVote('target')),
  'Выбранный игрок честно отвечает на 3 вопроса.': sayTo,
  'Выбранный тобой «флиртун» получает +1 голос против себя.': at('player', against('target', 1)),
  'В этом раунде каждый может сыграть две особые карты.': say,
  'Выбранный игрок получает +2 голоса против, а ты +1.': at('player', against('target', 2), against('self', 1)),
  'Тайно выбери игрока — если его изгонят, получишь его багаж.': sayTo,
  'Забери голоса двух игроков на этот раунд.': at('players2', weight('targets', 0), weight('self', 3)),
  'Твоё здоровье становится «Здоров».': self(heal('self')),
  'Игрок раскрывает карту или отдаёт тебе багаж.': sayTo,
  'Обменяйся одной картой с каждым из соседей.': withKind(self({ op: 'swap', kinds: ['chosen'], with: 'neighbours' }), 'any'),
  'Голосуешь последним и видишь все голоса.': say,
  'В этом раунде изгнанного выбирают только женщины.': say,
}

/** Условия про фобию и характер: эти карты в каноническом наборе не раздаются. */
const NEEDS_UNDEALT = /фоби|характер/i

export function isDealableSpecial(text: string): boolean {
  return !NEEDS_UNDEALT.test(text)
}

/** Как разыгрывается карта. Нет в таблице — просто объявление. */
export function specOf(text: string): SpecialSpec {
  return SPECS[text] ?? say
}

/** Для тестов: тексты, для которых есть описание. */
export function knownSpecialTexts(): string[] {
  return Object.keys(SPECS)
}
