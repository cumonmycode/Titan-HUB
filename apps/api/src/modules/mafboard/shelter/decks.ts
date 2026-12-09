import adultJson from './decks/adult.json' with { type: 'json' }
import standardJson from './decks/standard.json' with { type: 'json' }
import { HAND_KINDS, type Deck, type DeckId, type HandKind } from './types.js'

// Колоды «Убежища» — те же карты, что в печатных комплектах TITAN (стандарт — 100 наборов,
// 18+ — 200). JSON выгружает scripts/shelter/export_decks.py из исходников печати.

export const HAND_TITLES: Record<HandKind, string> = {
  PROF: 'Профессия',
  BIO: 'Биология',
  HEALTH: 'Здоровье',
  HOBBY: 'Хобби',
  BAG: 'Багаж',
  FACT: 'Факт',
  SPECIAL: 'Особое условие',
}

const DECKS: Record<DeckId, Deck> = {
  standard: standardJson as Deck,
  adult: adultJson as Deck,
}

export function deckById(id: DeckId): Deck {
  return DECKS[id]
}

/** Проверка колод: все виды на месте и не пусты. */
export function validateDecks(): string[] {
  const problems: string[] = []
  for (const deck of Object.values(DECKS)) {
    for (const kind of [...HAND_KINDS, 'SHELTER', 'CATASTROPHE']) {
      const cards = (deck.cards as unknown as Record<string, unknown[]>)[kind]
      if (!cards?.length) problems.push(`${deck.id}: нет карт «${kind}»`)
    }
  }
  return problems
}
