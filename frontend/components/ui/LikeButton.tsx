"use client";

import type { MouseEvent } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { useLikedTracks } from "@/hooks/useLikedTracks";

interface LikeButtonProps {
    /** The library track; with none there is nothing to like and nothing is drawn. */
    trackId: string | null | undefined;
    className: string;
    iconClassName: string;
    idleClassName: string;
    activeClassName: string;
}

/** A heart for one track. Liked tracks are the "starred" songs of a Subsonic client and the hearts of the apps. */
export function LikeButton({ trackId, className, iconClassName, idleClassName, activeClassName }: LikeButtonProps) {
    const { t } = useLanguage();
    const { isLiked, toggle, ready } = useLikedTracks();

    if (!trackId) return null;
    const liked = isLiked(trackId);

    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
        // Inside a row that plays on click: the heart must not start the track.
        event.stopPropagation();
        toggle(trackId);
    };

    return (
        <button
            type="button"
            onClick={handleClick}
            onDoubleClick={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
            disabled={!ready}
            className={cn(className, liked ? activeClassName : idleClassName)}
            aria-label={t(liked ? "Unlike" : "Like")}
            aria-pressed={liked}
            title={t(liked ? "Unlike" : "Like")}
        >
            <Heart className={cn(iconClassName, liked && "fill-current")} aria-hidden="true" />
        </button>
    );
}
