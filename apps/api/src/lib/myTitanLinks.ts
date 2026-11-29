/**
 * Ссылки на скачивание My Titan: iPhone — App Store, Android — APK с сервера
 * (в Google Play приложения нет). Имя APK меняется с каждой версией — читаем latest.json,
 * который выкладывает scripts/publish-android.sh (как сайт, apps/site/src/lib/apk.ts).
 */
const APP_STORE_URL = 'https://apps.apple.com/ru/app/my-titan/id6816426909'
const APK_BASE = process.env['MY_TITAN_APK_BASE'] ?? 'https://titanpos.ru/apps/my-titan'
const TIMEOUT_MS = 4000
const CACHE_MS = 5 * 60_000

let cached: { url: string; at: number } | null = null

async function androidUrl(): Promise<string> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.url
  try {
    const res = await fetch(`${APK_BASE}/latest.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`latest.json: ${res.status}`)
    const apk = ((await res.json()) as { apk?: unknown }).apk
    if (typeof apk !== 'string' || !/^[\w.-]+\.apk$/.test(apk)) throw new Error('latest.json: нет имени APK')
    cached = { url: `${APK_BASE}/${apk}`, at: Date.now() }
    return cached.url
  } catch (e) {
    console.error('[my-titan] ссылка на Android-версию недоступна:', e instanceof Error ? e.message : e)
    // Папка со всеми версиями — лучше, чем ничего.
    return `${APK_BASE}/`
  }
}

export async function myTitanLinks(): Promise<{ ios: string; android: string }> {
  return { ios: APP_STORE_URL, android: await androidUrl() }
}
