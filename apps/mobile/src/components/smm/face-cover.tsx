import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { faceFrame, type FaceBox } from '@/lib/smm-people';
import { colors } from '@/lib/theme';

interface FaceCoverProps {
  uri: string;
  face: FaceBox | null | undefined;
  size: number;
  radius?: number;
  recyclingKey?: string;
}

/** Квадратная обложка, увеличенная на лицо человека (рамка лица — из группировки фото). */
export function FaceCover({ uri, face, size, radius = 16, recyclingKey }: FaceCoverProps) {
  const frame = faceFrame(face, size);
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: radius }]}>
      <Image
        source={{ uri }}
        style={frame ? { position: 'absolute', width: frame.width, height: frame.height, left: frame.left, top: frame.top } : StyleSheet.absoluteFill}
        contentFit="cover"
        transition={150}
        recyclingKey={recyclingKey}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderCurve: 'continuous', backgroundColor: colors.fill },
});
