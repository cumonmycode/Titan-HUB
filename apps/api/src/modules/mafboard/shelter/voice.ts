import { createHash } from 'node:crypto'
import type { DeckId } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Озвучка катастроф. Текст для ведущего заранее озвучен нейросетью с эффектами
// (scripts/shelter/voice) и лежит на сайте mafboard.com: nginx/mafboard/site/voice/
// <колода>/<номер>.mp3. В git файлы не хранятся — их кладут на сервер отдельно.
// Метка v= меняется вместе с текстом и версией озвучки, чтобы кэш не держал старый файл.
// ─────────────────────────────────────────────────────────────────────────────

/** Меняется, когда переозвучиваем всё (другой голос, другие эффекты). */
export const VOICE_VERSION = 1

export function shelterSiteBase(): string {
  return (process.env['MAFBOARD_SHELTER_JOIN_BASE'] ?? 'https://mafboard.com').trim().replace(/\/+$/, '')
}

export function catastropheVoiceUrl(deckId: DeckId, index: number, hostText: string): string {
  const tag = createHash('sha1').update(`${VOICE_VERSION}:${hostText}`).digest('hex').slice(0, 8)
  return `${shelterSiteBase()}/shelter/voice/${deckId}/${index}.mp3?v=${tag}`
}
