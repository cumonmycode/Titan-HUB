// Внешние ссылки клуба: бот клуба (Tai) в Telegram — туда же вопросы по чекам и операциям.
import { Linking } from 'react-native';

export const CLUB_BOT = 'tigran_ai_bot';

export function openClubBot(): void {
  void Linking.openURL(`https://t.me/${CLUB_BOT}`);
}
