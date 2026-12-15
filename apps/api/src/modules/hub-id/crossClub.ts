// ─────────────────────────────────────────────────────────────────────────────
// Человек из другого клуба в HUB: клиенты сквозные, поэтому чужой клуб находит человека по
// точному номеру телефона и видит только ник и фото (и название его домашнего клуба).
// Бонусы, баланс и визиты в других клубах не раскрываются — их видит сам человек и владелец.
// Добавить человека в свой клуб — завести здесь профиль, связанный с тем же HUB ID.
// ─────────────────────────────────────────────────────────────────────────────
import type { HubIdLinks } from './links.js'
import { normalizePhone, phoneKey } from './phone.js'
import type { Account, HubIdRepo } from './repo.js'

/** Что берём из профиля человека в другом клубе, когда заводим его в этом. */
export interface SourceProfile {
  nickname: string
  fullName: string | null
  birthday: string | null
  photoUrl: string | null
  tgId: string | null
  tgUsername: string | null
}

export interface ClubProfileReader {
  read(clubId: string, profileId: string): Promise<SourceProfile | null>
  clubName(clubId: string): Promise<string | null>
}

/** Карточка для чужого клуба: только ник, фото и домашний клуб. */
export interface CrossClubPerson {
  accountId: string
  nickname: string
  photoUrl: string | null
  homeClubName: string | null
  /** Профиль человека в этом клубе, если он уже есть. */
  localProfileId: string | null
}

export class HubIdCrossClub {
  constructor(
    private readonly repo: HubIdRepo,
    private readonly links: HubIdLinks,
    private readonly reader: ClubProfileReader,
  ) {}

  async accountByPhone(raw: string): Promise<Account | null> {
    const phone = normalizePhone(raw)
    if (!phone) return null
    const account = await this.repo.accountByPhoneKey(phoneKey(phone))
    return account && account.status !== 'blocked' ? account : null
  }

  /** Человек с этим номером в MafHUB, как его видит клуб `clubId`. null — такого нет. */
  async find(rawPhone: string, clubId: string): Promise<CrossClubPerson | null> {
    const account = await this.accountByPhone(rawPhone)
    if (!account) return null
    const source = await this.source(account)
    const local = await this.links.linkFor(account.id, 'club_profile', clubId)
    return {
      accountId: account.id,
      nickname: source?.profile.nickname || account.displayName || 'Без имени',
      photoUrl: source?.profile.photoUrl ?? null,
      homeClubName: account.homeClubId ? await this.reader.clubName(account.homeClubId) : null,
      localProfileId: local?.externalId ?? null,
    }
  }

  /** Профиль, из которого переносим данные: в домашнем клубе, иначе в первом привязанном. */
  async source(account: Account): Promise<{ clubId: string; profile: SourceProfile } | null> {
    const clubLinks = (await this.repo.linksFor(account.id)).filter((l) => l.kind === 'club_profile' && l.clubId)
    clubLinks.sort((a, b) => Number(b.clubId === account.homeClubId) - Number(a.clubId === account.homeClubId))
    for (const link of clubLinks) {
      const profile = await this.reader.read(link.clubId as string, link.externalId)
      if (profile) return { clubId: link.clubId as string, profile }
    }
    return null
  }

  /** Новый профиль человека в клубе заведён — связываем с его HUB ID. */
  async attach(account: Account, clubId: string, profileId: string, actor: string): Promise<boolean> {
    return this.links.attach(account, { kind: 'club_profile', clubId, externalId: profileId, role: 'client' }, actor)
  }
}
