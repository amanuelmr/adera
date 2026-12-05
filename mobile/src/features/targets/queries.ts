import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiClient, unwrap, unwrapList, ApiError } from '@/api/client';
import { enqueueHelpfulVote } from '@/features/reviews/offline-queue';

export type ReviewSort = 'newest' | 'highest' | 'lowest' | 'most_helpful';

export type ReviewFilters = {
  sort: ReviewSort;
  rating?: number;
};

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => unwrapList(await apiClient.GET('/api/v1/categories')),
  });
}

export function useTopRatedTargets() {
  return useQuery({
    queryKey: ['targets', 'top-rated'],
    queryFn: async () => unwrapList(await apiClient.GET('/api/v1/targets/top-rated')),
  });
}

/** Best-first within one category — a single ranked page (max 50, no cursor), like search. */
export function useCategoryTargets(categoryId: string | undefined) {
  return useQuery({
    enabled: !!categoryId,
    queryKey: ['targets', 'top-rated', categoryId],
    queryFn: async () =>
      unwrapList(
        await apiClient.GET('/api/v1/targets/top-rated', { params: { query: { category: categoryId!, limit: 50 } } })
      ),
  });
}

export function useTrendingTargets() {
  return useQuery({
    queryKey: ['targets', 'trending'],
    queryFn: async () => unwrapList(await apiClient.GET('/api/v1/targets/trending')),
  });
}

export function useNearbyTargets(coords: { latitude: number; longitude: number } | undefined) {
  return useQuery({
    enabled: !!coords,
    // Rounded to ~100m so GPS jitter between renders doesn't invalidate the
    // cache on every read — this is a ranked list like top-rated/trending,
    // not a trust-critical aggregate, so the 5-minute default staleTime applies.
    queryKey: ['targets', 'nearby', coords && Math.round(coords.latitude * 1000), coords && Math.round(coords.longitude * 1000)],
    queryFn: async () =>
      unwrapList(
        await apiClient.GET('/api/v1/targets/nearby', {
          params: { query: { lat: coords!.latitude, lng: coords!.longitude } },
        })
      ),
  });
}

export function useTarget(idOrSlug: string) {
  return useQuery({
    queryKey: ['targets', 'detail', idOrSlug],
    queryFn: async () =>
      unwrap(await apiClient.GET('/api/v1/targets/{idOrSlug}', { params: { path: { idOrSlug } } })).data,
  });
}

export function useTargetStats(targetId: string | undefined) {
  return useQuery({
    // Trust-critical numbers are network-first, never served stale without a
    // label (docs/mobile-plan.md §5) — staleTime 0 overrides the 5-minute
    // default so every mount/refocus refetches rather than showing a cached
    // aggregate silently.
    staleTime: 0,
    enabled: !!targetId,
    queryKey: ['targets', 'stats', targetId],
    queryFn: async () =>
      unwrap(await apiClient.GET('/api/v1/targets/{id}/stats', { params: { path: { id: targetId! } } })).data,
  });
}

export function useRealityCheck(targetId: string | undefined) {
  return useQuery({
    // Same trust-critical, network-first rule as useTargetStats — this is
    // exactly the kind of aggregate the docs warn against showing stale.
    staleTime: 0,
    enabled: !!targetId,
    queryKey: ['targets', 'reality-check', targetId],
    queryFn: async () =>
      unwrap(await apiClient.GET('/api/v1/targets/{id}/reality-check', { params: { path: { id: targetId! } } })).data,
  });
}

export function useTargetReviews(targetId: string | undefined, filters: ReviewFilters) {
  return useInfiniteQuery({
    enabled: !!targetId,
    queryKey: ['targets', 'reviews', targetId, filters],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const result = unwrap(
        await apiClient.GET('/api/v1/targets/{id}/reviews', {
          params: {
            path: { id: targetId! },
            query: { sort: filters.sort, rating: filters.rating, cursor: pageParam },
          },
        })
      );
      return result;
    },
    getNextPageParam: (lastPage) => (lastPage.meta?.has_more ? lastPage.meta.next_cursor : undefined),
  });
}

export function useToggleHelpful(targetId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reviewId, voted }: { reviewId: string; voted: boolean }) => {
      try {
        unwrap(
          await (voted
            ? apiClient.DELETE('/api/v1/reviews/{id}/helpful', { params: { path: { id: reviewId } } })
            : apiClient.PUT('/api/v1/reviews/{id}/helpful', { params: { path: { id: reviewId } } }))
        );
      } catch (err) {
        if (err instanceof ApiError) throw err; // a real rejection — surface it, don't queue a retry that will just fail again
        // Network failure — safe to queue since the vote is idempotent and last-write-wins.
        await enqueueHelpfulVote(reviewId, !voted);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['targets', 'reviews', targetId] });
    },
  });
}
