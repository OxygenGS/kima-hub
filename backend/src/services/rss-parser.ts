import { safeMediaMime } from "../utils/audioMime";
import Parser from "rss-parser";
import { safeAxiosGet, MAX_FEED_BYTES } from "../utils/safeHttp";
import { logger } from "../utils/logger";
import { APP_VERSION } from "../config";

/** The most episodes taken from one feed. */
export const MAX_FEED_EPISODES = 10_000;

/** The largest value a 32-bit database column holds: an episode's length, number and season. */
const INT4_MAX = 2147483647;

/**
 * A feed's figure when it is a whole number from `min` to `max`, else undefined. A feed's figures are its word, not a
 * fact: one with a fraction or trailing text, below `min` or past what is stored counts as unknown, and never stops
 * its episode being stored.
 */
export function feedWhole(text: unknown, min: number, max: number): number | undefined {
    const n = typeof text === "string" && /^\s*\d+\s*$/.test(text) ? Number(text) : NaN;
    return Number.isSafeInteger(n) && n >= min && n <= max ? n : undefined;
}

/** An item's date; one that is missing, unreadable or outside years 1-9999 (which the database refuses) takes today's. */
export function feedDate(text: unknown): Date {
    const parsed = typeof text === "string" && text ? new Date(text) : null;
    const year = parsed ? parsed.getUTCFullYear() : NaN;
    return parsed && year >= 1 && year <= 9999 ? parsed : new Date();
}

/**
 * Every string in a parsed feed with each lone surrogate (an entity such as `&#xD800;`) made U+FFFD: the database
 * refuses one, and one bad title must not lose a show's new episodes.
 */
export function wellFormed<T>(value: T): T {
    if (typeof value === "string") {
        return value.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD") as T;
    }
    if (Array.isArray(value)) return value.map(wellFormed) as T;
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, wellFormed(v)])) as T;
    }
    return value;
}

interface RSSPodcast {
    title: string;
    author?: string;
    description?: string;
    imageUrl?: string;
    language?: string;
    explicit?: boolean;
    itunesId?: string;
}

interface RSSEpisode {
    guid: string;
    title: string;
    description?: string;
    audioUrl: string;
    duration: number; // seconds
    publishedAt: Date;
    episodeNumber?: number;
    season?: number;
    imageUrl?: string;
    fileSize?: number; // bytes
    mimeType?: string;
}

interface ParsedPodcastFeed {
    podcast: RSSPodcast;
    episodes: RSSEpisode[];
}

interface FeedFetchOptions {
    etag?: string | null;
    lastModified?: string | null;
}

interface FeedFetchResult extends ParsedPodcastFeed {
    notModified: false;
    etag?: string;
    lastModified?: string;
}

interface FeedNotModifiedResult {
    notModified: true;
}

type ParseFeedResult = FeedFetchResult | FeedNotModifiedResult;

class RSSParserService {
    private parser: Parser;

    constructor() {
        this.parser = new Parser({
            customFields: {
                feed: [
                    ["itunes:author", "itunesAuthor"] as any,
                    ["itunes:image", "itunesImage"] as any,
                    ["itunes:explicit", "itunesExplicit"] as any,
                    ["itunes:type", "itunesType"] as any,
                ],
                item: [
                    ["itunes:author", "itunesAuthor"] as any,
                    ["itunes:duration", "itunesDuration"] as any,
                    ["itunes:image", "itunesImage"] as any,
                    ["itunes:episode", "itunesEpisode"] as any,
                    ["itunes:season", "itunesSeason"] as any,
                    ["itunes:explicit", "itunesExplicit"] as any,
                ],
            },
        });
    }

    /**
     * Parse an RSS podcast feed from a URL with optional conditional GET support.
     * When etag/lastModified options are provided, sends If-None-Match / If-Modified-Since
     * headers. Returns { notModified: true } on 304.
     */
    async parseFeed(feedUrl: string, options?: FeedFetchOptions): Promise<ParseFeedResult> {
        try {
            logger.debug(`[RSS PARSER] Fetching feed: ${feedUrl}`);

            const headers: Record<string, string> = {
                "User-Agent": `Kima/${APP_VERSION} (+https://github.com/Chevron7Locked/kima-hub; podcast aggregator)`,
                "Accept": "application/rss+xml, application/xml, text/xml, */*",
                "Accept-Encoding": "gzip, deflate",
            };

            if (options?.etag) {
                headers["If-None-Match"] = options.etag;
            }
            if (options?.lastModified) {
                headers["If-Modified-Since"] = options.lastModified;
            }

            // Every redirect hop is SSRF-checked and the body is capped, so a
            // feed cannot bounce the server inward or exhaust its memory.
            const response = await safeAxiosGet(feedUrl, {
                headers,
                timeout: 30000,
                maxRedirects: 5,
                maxContentLength: MAX_FEED_BYTES,
                maxBodyLength: MAX_FEED_BYTES,
                validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
                responseType: "text",
            });

            if (response.status === 304) {
                logger.debug(`   Feed not modified (304)`);
                return { notModified: true };
            }

            const xml = typeof response.data === "string" ? response.data : String(response.data);
            // XML allows no NUL character and Postgres text refuses one, so a feed carrying it loses it here.
            const feed = wellFormed(await this.parser.parseString(xml.replace(/\u0000/g, "")));

            // Extract podcast metadata
            const podcast: RSSPodcast = {
                title: feed.title || "Unknown Podcast",
                author: (feed as any).itunesAuthor || feed.author || undefined,
                description: feed.description || undefined,
                imageUrl: this.extractImageUrl(feed),
                language: feed.language || undefined,
                explicit: this.parseExplicit((feed as any).itunesExplicit),
                itunesId: this.extractItunesId(feed),
            };

            logger.debug(`   Podcast: ${podcast.title}`);
            logger.debug(`   Author: ${podcast.author || "Unknown"}`);
            logger.debug(`   Episodes found: ${feed.items?.length || 0}`);

            // Extract episodes
            // Feeds list the newest first. No real show comes near this; a made-up feed stops here.
            const episodes: RSSEpisode[] = (feed.items || [])
                .slice(0, MAX_FEED_EPISODES)
                .map((item) => {
                    try {
                        // Find audio enclosure
                        const audioEnclosure = this.findAudioEnclosure(item);
                        if (!audioEnclosure) {
                            logger.warn(
                                ` Skipping episode "${item.title}" - no audio found`
                            );
                            return null;
                        }

                        const episode: RSSEpisode = {
                            // An item's identity: its guid, else its link, else its title, else its audio
                            // address. An item without audio was refused above, so none shares an empty guid.
                            guid: item.guid || item.link || item.title || audioEnclosure.url,
                            title: item.title || "Unknown Episode",
                            description:
                                item.content ||
                                item.contentSnippet ||
                                undefined,
                            audioUrl: audioEnclosure.url,
                            duration: this.parseDuration(
                                (item as any).itunesDuration
                            ),
                            publishedAt: feedDate(item.pubDate),
                            episodeNumber: feedWhole((item as any).itunesEpisode, 0, INT4_MAX),
                            season: feedWhole((item as any).itunesSeason, 0, INT4_MAX),
                            imageUrl:
                                this.extractImageUrl(item) ||
                                podcast.imageUrl ||
                                undefined,
                            // 0 is how many feeds say "not known".
                            fileSize: feedWhole(audioEnclosure.length, 1, Number.MAX_SAFE_INTEGER),
                            mimeType: safeMediaMime(audioEnclosure.type),
                        };

                        return episode;
                    } catch (error: any) {
                        logger.error(
                            `    Error parsing episode "${item.title}":`,
                            error.message
                        );
                        return null;
                    }
                })
                .filter((ep): ep is RSSEpisode => ep !== null);

            logger.debug(`   Successfully parsed ${episodes.length} episodes`);

            return {
                notModified: false,
                podcast,
                episodes,
                etag: response.headers["etag"] || undefined,
                lastModified: response.headers["last-modified"] || undefined,
            };
        } catch (error: any) {
            logger.error(
                `\n [RSS PARSER] Failed to parse feed:`,
                error.message
            );
            throw new Error(`Failed to parse podcast feed: ${error.message}`);
        }
    }

    /**
     * Extract image URL from feed/item
     */
    private extractImageUrl(data: any): string | undefined {
        // Try iTunes image first
        if (data.itunesImage) {
            if (typeof data.itunesImage === "string") {
                return data.itunesImage;
            }
            if (data.itunesImage.href) {
                return data.itunesImage.href;
            }
            if (data.itunesImage.$ && data.itunesImage.$.href) {
                return data.itunesImage.$.href;
            }
        }

        // Try standard image field
        if (data.image) {
            if (typeof data.image === "string") {
                return data.image;
            }
            if (data.image.url) {
                return data.image.url;
            }
        }

        return undefined;
    }

    /**
     * Find audio enclosure in episode
     */
    private findAudioEnclosure(
        item: any
    ): { url: string; type?: string; length?: string } | null {
        const candidates = [
            item.enclosure,
            ...(Array.isArray(item.enclosures) ? item.enclosures : []),
        ].filter(Boolean);
        for (const enc of candidates) {
            if (enc.url && this.isAudioMimeType(enc.type)) {
                return {
                    url: enc.url,
                    type: enc.type,
                    length: enc.length,
                };
            }
        }

        return null;
    }

    /**
     * Check if MIME type is audio
     */
    private isAudioMimeType(mimeType?: string): boolean {
        if (!mimeType) return false;
        // The type itself, without parameters: "text/html; x=mpeg" is not audio.
        const type = mimeType.split(";")[0].trim().toLowerCase();
        return (
            type.startsWith("audio/") ||
            type === "video/mpeg" ||
            type === "video/mp4" ||
            /^[a-z]+\/(x-)?(mpeg|mp3|m4a)$/.test(type)
        );
    }

    /**
     * Parse iTunes duration format
     * Supports: "HH:MM:SS", "MM:SS", or just seconds
     */
    private parseDuration(duration?: string): number {
        // A length with a fraction ("2400.5") is read; one that is unreadable or past storing is unknown.
        const parts = typeof duration === "string"
            ? duration.trim().match(/^(?:(\d+):)?(?:(\d+):)?(\d+)(?:\.\d+)?$/)
            : null;
        if (!parts) return 0;
        const seconds = parts
            .slice(1)
            .reduce((total, p) => (p === undefined ? total : total * 60 + Number(p)), 0);
        return seconds <= INT4_MAX ? seconds : 0;
    }

    /**
     * Parse explicit flag
     */
    private parseExplicit(explicit?: string): boolean {
        if (!explicit) return false;
        const lower = explicit.toLowerCase();
        return lower === "yes" || lower === "true" || lower === "explicit";
    }

    /**
     * Extract iTunes ID from feed
     */
    private extractItunesId(feed: any): string | undefined {
        // Try to extract from feed link (e.g., https://podcasts.apple.com/us/podcast/podcast-name/id123456789)
        if (feed.link) {
            const match = feed.link.match(/\/id(\d+)/);
            if (match) {
                return match[1];
            }
        }

        // Try from feed image URL
        if (feed.image?.url) {
            const match = feed.image.url.match(/\/id(\d+)/);
            if (match) {
                return match[1];
            }
        }

        return undefined;
    }
}

export const rssParserService = new RSSParserService();
