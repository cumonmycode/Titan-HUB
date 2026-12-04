import { Button, ContentUnavailableView, Form, HStack, Host, Picker, ProgressView, RNHostView, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, pickerStyle, refreshable, tag } from '@expo/ui/swift-ui/modifiers';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Share } from 'react-native';

import { ActionRow, LinkRow, primary, SearchRow, secondary } from '@/components/native-form';
import { Avatar } from '@/components/new-check-parts';
import { useDebounced } from '@/components/player-picker';
import { haptic } from '@/lib/haptics';
import { useSanta, type SantaGroup, type SantaOverview, type SantaPerson } from '@/lib/santa-api';

const WARN = '#FF9500';
const DONE = '#34C759';

const GROUPS: { key: SantaGroup; tab: string; title: string; empty: string; hint: string }[] = [
  { key: 'in', tab: 'Да', title: 'Участвуют', empty: 'Пока никто не записался', hint: 'Этот список видят только владельцы, участникам он не показывается.' },
  { key: 'out', tab: 'Нет', title: 'Не участвуют', empty: 'Никто не отказался', hint: 'Нажали «Не участвую». Пока идёт запись, можно передумать.' },
  { key: 'silent', tab: 'Молчат', title: 'Не ответили', empty: 'Ответили все, кто писал боту', hint: 'Боту писали, но про Тайного Санту ещё не ответили.' },
  {
    key: 'unreached',
    tab: 'Не в боте',
    title: 'Не писали боту',
    empty: 'Все клиенты уже писали боту',
    hint: 'Бот не может написать им первым. Попросите зайти в бота и написать «Тайный санта». Если Telegram не привязан к карточке, человек останется здесь, а в «Да» появится под именем из Telegram.',
  },
];

const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });
const dayMonthYear = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Moscow' });

function statusText(game: SantaOverview['game']): { title: string; text: string } {
  if (!game) return { title: 'Игра не запущена', text: 'Организатор пишет «Тайный санта» боту клуба в личку — и запись открывается для всех.' };
  const date = dayMonth.format(new Date(game.drawAt));
  if (game.status === 'open') return { title: 'Идёт запись', text: `Подарок от ${game.minPrice} ₽. ${date} в 12:00 запись закроется, организатор проведёт жеребьёвку.` };
  if (game.status === 'review') return { title: 'Жеребьёвка', text: 'Запись закрыта: организатор проверяет список и пары. До рассылки никто не узнает, кому готовит подарок.' };
  return { title: 'Пары разосланы', text: 'Каждый знает, кому готовит подарок.' };
}

/**
 * Тайный Санта: кто участвует, кто отказался, кто молчит и кто из базы ещё не писал боту —
 * последних владелец зовёт сам. Запуск и отмена — у Tai в Telegram, жеребьёвка, пары
 * и рассылка — на отдельном экране и только у организатора.
 */
export default function SantaScreen() {
  const router = useRouter();
  const santa = useSanta();
  const [group, setGroup] = useState<SantaGroup>('in');
  const [query, setQuery] = useState('');
  const search = useDebounced(query, 200).trim().toLowerCase();

  const people = useMemo(() => santa.data?.people ?? [], [santa.data]);
  const inGroup = people.filter((p) => p.group === group);
  const visible = search ? inGroup.filter((p) => [p.name, p.phone, p.username].some((v) => v?.toLowerCase().includes(search))) : inGroup;
  const info = GROUPS.find((g) => g.key === group)!;
  const link = santa.data?.link;
  const status = statusText(santa.data?.game ?? null);

  const open = (person: SantaPerson) => {
    if (!person.profileId) return;
    haptic.selection();
    router.push({ pathname: '/manage/clients/[clientId]', params: { clientId: person.profileId } });
  };

  return (
    <>
      <Stack.Title>Тайный Санта</Stack.Title>
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <Form modifiers={[refreshable(async () => void (await santa.refetch()))]}>
          {santa.isLoading ? (
            <Section>
              <ProgressView />
            </Section>
          ) : santa.isError && !santa.data ? (
            <Section>
              <ContentUnavailableView title="Не загрузилось" systemImage="wifi.exclamationmark" description={santa.error.message} />
            </Section>
          ) : (
            <>
              <Section>
                <VStack alignment="leading" spacing={2}>
                  <Text modifiers={[primary, font({ weight: 'semibold' })]}>{status.title}</Text>
                  <Text modifiers={[secondary, font({ textStyle: 'subheadline' })]}>{status.text}</Text>
                </VStack>
                {link && santa.data?.game?.status === 'open' ? (
                  <ActionRow
                    title="Отправить ссылку на запись"
                    icon="square.and.arrow.up"
                    onPress={() => void Share.share({ message: `Участвуешь в Тайном Санте? Открой бота клуба и нажми «Старт»: ${link}` })}
                  />
                ) : null}
              </Section>

              {santa.data?.manager && santa.data.game && santa.data.game.status !== 'open' ? (
                <Section footer={<Text>Видите только вы. Если играете сами — там будет и ваш Санта.</Text>}>
                  <LinkRow icon="arrow.left.arrow.right" color="#5856D6" title="Пары" subtitle="Кто кому дарит, перестановка" onPress={() => router.push('/manage/santa/pairs')} />
                </Section>
              ) : null}

              <Section>
                <Picker
                  selection={group}
                  onSelectionChange={(value) => {
                    haptic.selection();
                    setGroup(value as SantaGroup);
                  }}
                  modifiers={[pickerStyle('segmented')]}>
                  {GROUPS.map((g) => (
                    <Text key={g.key} modifiers={[tag(g.key)]}>
                      {g.tab}
                    </Text>
                  ))}
                </Picker>
                <SearchRow placeholder="Ник, телефон или Telegram" onChange={setQuery} />
              </Section>

              <Section title={`${info.title} · ${inGroup.length}`} footer={<Text>{info.hint}</Text>}>
                {visible.length === 0 ? (
                  <ContentUnavailableView title={search ? 'Никого не нашли' : info.empty} systemImage={search ? 'magnifyingglass' : 'gift'} />
                ) : (
                  visible.map((person) => <PersonRow key={person.key} person={person} onPress={() => open(person)} />)
                )}
              </Section>
            </>
          )}
        </Form>
      </Host>
    </>
  );
}

function noteOf(person: SantaPerson): { text: string; color?: string } | null {
  if (person.group === 'in') {
    if (!person.dmOpen) return { text: 'не открыл личку', color: WARN };
    if (person.ready) return { text: 'подарок готов', color: DONE };
    return null;
  }
  return person.lastVisitAt ? { text: `был ${dayMonthYear.format(new Date(person.lastVisitAt)).replace(' г.', '')}` } : { text: 'ещё не был' };
}

function PersonRow({ person, onPress }: { person: SantaPerson; onPress: () => void }) {
  const note = noteOf(person);
  const contact = [person.phone, person.username ? `@${person.username.replace(/^@/, '')}` : null].filter(Boolean).join(' · ');
  return (
    <Button onPress={onPress}>
      <HStack spacing={12}>
        <RNHostView matchContents>
          <Avatar name={person.name} photoUrl={person.photoUrl} size={40} />
        </RNHostView>
        <VStack alignment="leading" spacing={1}>
          <Text modifiers={[primary, font({ weight: 'semibold' }), lineLimit(1)]}>{person.name}</Text>
          <Text modifiers={[font({ textStyle: 'subheadline' }), secondary, lineLimit(1)]}>{contact || (person.profileId ? 'Нет контактов' : 'Нет карточки клиента')}</Text>
        </VStack>
        <Spacer />
        {note ? <Text modifiers={[font({ textStyle: 'caption' }), note.color ? foregroundStyle(note.color) : secondary, lineLimit(1)]}>{note.text}</Text> : null}
      </HStack>
    </Button>
  );
}
