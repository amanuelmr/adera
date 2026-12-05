import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CachedDataBanner } from '@/components/cached-data-banner';
import { Icon } from '@/components/icon';
import { Logo } from '@/components/logo';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CategoryTile } from '@/features/targets/category-tile';
import { categoryName } from '@/features/targets/category-name';
import { DiscoverSection } from '@/features/targets/discover-section';
import { NearMeSection } from '@/features/targets/near-me-section';
import { TargetCard, TargetCardSkeletons } from '@/features/targets/target-card';
import { useCategories, useTopRatedTargets, useTrendingTargets } from '@/features/targets/queries';
import { PendingSyncBanner } from '@/features/reviews/pending-sync-banner';

// How many busy places Home lists before "See all" would take over.
const TRENDING_LIMIT = 5;

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const categories = useCategories();
  const topRated = useTopRatedTargets();
  const trending = useTrendingTargets();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <Logo height={28} />
            </View>
            <Pressable
              onPress={() => router.navigate('/explore')}
              accessibilityRole="search"
              accessibilityLabel={t('nav.search')}
              style={({ pressed }) => [
                styles.searchBar,
                { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Icon name="search" size={20} color="textSecondary" />
              <ThemedText themeColor="textSecondary" numberOfLines={1} style={styles.searchText}>
                {t('search.placeholder')}
              </ThemedText>
            </Pressable>
            {/* Banners sit inside the header so, when there's nothing to
                say, they don't leave an empty gap in the page rhythm. */}
            <PendingSyncBanner />
            <CachedDataBanner query={topRated} />
          </View>

          <DiscoverSection
            query={categories}
            emptyLabel={t('discover.noCategories')}
            gap={Spacing.two}
            placeholder={
              <View style={styles.tileSkeletons}>
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} width={64} height={64} radius={18} />
                ))}
              </View>
            }
            keyExtractor={(category, index) => category.id ?? category.code ?? category.name ?? String(index)}
            renderItem={(category) => (
              <CategoryTile
                name={categoryName(category) ?? t('common.unnamed')}
                code={category.code}
                onPress={() => category.id && router.push(`/category/${category.id}`)}
              />
            )}
          />

          <NearMeSection />

          {/* A new city has no ratings yet: rather than "nothing here"
              rows, these appear once there is something to show. */}
          <DiscoverSection
            title={t('discover.topRated')}
            query={topRated}
            placeholder={<TargetCardSkeletons />}
            keyExtractor={(target, index) => target.id ?? target.slug ?? String(index)}
            renderItem={(target) => (
              <TargetCard target={target} onPress={() => router.push(`/target/${target.slug ?? target.id}`)} />
            )}
          />

          <TrendingList query={trending} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** Places busy with reviews this month, as a short list rather than another carousel. */
function TrendingList({ query }: { query: ReturnType<typeof useTrendingTargets> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (query.isSuccess && query.data.length === 0) return null;
  return (
    <View style={styles.inset}>
      <SectionHeader title={t('discover.trending')} />
      {query.isPending ? (
        <View style={styles.listSkeletons}>
          <Skeleton width="100%" height={72} radius={Radius.md} />
          <Skeleton width="100%" height={72} radius={Radius.md} />
        </View>
      ) : query.isError ? (
        <QueryError onRetry={() => query.refetch()} retrying={query.isRefetching} />
      ) : (
        query.data.slice(0, TRENDING_LIMIT).map((target, index) => (
          <View
            key={target.id ?? target.slug ?? String(index)}
            style={[
              styles.listItem,
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
            ]}>
            <TargetCard
              target={target}
              layout="list"
              badge={target.recent_review_count ? t('discover.thisMonth', { count: target.recent_review_count }) : undefined}
              onPress={() => router.push(`/target/${target.slug ?? target.id}`)}
            />
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  content: {
    gap: 28,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
  },
  header: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  brandRow: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inset: {
    paddingHorizontal: Spacing.four,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
    borderRadius: Radius.button,
    paddingHorizontal: 14,
  },
  searchText: {
    flex: 1,
  },
  tileSkeletons: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  listSkeletons: {
    gap: Spacing.twoHalf,
    marginTop: Spacing.twoHalf,
  },
  listItem: {
    paddingVertical: Spacing.twoHalf,
  },
});
