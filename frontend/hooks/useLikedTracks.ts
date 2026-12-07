"use client";

import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const likedTrackIdsKey = ["liked-track-ids"] as const;

type LikedIds = { ids: string[]; total: number };

/**
 * Which tracks the account likes, and a way to change that. A like is the same row a Subsonic client
 * shows as a star and the installed apps show as a heart, so all three stay in step.
 *
 * The heart turns at once and is put back if the server refuses.
 */
export function useLikedTracks() {
    const client = useQueryClient();
    const { data } = useQuery({
        queryKey: likedTrackIdsKey,
        queryFn: () => api.getLikedTrackIds(),
        staleTime: 60_000,
    });
    const liked = useMemo(() => new Set(data?.ids ?? []), [data]);

    const change = useMutation({
        mutationFn: ({ trackId, like }: { trackId: string; like: boolean }) =>
            like ? api.likeTrack(trackId) : api.unlikeTrack(trackId),
        onMutate: async ({ trackId, like }) => {
            await client.cancelQueries({ queryKey: likedTrackIdsKey });
            const before = client.getQueryData<LikedIds>(likedTrackIdsKey);
            const ids = (before?.ids ?? []).filter((id) => id !== trackId);
            if (like) ids.unshift(trackId);
            client.setQueryData<LikedIds>(likedTrackIdsKey, { ids, total: ids.length });
            return { before };
        },
        onError: (_error, _change, context) => {
            client.setQueryData(likedTrackIdsKey, context?.before);
        },
        onSettled: () => {
            void client.invalidateQueries({ queryKey: likedTrackIdsKey });
        },
    });
    const { mutate } = change;

    const isLiked = useCallback((trackId: string | null | undefined) => !!trackId && liked.has(trackId), [liked]);
    const toggle = useCallback(
        (trackId: string) => mutate({ trackId, like: !liked.has(trackId) }),
        [mutate, liked],
    );

    return { isLiked, toggle, ready: data !== undefined };
}
