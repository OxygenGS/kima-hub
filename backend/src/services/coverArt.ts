import axios from "axios";
import { logger } from "../utils/logger";
import { redisClient } from "../utils/redis";
import { INTERACTIVE_PRIORITY, rateLimiter } from "./rateLimiter";

class CoverArtService {
    private readonly baseUrl = "https://coverartarchive.org";

    private async cacheResult(cacheKey: string, ttlSeconds: number, value: string): Promise<void> {
        try {
            await redisClient.setex(cacheKey, ttlSeconds, value);
        } catch (err) {
            logger.warn("Redis set error:", err);
        }
    }

    async getCoverArt(rgMbid: string): Promise<string | null> {
        const cacheKey = `caa:${rgMbid}`;

        try {
            const cached = await redisClient.get(cacheKey);
            if (cached === "NOT_FOUND") return null; // Cached negative result
            if (cached) return cached;
        } catch (err) {
            logger.warn("Redis get error:", err);
        }

        try {
            // Use rate limiter to prevent overwhelming Cover Art Archive
            const response = await rateLimiter.execute("coverart", () =>
                axios.get(`${this.baseUrl}/release-group/${rgMbid}`, {
                    // The Cover Art Archive is slow; cold responses often exceed axios's default.
                    timeout: 15000,
                })
            );

            const images = response.data.images || [];
            const frontImage =
                images.find((img: any) => img.front) || images[0];

            if (frontImage) {
                const coverUrl =
                    frontImage.thumbnails?.large || frontImage.image;

                await this.cacheResult(cacheKey, 2592000, coverUrl); // 30 days
                return coverUrl;
            }

            await this.cacheResult(cacheKey, 604800, "NOT_FOUND"); // 7 days
        } catch (error: any) {
            if (error.response?.status === 404) {
                await this.cacheResult(cacheKey, 604800, "NOT_FOUND"); // 7 days
                return null;
            }
            // Anything but a 404 is a failed request, not "no cover".
            logger.warn(`Cover art error for ${rgMbid}:`, error.message);
            throw error;
        }

        return null;
    }

    /**
     * Every image the Cover Art Archive holds for a release group, front
     * covers first, for an admin choosing artwork. Rate-limited like
     * getCoverArt; a 404 is an empty list, any other failure throws.
     */
    async listReleaseGroupImages(rgMbid: string): Promise<CoverArtArchiveImage[]> {
        const cacheKey = `caa:list:${rgMbid}`;
        try {
            const cached = await redisClient.get(cacheKey);
            if (cached) return JSON.parse(cached) as CoverArtArchiveImage[];
        } catch {
            // A cache miss costs one request.
        }

        let images: any[] = [];
        try {
            const response = await rateLimiter.execute(
                "coverart",
                () => axios.get(`${this.baseUrl}/release-group/${rgMbid}`, { timeout: 8000 }),
                { priority: INTERACTIVE_PRIORITY },
            );
            images = Array.isArray(response.data?.images) ? response.data.images : [];
        } catch (error: any) {
            if (error.response?.status !== 404) throw error;
        }

        const listed: CoverArtArchiveImage[] = images
            .filter((img) => typeof img?.image === "string")
            .map((img) => ({
                url: img.image as string,
                previewUrl: (img.thumbnails?.["500"] || img.thumbnails?.large || img.image) as string,
                front: img.front === true,
                types: Array.isArray(img.types) ? img.types.filter((t: unknown) => typeof t === "string") : [],
            }))
            .sort((a, b) => Number(b.front) - Number(a.front));
        await this.cacheResult(cacheKey, 24 * 60 * 60, JSON.stringify(listed));
        return listed;
    }
}

export interface CoverArtArchiveImage {
    url: string;
    previewUrl: string;
    front: boolean;
    types: string[];
}

export const coverArtService = new CoverArtService();
