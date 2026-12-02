import { Mic2 } from "lucide-react";
import { MediaCard } from "@/components/cards/MediaCard";
import { cascadeStyle } from "@/lib/motion";
import { Podcast } from "../types";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n/language-context";

interface LibraryPodcastsGridProps {
    podcasts: Podcast[];
}

export function LibraryPodcastsGrid({ podcasts }: LibraryPodcastsGridProps) {
    const { t } = useLanguage();
    return (
        <div className="grid-media" data-tv-section="search-results-podcasts" style={cascadeStyle(Math.min(podcasts.length, 6))}>
            {podcasts.slice(0, 6).map((podcast, index) => {
                const subtitle =
                    podcast.episodeCount && podcast.episodeCount > 0
                        ? `${podcast.author || t("Podcast")} • ${podcast.episodeCount} ${t(podcast.episodeCount === 1 ? "episode" : "episodes")}`
                        : podcast.author || t("Podcast");

                return (
                    <MediaCard
                        key={podcast.id}
                        href={`/podcasts/${podcast.id}`}
                        title={podcast.title}
                        subtitle={subtitle}
                        imageUrl={
                            podcast.imageUrl
                                ? api.getCoverArtUrl(podcast.imageUrl, 200)
                                : null
                        }
                        fallbackIcon={Mic2}
                        type="podcast"
                        index={index}
                    />
                );
            })}
        </div>
    );
}
