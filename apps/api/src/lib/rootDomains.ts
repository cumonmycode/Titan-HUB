// Базовые домены платформы. Клуб живёт на <slug>.<домен>, и на время переезда
// titanpos.ru → mafhub.pro (docs/MIGRATION-MAFHUB.md) одинаково принимаются оба:
// kbr.titanpos.ru и kbr.mafhub.pro — один и тот же клуб и одна база.
//
// ROOT_DOMAINS — список через запятую, первый — основной (по нему строятся ссылки).
// Без него — ROOT_DOMAIN (как раньше) плюс домены по умолчанию.
// Модуль без зависимостей: его проверяют тесты, а clubResolver тянет control-БД.

const DEFAULT_ROOT_DOMAINS = ['mafhub.pro', 'titanpos.ru'] as const

export function parseRootDomains(list: string | undefined, single: string | undefined): string[] {
  const fromList = splitDomains(list)
  if (fromList.length > 0) return fromList
  return unique([...splitDomains(single), ...DEFAULT_ROOT_DOMAINS])
}

export const ROOT_DOMAINS: readonly string[] = parseRootDomains(
  process.env['ROOT_DOMAINS'],
  process.env['ROOT_DOMAIN'],
)

/** Базовый домен, к которому относится host (сам домен или его поддомен), иначе null. */
export function rootDomainOf(host: string, roots: readonly string[] = ROOT_DOMAINS): string | null {
  let best: string | null = null
  for (const root of roots) {
    const matches = host === root || host.endsWith(`.${root}`)
    if (matches && (best === null || root.length > best.length)) best = root
  }
  return best
}

/** Часть host перед базовым доменом: 'kbr.mafhub.pro' → 'kbr'. Пусто для самого домена и чужих хостов. */
export function subdomainOf(host: string, roots: readonly string[] = ROOT_DOMAINS): string {
  const root = rootDomainOf(host, roots)
  if (root === null || host === root) return ''
  return host.slice(0, host.length - root.length - 1)
}

function splitDomains(value: string | undefined): string[] {
  if (!value) return []
  return unique(
    value
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/\.$/, ''))
      .filter((d) => d.length > 0),
  )
}

function unique(values: readonly string[]): string[] {
  return Array.from(new Set(values))
}
