// «Добавить устройство» (HUB ID, доска Devices): экран или планшет показывает код из 4 цифр
// и QR (titanhub://manage/screens/pair?code=1234). Сотрудник с правом «Устройства» вводит код,
// выбирает, что это (меню, реклама, ТВ в кабинке, планшет кабинки) и где стоит, — экран
// подключается сам. Код живёт 2 минуты, 5 неверных — пауза.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';

import { GlassButton, PillButton, TextLink } from '@/components/hub-id/buttons';
import { HubField, ErrorLine, useShake } from '@/components/hub-id/field';
import { HubIcon, type HubIconName } from '@/components/hub-id/icons';
import { HubMark } from '@/components/hub-id/mark';
import { HubScreen, HubTitle } from '@/components/hub-id/layout';
import { PinPad, type PinKey } from '@/components/hub-id/pin';
import { Text } from '@/components/hub-id/text';
import { HID, MOTION } from '@/components/hub-id/tokens';
import { ApiError } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { confirmPairCode, lookupPairCode, type PairLookup, type PairType } from '@/lib/screens-api';

const CODE_LENGTH = 4;
const TYPE_ICONS: Record<PairType, HubIconName> = { menu: 'tv', ads: 'tv', booth_tv: 'tv', tablet: 'tablet' };
const TYPE_ORDER: PairType[] = ['menu', 'ads', 'booth_tv', 'tablet'];
const DEVICE_APPS: Record<PairLookup['device']['app'], string> = {
  menu: 'Titan Menu',
  launcher: 'Titan TV',
  desktop: 'Titan Screen',
  tablet: 'Планшет кабинки',
};

const message = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);

type Step = { kind: 'code' } | { kind: 'place'; code: string; lookup: PairLookup } | { kind: 'done'; label: string };

export default function PairDeviceScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const initial = typeof params.code === 'string' && /^\d{4}$/.test(params.code) ? params.code : '';
  const [step, setStep] = useState<Step>({ kind: 'code' });

  const close = () => (router.canGoBack() ? router.back() : router.replace('/manage/screens'));
  const corner = (
    <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Закрыть" style={styles.corner}>
      <HubIcon name="back" size={16} color={HID.text} />
    </Pressable>
  );
  const hero = (
    <View style={styles.hero}>
      <View style={styles.devices}>
        <HubIcon name="tv" size={30} color={HID.lilac} />
        <HubMark size={40} />
        <HubIcon name="tablet" size={30} color={HID.pinkLight} />
      </View>
      <Text style={styles.heroText}>Экраны и планшеты клуба</Text>
    </View>
  );

  return (
    <HubScreen hero={hero} stepKey={step.kind} corner={corner}>
      {step.kind === 'code' && <CodeStep initial={initial} onFound={(code, lookup) => setStep({ kind: 'place', code, lookup })} />}
      {step.kind === 'place' && (
        <PlaceStep code={step.code} lookup={step.lookup} onBack={() => setStep({ kind: 'code' })} onDone={(label) => setStep({ kind: 'done', label })} />
      )}
      {step.kind === 'done' && <DoneStep label={step.label} onClose={close} onMore={() => setStep({ kind: 'code' })} />}
    </HubScreen>
  );
}

function CodeStep({ initial, onFound }: { initial: string; onFound: (code: string, lookup: PairLookup) => void }) {
  const [code, setCode] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const shake = useShake(shakeKey);

  const lookup = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      const found = await lookupPairCode(value);
      haptic.success();
      onFound(value, found);
    } catch (e) {
      setCode('');
      setShakeKey((k) => k + 1);
      setError(message(e, 'Не нашли такой код'));
    } finally {
      setBusy(false);
    }
  };

  // Открыли по QR — код уже есть, сразу ищем.
  const openedByQr = useEffectEvent(() => {
    if (initial) void lookup(initial);
  });
  useEffect(() => {
    // После первого кадра: шторка успевает появиться, потом идёт запрос.
    const id = setTimeout(openedByQr, 0);
    return () => clearTimeout(id);
  }, []);

  const onKey = (key: PinKey) => {
    if (busy) return;
    if (key === 'delete') {
      setCode((c) => c.slice(0, -1));
      return;
    }
    if (code.length >= CODE_LENGTH) return;
    const next = code + key;
    setCode(next);
    if (next.length === CODE_LENGTH) void lookup(next);
  };

  return (
    <View style={styles.body}>
      <HubTitle text="Добавить" accent="устройство" sub="Введите 4 цифры с экрана или наведите камеру телефона на QR" center />
      <Animated.View style={[styles.boxes, shake]} accessibilityLabel={`Код: ${code.split('').join(' ') || 'пусто'}`}>
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <View key={i} style={[styles.box, i === code.length && !busy && styles.boxFocus, !!error && styles.boxError]}>
            {code[i] ? <Animated.Text entering={FadeIn.duration(MOTION.press)} style={styles.boxDigit}>{code[i]}</Animated.Text> : null}
          </View>
        ))}
      </Animated.View>
      <ErrorLine text={error} />
      <PinPad onKey={onKey} disabled={busy} canDelete={code.length > 0} size={62} />
      <Text style={styles.footnote}>Код живёт 2 минуты — если истёк, на экране уже новый</Text>
    </View>
  );
}

interface PlaceStepProps {
  code: string;
  lookup: PairLookup;
  onBack: () => void;
  onDone: (label: string) => void;
}

function PlaceStep({ code, lookup, onBack, onDone }: PlaceStepProps) {
  const [type, setType] = useState<PairType>(lookup.device.suggestedType);
  const [screenId, setScreenId] = useState<string | null>(null);
  const [spaceId, setSpaceId] = useState<string | null>(lookup.spaces[0]?.id ?? null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tablet = type === 'tablet';

  const confirm = async () => {
    if (tablet && !spaceId) {
      setError('Выберите кабинку');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await confirmPairCode({
        code,
        type,
        ...(tablet ? { spaceId: spaceId ?? undefined } : screenId ? { screenId } : { name: name.trim() || undefined }),
      });
      haptic.success();
      onDone(res.label);
    } catch (e) {
      haptic.error();
      setError(message(e, 'Не подключилось — попробуйте ещё раз'));
    } finally {
      setBusy(false);
    }
  };

  const device = lookup.device;
  return (
    <View style={styles.body}>
      <View style={styles.deviceCard}>
        <HubIcon name={device.app === 'tablet' ? 'tablet' : 'tv'} size={20} color={HID.lilac} />
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{DEVICE_APPS[device.app]}</Text>
          <Text style={styles.cardSub}>{device.model ?? 'Устройство'} · код {code}</Text>
        </View>
      </View>

      <Text style={styles.label}>Что это</Text>
      <View style={styles.grid}>
        {TYPE_ORDER.map((t) => (
          <Choice key={t} icon={TYPE_ICONS[t]} title={lookup.types[t]} active={type === t} onPress={() => setType(t)} half />
        ))}
      </View>

      <Animated.View key={tablet ? 'spaces' : 'screens'} entering={FadeInDown.duration(MOTION.enter)} layout={LinearTransition.duration(MOTION.move)} style={styles.section}>
        <Text style={styles.label}>{tablet ? 'Какая кабинка' : 'Какой экран'}</Text>
        {tablet ? (
          lookup.spaces.length ? (
            <View style={styles.chips}>
              {lookup.spaces.map((s) => (
                <Choice key={s.id} title={s.name} active={spaceId === s.id} onPress={() => setSpaceId(s.id)} chip />
              ))}
            </View>
          ) : (
            <Text style={styles.cardSub}>Кабинок нет — добавьте их в «Тарифах и зонах».</Text>
          )
        ) : (
          <View style={styles.chips}>
            <Choice title="Новый экран" icon="plus" active={screenId === null} onPress={() => setScreenId(null)} chip />
            {lookup.screens.map((s) => (
              <Choice key={s.id} title={s.paired ? `${s.name} · заменить` : s.name} active={screenId === s.id} onPress={() => setScreenId(s.id)} chip />
            ))}
          </View>
        )}
        {!tablet && screenId === null ? (
          <HubField label="Название" icon="tv" value={name} onChangeText={setName} placeholder={lookup.types[type]} maxLength={60} />
        ) : null}
      </Animated.View>

      <ErrorLine text={error} />
      <PillButton label="Подключить" icon="link" loading={busy} onPress={() => void confirm()} />
      <View style={styles.center}><TextLink label="Другой код" muted onPress={onBack} /></View>
    </View>
  );
}

interface ChoiceProps {
  title: string;
  icon?: HubIconName;
  active: boolean;
  onPress: () => void;
  half?: boolean;
  chip?: boolean;
}

function Choice({ title, icon, active, onPress, half, chip }: ChoiceProps) {
  return (
    <Pressable
      onPress={() => { haptic.selection(); onPress(); }}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [chip ? styles.chip : styles.choice, half && styles.half, active && styles.active, pressed && styles.pressed]}
    >
      {icon ? <HubIcon name={icon} size={16} color={active ? HID.lilacSoft : HID.muted} /> : null}
      <Text style={[styles.choiceText, active && styles.choiceTextActive]} numberOfLines={2}>{title}</Text>
    </Pressable>
  );
}

function DoneStep({ label, onClose, onMore }: { label: string; onClose: () => void; onMore: () => void }) {
  return (
    <View style={styles.body}>
      <Animated.View entering={FadeIn.duration(MOTION.enter)} style={styles.doneIcon}>
        <HubIcon name="check" size={30} color={HID.ink} />
      </Animated.View>
      <HubTitle text="Подключено" sub={`${label}. Экран откроется сам через пару секунд.`} center />
      <PillButton label="Готово" onPress={onClose} />
      <GlassButton label="Добавить ещё" icon="plus" onPress={onMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: 12 },
  devices: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  heroText: { color: HID.muted, fontSize: 13 },
  corner: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  body: { gap: 14 },
  section: { gap: 10 },
  center: { alignItems: 'center' },
  footnote: { color: HID.faint, fontSize: 12, textAlign: 'center' },
  boxes: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
  box: {
    width: 56,
    height: 66,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  boxFocus: { borderColor: HID.lilac, boxShadow: '0 0 0 4px rgba(217,70,239,0.14)' },
  boxError: { borderColor: 'rgba(248,113,113,0.7)' },
  boxDigit: { color: HID.text, fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(118,69,243,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(196,181,253,0.35)',
  },
  cardTitle: { color: HID.text, fontSize: 15, fontWeight: '700' },
  cardSub: { color: HID.muted, fontSize: 12.5, marginTop: 2 },
  label: { color: HID.label, fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  half: { width: '48.5%' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  active: { borderColor: 'rgba(196,181,253,0.75)', backgroundColor: 'rgba(118,69,243,0.2)' },
  pressed: { transform: [{ scale: 0.97 }] },
  choiceText: { color: HID.label, fontSize: 13.5, fontWeight: '600', flexShrink: 1 },
  choiceTextActive: { color: HID.text },
  doneIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: 'linear-gradient(135deg, #E9D5FF 0%, #C4B5FD 100%)',
    boxShadow: '0 0 28px rgba(196,181,253,0.7)',
  },
});
