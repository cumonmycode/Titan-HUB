/**
 * HUB ID в Tai (контур mafhub): ссылки ?start=hid_… и ?start=hidlink, номер для билета,
 * кнопки «hid:…» и /hubid. Сам сценарий — modules/hub-id/bot.ts; здесь только отправка
 * от имени бота клуба. Старые входы Tai (app_, hub_, login_, link_) не меняются.
 */
import { hubIdBotDeps } from '../../hub-id/index.js'
import type { HubIdBotDeps } from '../../hub-id/bot.js'
import type { TgClub } from '../club.js'

export function taiHubId(club: TgClub): HubIdBotDeps | null {
  return hubIdBotDeps('mafhub', {
    async send(chatId, text, markup) {
      await club.bot.send(chatId, text, { markup })
    },
    async answer(callbackId, text) {
      await club.bot.answerCallback(callbackId, text)
    },
  })
}
