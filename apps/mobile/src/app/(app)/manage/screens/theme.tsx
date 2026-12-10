import { Form, Host, Picker, ProgressView, RNHostView, Section, Text, Toggle } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { TimeRow } from '@/components/native-form';
import { Text as RNText } from '@/components/text';
import { haptic } from '@/lib/haptics';
import {
  APPEARANCES,
  THEME_GROUPS,
  screenPageUrl,
  themeThumbUrl,
  updateScreen,
  useScreen,
  useScreenThemes,
  variantNow,
  type Appearance,
  type ScreenPatch,
  type ScreenTheme,
  type ThemeVariant,
} from '@/lib/screens-api';
import { useSession } from '@/lib/session';
import { colors, space, type } from '@/lib/theme';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const COLUMNS = 3;
/** Отступы формы по краям и между плашками. */
const SIDE = 20;
const GAP = 10;

/**
 * Оформление меню на ТВ: вид (тёмный, светлый или по расписанию), «праздники сами»
 * и тема — классические, общие и праздничные. Миниатюры в том виде, что сейчас на экране;
 * долгое нажатие — предпросмотр на весь экран, не меняя выбор. ТВ переключится за 20 секунд.
 */
export default function ScreenThemeScreen() {
  const { screenId } = useLocalSearchParams<{ screenId: string }>();
  const query = useScreen(screenId);
  const catalog = useScreenThemes();
  const isOwner = useSession((s) => s.user?.role === 'owner');
  const { width } = useWindowDimensions();
  const screen = query.data?.screen;

  if (!screen) {
    return (
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <ProgressView />
      </Host>
    );
  }

  const save = async (patch: ScreenPatch) => {
    try {
      await updateScreen(screen.id, patch);
      haptic.success();
    } catch (error) {
      haptic.error();
      Alert.alert('Не сохранилось', errorText(error));
    }
  };
  const themes = catalog.data?.themes ?? [];
  const holiday = catalog.data?.holiday ? themes.find((t) => t.key === catalog.data?.holiday) : undefined;
  const shown = variantNow(screen);
  const tile = Math.floor((Math.min(width, 700) - SIDE * 2 - GAP * (COLUMNS - 1)) / COLUMNS);

  return (
    <Host style={{ flex: 1 }} useViewportSizeMeasurement>
      <Form>
        <Section
          title="Вид"
          footer={
            <Text>
              {screen.appearance === 'auto'
                ? `Время клуба. Сейчас на экране — ${shown === 'light' ? 'светлая' : 'тёмная'}.`
                : 'У каждой темы есть светлый и тёмный вид.'}
            </Text>
          }>
          <Picker
            selection={screen.appearance}
            onSelectionChange={(next) => {
              if (!isOwner || next === screen.appearance) return;
              haptic.selection();
              void save({ appearance: next as Appearance });
            }}
            modifiers={[pickerStyle('segmented')]}>
            {APPEARANCES.map((a) => (
              <Text key={a.key} modifiers={[tag(a.key)]}>
                {a.label}
              </Text>
            ))}
          </Picker>
          {screen.appearance === 'auto' && isOwner ? (
            <>
              <TimeRow label="Светлая с" value={screen.lightFrom} fallback="10:00" onChange={(lightFrom) => void save({ lightFrom })} />
              <TimeRow label="Тёмная с" value={screen.darkFrom} fallback="18:00" onChange={(darkFrom) => void save({ darkFrom })} />
            </>
          ) : null}
        </Section>

        <Section
          footer={
            <Text>
              {screen.holidayAuto && holiday
                ? `Сейчас «${holiday.name}» — пока он идёт, экран показывает его тему.`
                : 'В дни праздника экран сам показывает его тему, потом возвращается к выбранной.'}
            </Text>
          }>
          <Toggle
            label="Праздники сами"
            isOn={screen.holidayAuto}
            onIsOnChange={(on) => {
              if (isOwner) void save({ holidayAuto: on });
            }}
          />
        </Section>

        {catalog.isLoading ? (
          <Section>
            <ProgressView />
          </Section>
        ) : null}
        {catalog.isError ? (
          <Section>
            <Text>Не удалось загрузить темы — вернитесь назад и откройте снова.</Text>
          </Section>
        ) : null}

        {THEME_GROUPS.map((group) => {
          const list = themes.filter((t) => t.group === group.key);
          if (!list.length) return null;
          return (
            <Section key={group.key} title={group.label} footer={group.key === 'holiday' ? <Text>Долгое нажатие на тему — посмотреть её на весь экран.</Text> : undefined}>
              <RNHostView matchContents>
                <View style={styles.grid}>
                  {list.map((theme) => (
                    <ThemeTile
                      key={theme.key}
                      theme={theme}
                      variant={shown}
                      size={tile}
                      active={screen.theme === theme.key}
                      disabled={!isOwner}
                      onChoose={() => void save({ theme: theme.key })}
                      onPreview={() => void WebBrowser.openBrowserAsync(screenPageUrl(screen.id, theme.key, shown))}
                    />
                  ))}
                </View>
              </RNHostView>
            </Section>
          );
        })}
      </Form>
    </Host>
  );
}

function ThemeTile({
  theme,
  variant,
  size,
  active,
  disabled,
  onChoose,
  onPreview,
}: {
  theme: ScreenTheme;
  variant: ThemeVariant;
  size: number;
  active: boolean;
  disabled: boolean;
  onChoose: () => void;
  onPreview: () => void;
}) {
  const swatch = theme.swatch[variant];
  return (
    <Pressable
      onPress={() => {
        if (disabled || active) return;
        haptic.selection();
        onChoose();
      }}
      onLongPress={() => {
        haptic.selection();
        onPreview();
      }}
      style={({ pressed }) => [{ width: size }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      accessibilityLabel={`Тема ${theme.name}`}
      accessibilityHint="Долгое нажатие — предпросмотр">
      <View style={[styles.thumb, { height: Math.round((size * 16) / 9), backgroundColor: swatch.bg, borderColor: active ? colors.accent : 'transparent' }]}>
        <Image source={{ uri: themeThumbUrl(theme.key, variant) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={`${theme.key}-${variant}`} />
        {active ? (
          <View style={styles.check}>
            <SymbolView name="checkmark" size={12} weight="bold" tintColor="#fff" />
          </View>
        ) : null}
      </View>
      <RNText style={[type.footnote, styles.name, active && styles.activeName]} numberOfLines={1}>
        {theme.name}
      </RNText>
      <RNText style={[type.caption2, styles.note]} numberOfLines={2}>
        {theme.dates ?? theme.note}
      </RNText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: space.md, paddingVertical: space.md },
  pressed: { opacity: 0.7 },
  thumb: { borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 2.5 },
  check: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  name: { marginTop: 6, fontWeight: '600', color: colors.label },
  activeName: { color: colors.accent },
  note: { color: colors.secondaryLabel },
});
