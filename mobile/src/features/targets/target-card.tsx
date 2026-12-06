import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { components } from '@/api/schema';
import { Icon } from '@/components/icon';
import { SkeletonCards } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { VerifiedTick } from '@/components/verified-tick';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryIcon } from '@/features/categories/category-style';
import { useSettings } from '@/lib/settings';
import { categoryName } from './category-name';
import { useCategories } from './queries';

type CardTarget = Pick<
  components['schemas']['Target'],
  'name' | 'average_rating' | 'review_count' | 'category_id' | 'cover_thumb_url' | 'verification_status'
>;

export type TargetCardProps = {
  target: CardTarget;
  /** A short extra line: distance, reviews this month. */
  badge?: string;
  onPress: () => void;
  /** Carousel cards are wide with a cover on top; list rows put a square thumbnail beside the text. */
  layout?: 'carousel' | 'list';
};

/** Card width in a carousel: most of the screen, so the next card peeks in to show the row scrolls. */
export function useCarouselCardWidth(): number {
  const { width } = useWindowDimensions();
  return Math.min(280, Math.round(width * 0.62));
}

export function TargetCard({ target, badge, onPress, layout = 'carousel' }: TargetCardProps) {
  const { t } = useTranslation();
  const categories = useCategories();
  const cardWidth = useCarouselCardWidth();
  const category = categories.data?.find((c) => c.id === target.category_id);
  const name = target.name ?? t('common.unnamed');
  const rating = target.average_rating ?? null;
  const count = target.review_count ?? 0;
  const ratingLabel =
    rating != null ? t('rating.summary', { rating: rating.toFixed(1), count }) : t('rating.notYetRated');
  const meta = [categoryName(category), badge].filter(Boolean).join(' · ');
  const verified = target.verification_status === 'verified';

  const details = (
    <View style={styles.details}>
      <ThemedText numberOfLines={1} style={styles.name}>
        {name}
      </ThemedText>
      {rating != null ? (
        <View style={styles.ratingRow}>
          <Icon name="star" size={13} color="rating" filled />
          <ThemedText type="smallBold">{rating.toFixed(1)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            ({count})
          </ThemedText>
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {t('rating.noReviewsYet')}
        </ThemedText>
      )}
      {meta ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {meta}
        </ThemedText>
      ) : null}
      {verified ? (
        <View style={styles.verifiedRow}>
          <VerifiedTick size={13} />
          <ThemedText type="caption" style={styles.verifiedText}>
            {t('places.verified')}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${ratingLabel}${meta ? `. ${meta}` : ''}${verified ? `. ${t('places.verified')}` : ''}`}
      style={({ pressed }) => [layout === 'carousel' ? { width: cardWidth } : styles.listRow, pressed && styles.pressed]}>
      {layout === 'carousel' ? (
        <>
          <Cover uri={target.cover_thumb_url} categoryCode={category?.code} style={styles.carouselCover} iconSize={30} />
          <View style={styles.carouselBody}>{details}</View>
        </>
      ) : (
        <>
          <Cover uri={target.cover_thumb_url} categoryCode={category?.code} style={styles.listCover} iconSize={24} />
          {details}
        </>
      )}
    </Pressable>
  );
}

/**
 * The place's cover photo, or its category icon on a quiet tint when there
 * is no photo yet or data saver is on.
 */
function Cover({
  uri,
  categoryCode,
  style,
  iconSize,
}: {
  uri?: string;
  categoryCode?: string;
  style: object;
  iconSize: number;
}) {
  const theme = useTheme();
  const { dataSaver } = useSettings();
  if (uri && !dataSaver) {
    return (
      <Image
        source={{ uri }}
        style={[style, { backgroundColor: theme.backgroundElement }]}
        contentFit="cover"
        transition={150}
        recyclingKey={uri}
        accessible={false}
      />
    );
  }
  return (
    <View style={[style, styles.placeholder, { backgroundColor: theme.backgroundElement }]}>
      <Icon name={categoryIcon(categoryCode)} size={iconSize} color="textTertiary" strokeWidth={1.6} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.75,
  },
  carouselCover: {
    width: '100%',
    aspectRatio: 3 / 2,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  carouselBody: {
    paddingTop: Spacing.twoHalf,
  },
  listRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
  },
  listCover: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    gap: 3,
  },
  name: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: 700,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  verifiedText: {
    fontWeight: 700,
  },
});

/** Loading placeholders in the shape of a carousel of place cards. */
export function TargetCardSkeletons() {
  const width = useCarouselCardWidth();
  return <SkeletonCards width={width} height={Math.round(width / 1.5) + 84} count={2} />;
}
