/**
 * Artwork Studio: an admin replaces the picture of an album or artist, either
 * by uploading one or by choosing one of the candidates the server found.
 *
 * Storage model
 * - Every new choice is re-encoded to a clean JPEG and written to a NEW file,
 *   `user/albums/{id}-{random}.jpg` or `user/artists/{id}-{random}.jpg`, under
 *   the covers directory. nativeCoverVariants caches resized copies beside a
 *   file and never invalidates them, so a fresh name is also the cache-bust.
 * - The entity's override column (userCoverUrl / userHeroUrl) points at it as
 *   `native:user/...`; the automatic column is never touched, so "reset to
 *   automatic" only clears the override.
 * - The previous override file (and its `_w*` variants) is removed once
 *   nothing references it any more. Only files under `user/` are ever removed.
 *
 * Candidates
 * - Found server-side and remembered in Redis for ten minutes, keyed by the
 *   admin and an opaque random id. The browser only ever sees that id, a source
 *   name, a label and a preview address; never a file path or source URL, and
 *   a selection never accepts a client-supplied address.
 *
 * Music files are only ever read, never modified.
 */
import { raiseLibraryRevision } from "./libraryRevision";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { parseFile } from "music-metadata";
import { prisma } from "../utils/db";
import { redisClient } from "../utils/redis";
import { logger } from "../utils/logger";
import { config } from "../config";
import { fetchImageBytes, SafeFetchError } from "../utils/safeImageFetch";
import { effectiveAlbumCover, effectiveArtistHero } from "../utils/effectiveArtwork";
import { getCoversBasePath, getLocalImagePathAsync } from "./imageStorage";
import { isMbid } from "./artistIdentity";
import { coverArtService } from "./coverArt";
import { fanartService } from "./fanart";
import { deezerService } from "./deezer";
import { wikidataService } from "./wikidata";
import { INTERACTIVE_PRIORITY, rateLimiter } from "./rateLimiter";
import { resolveExistingMusicFile } from "../routes/library/trackPath";

export type ArtworkKind = "album" | "artist";

export interface CropRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export type CandidateSource =
    | "current"
    | "embedded"
    | "folder"
    | "coverartarchive"
    | "fanart"
    | "deezer"
    | "wikidata";

export interface ArtworkCandidate {
    candidateId: string;
    source: CandidateSource;
    label: string;
    width?: number;
    height?: number;
    previewUrl: string;
}

export interface CandidateList {
    candidates: ArtworkCandidate[];
    failedSources: CandidateSource[];
}

/** An error with the HTTP status the route should answer with. */
export class ArtworkError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
        this.name = "ArtworkError";
    }
}

/* ── limits ──────────────────────────────────────────────────────────────── */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Source images (embedded, folder, remote) may be a little larger than uploads. */
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
export const MIN_CROP_PIXELS = 200;
const MAX_OUTPUT_EDGE = 2000;
const PREVIEW_EDGE = 600;
const MIN_LOCAL_IMAGE_BYTES = 1000;
const MAX_CANDIDATES = 24;
const CANDIDATE_TTL_SECONDS = 10 * 60;
const LISTING_BUDGET_MS = 8000;
const REMOTE_TIMEOUT_MS = 8000;
const ENTITY_ID = /^[A-Za-z0-9_-]{1,128}$/;
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const ALBUM_IMAGE_NAMES = ["cover", "folder", "front", "album"];

const SHARP_OPTIONS = {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error" as const,
    animated: false,
    autoOrient: true,
};

/* ── image processing ────────────────────────────────────────────────────── */

/**
 * Validate and re-encode an image: JPEG/PNG/WebP only, at most 40 MP, oriented
 * per EXIF, optionally cropped (in oriented source pixels), album covers made
 * square, fitted inside 2000x2000 and written as metadata-free JPEG q88.
 */
export async function renderUserArtwork(
    kind: ArtworkKind,
    bytes: Buffer,
    crop?: CropRect,
    maxBytes = MAX_SOURCE_BYTES,
): Promise<Buffer> {
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
        throw new ArtworkError(400, "Supply a JPEG, PNG or WebP image");
    }
    if (bytes.length > maxBytes) throw new ArtworkError(413, "Image is too large");

    let metadata: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
    try {
        metadata = await sharp(bytes, SHARP_OPTIONS).metadata();
    } catch (error) {
        if (error instanceof Error && /pixel limit/i.test(error.message)) {
            throw new ArtworkError(413, "Image has too many pixels");
        }
        throw new ArtworkError(400, "Invalid or oversized image");
    }
    if (!["jpeg", "png", "webp"].includes(metadata.format ?? "")) {
        throw new ArtworkError(415, "Unsupported image type; use JPEG, PNG or WebP");
    }
    const width = metadata.autoOrient?.width ?? metadata.width ?? 0;
    const height = metadata.autoOrient?.height ?? metadata.height ?? 0;
    if (!width || !height) throw new ArtworkError(400, "Invalid image");
    if (width * height > MAX_INPUT_PIXELS) throw new ArtworkError(413, "Image has too many pixels");

    let region: CropRect | undefined;
    if (crop) {
        validateCrop(crop, width, height);
        region = crop;
    } else if (kind === "album" && width !== height) {
        // Album covers are square: without a crop, take the centre square.
        const edge = Math.min(width, height);
        region = {
            x: Math.floor((width - edge) / 2),
            y: Math.floor((height - edge) / 2),
            width: edge,
            height: edge,
        };
    }

    try {
        let pipeline = sharp(bytes, SHARP_OPTIONS);
        if (region) {
            pipeline = pipeline.extract({ left: region.x, top: region.y, width: region.width, height: region.height });
        }
        if (kind === "album") {
            // A crop that is not quite square still becomes a square cover.
            pipeline = pipeline.resize(MAX_OUTPUT_EDGE, MAX_OUTPUT_EDGE, {
                fit: "cover",
                position: "centre",
                withoutEnlargement: true,
            });
        } else {
            pipeline = pipeline.resize(MAX_OUTPUT_EDGE, MAX_OUTPUT_EDGE, { fit: "inside", withoutEnlargement: true });
        }
        // sharp drops EXIF/ICC/XMP unless asked to keep them.
        return await pipeline.flatten({ background: "#000000" }).jpeg({ quality: 88, progressive: true }).toBuffer();
    } catch {
        throw new ArtworkError(400, "Invalid or oversized image");
    }
}

export function validateCrop(crop: CropRect, width: number, height: number): void {
    const values = [crop.x, crop.y, crop.width, crop.height];
    if (!values.every((v) => Number.isSafeInteger(v) && v >= 0)) {
        throw new ArtworkError(400, "Crop values must be whole, non-negative pixel numbers");
    }
    if (crop.width < MIN_CROP_PIXELS || crop.height < MIN_CROP_PIXELS) {
        throw new ArtworkError(400, `Crop must be at least ${MIN_CROP_PIXELS} pixels wide and high`);
    }
    if (crop.x + crop.width > width || crop.y + crop.height > height) {
        throw new ArtworkError(400, "Crop lies outside the image");
    }
}

/** Crop from `x,y,w,h` query values; undefined when none is given. */
export function parseCropQuery(query: Record<string, unknown>): CropRect | undefined {
    const keys = ["x", "y", "w", "h"] as const;
    const given = keys.filter((k) => query[k] !== undefined);
    if (given.length === 0) return undefined;
    if (given.length !== keys.length) throw new ArtworkError(400, "Crop needs x, y, w and h");
    const numbers = keys.map((k) => {
        const raw = query[k];
        if (typeof raw !== "string" || !/^\d{1,6}$/.test(raw)) {
            throw new ArtworkError(400, "Crop values must be whole, non-negative pixel numbers");
        }
        return parseInt(raw, 10);
    });
    return { x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3] };
}

/* ── storage ─────────────────────────────────────────────────────────────── */

const USER_PREFIX = "native:user/";

function userSubdir(kind: ArtworkKind): string {
    return kind === "album" ? "user/albums" : "user/artists";
}

const USER_ARTWORK_VALUE = /^native:user\/(albums|artists)\/([A-Za-z0-9_-]{1,128})-([a-f0-9]{8})\.jpg$/;

/** Whether `value` is a file this feature wrote for this entity. */
export function isOwnUserArtwork(kind: ArtworkKind, id: string, value: string | null | undefined): boolean {
    if (typeof value !== "string") return false;
    const match = USER_ARTWORK_VALUE.exec(value);
    return !!match && match[1] === (kind === "album" ? "albums" : "artists") && match[2] === id;
}

async function ensureUserDir(kind: ArtworkKind): Promise<string> {
    const base = getCoversBasePath();
    const dir = path.join(base, userSubdir(kind));
    await fs.promises.mkdir(dir, { recursive: true });
    const [root, actual] = await Promise.all([fs.promises.realpath(base), fs.promises.realpath(dir)]);
    if (!actual.startsWith(root + path.sep)) {
        throw new ArtworkError(500, "Artwork storage is misconfigured");
    }
    return actual;
}

async function writeAtomically(dir: string, fileName: string, data: Buffer): Promise<void> {
    const target = path.join(dir, fileName);
    const temporary = path.join(dir, `.${fileName}.${crypto.randomUUID()}.tmp`);
    try {
        await fs.promises.writeFile(temporary, data, { flag: "wx" });
        await fs.promises.rename(temporary, target);
    } finally {
        await fs.promises.rm(temporary, { force: true }).catch(() => undefined);
    }
}

interface EntityArtwork {
    automatic: string | null;
    user: string | null;
}

async function loadEntityArtwork(kind: ArtworkKind, id: string): Promise<EntityArtwork | null> {
    if (kind === "album") {
        const album = await prisma.album.findUnique({ where: { id }, select: { coverUrl: true, userCoverUrl: true } });
        return album ? { automatic: album.coverUrl, user: album.userCoverUrl } : null;
    }
    const artist = await prisma.artist.findUnique({ where: { id }, select: { heroUrl: true, userHeroUrl: true } });
    return artist ? { automatic: artist.heroUrl, user: artist.userHeroUrl } : null;
}

/** Drop cached artwork answers for an entity so the next read sees the change. */
export async function invalidateArtworkCaches(kind: ArtworkKind, id: string): Promise<void> {
    const keys = kind === "artist" ? [`hero:${id}`] : [`album-cover:${id}`];
    // A picture changed: an installed app's cached lists show the old one.
    await raiseLibraryRevision(`${kind} artwork changed`);
    try {
        await redisClient.del(...keys);
    } catch (error) {
        logger.warn(`[ArtworkStudio] Cache invalidation failed for ${kind} ${id}: ${String(error)}`);
    }
}

/**
 * Remove a former override file and its resized variants, but only when it is
 * a file this feature wrote (under `user/`) and no album or artist still uses it.
 */
export async function releaseUserArtworkFile(value: string | null | undefined): Promise<void> {
    if (!value || !value.startsWith(USER_PREFIX)) return;
    try {
        const [albums, artists] = await Promise.all([
            prisma.album.count({ where: { OR: [{ userCoverUrl: value }, { coverUrl: value }] } }),
            prisma.artist.count({ where: { OR: [{ userHeroUrl: value }, { heroUrl: value }] } }),
        ]);
        if (albums > 0 || artists > 0) return;

        const original = await getLocalImagePathAsync(value);
        if (!original) return;
        const userRoot = await fs.promises.realpath(path.join(getCoversBasePath(), "user"));
        if (!original.startsWith(userRoot + path.sep)) return;

        const dir = path.dirname(original);
        const stem = path.parse(original).name;
        const variant = new RegExp(`^${stem.replace(/[^A-Za-z0-9_-]/g, "")}_w\\d+\\.jpg$`);
        const entries = await fs.promises.readdir(dir);
        await Promise.all(
            entries
                .filter((name) => variant.test(name))
                .map((name) => fs.promises.rm(path.join(dir, name), { force: true })),
        );
        await fs.promises.rm(original, { force: true });
    } catch (error) {
        logger.warn(`[ArtworkStudio] Could not remove replaced artwork: ${String(error)}`);
    }
}

export interface StoredArtwork {
    effectiveUrl: string;
    updatedAt: string;
}

/** Validate, re-encode and store an image as the entity's chosen artwork. */
export async function storeUserArtwork(
    kind: ArtworkKind,
    id: string,
    bytes: Buffer,
    crop?: CropRect,
    options: { maxBytes?: number } = {},
): Promise<StoredArtwork> {
    if (!ENTITY_ID.test(id)) throw new ArtworkError(404, `${kind === "album" ? "Album" : "Artist"} not found`);
    if (!(await loadEntityArtwork(kind, id))) {
        throw new ArtworkError(404, `${kind === "album" ? "Album" : "Artist"} not found`);
    }

    const jpeg = await renderUserArtwork(kind, bytes, crop, options.maxBytes ?? MAX_SOURCE_BYTES);
    const dir = await ensureUserDir(kind);
    const fileName = `${id}-${crypto.randomBytes(4).toString("hex")}.jpg`;
    await writeAtomically(dir, fileName, jpeg);
    const value = `native:${userSubdir(kind)}/${fileName}`;

    let previous: string | null = null;
    try {
        previous = await prisma.$transaction(async (tx) => {
            if (kind === "album") {
                const row = await tx.album.findUnique({ where: { id }, select: { userCoverUrl: true } });
                if (!row) throw new ArtworkError(404, "Album not found");
                await tx.album.update({ where: { id }, data: { userCoverUrl: value, hasUserOverrides: true } });
                return row.userCoverUrl;
            }
            const row = await tx.artist.findUnique({ where: { id }, select: { userHeroUrl: true } });
            if (!row) throw new ArtworkError(404, "Artist not found");
            await tx.artist.update({ where: { id }, data: { userHeroUrl: value, hasUserOverrides: true } });
            return row.userHeroUrl;
        });
    } catch (error) {
        // Nothing points at the new file; do not leave it behind.
        await fs.promises.rm(path.join(dir, fileName), { force: true }).catch(() => undefined);
        throw error;
    }

    await invalidateArtworkCaches(kind, id);
    if (previous && previous !== value) await releaseUserArtworkFile(previous);
    return { effectiveUrl: value, updatedAt: new Date().toISOString() };
}

function hasOtherOverrides(fields: Record<string, unknown>): boolean {
    return Object.values(fields).some((value) =>
        Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== "",
    );
}

/** Clear the chosen artwork so the automatic picture shows again. */
export async function resetArtwork(
    kind: ArtworkKind,
    id: string,
): Promise<{ effectiveUrl: string | null; updatedAt: string }> {
    const result = await prisma.$transaction(async (tx) => {
        if (kind === "album") {
            const row = await tx.album.findUnique({
                where: { id },
                select: { coverUrl: true, userCoverUrl: true, displayTitle: true, displayYear: true, userGenres: true },
            });
            if (!row) throw new ArtworkError(404, "Album not found");
            const others = { displayTitle: row.displayTitle, displayYear: row.displayYear, userGenres: row.userGenres };
            await tx.album.update({
                where: { id },
                data: { userCoverUrl: null, hasUserOverrides: hasOtherOverrides(others) },
            });
            return { previous: row.userCoverUrl, effective: effectiveAlbumCover({ coverUrl: row.coverUrl }) };
        }
        const row = await tx.artist.findUnique({
            where: { id },
            select: { heroUrl: true, userHeroUrl: true, displayName: true, userSummary: true, userGenres: true },
        });
        if (!row) throw new ArtworkError(404, "Artist not found");
        const others = { displayName: row.displayName, userSummary: row.userSummary, userGenres: row.userGenres };
        await tx.artist.update({
            where: { id },
            data: { userHeroUrl: null, hasUserOverrides: hasOtherOverrides(others) },
        });
        return { previous: row.userHeroUrl, effective: effectiveArtistHero({ heroUrl: row.heroUrl }) };
    });

    await invalidateArtworkCaches(kind, id);
    await releaseUserArtworkFile(result.previous);
    return { effectiveUrl: result.effective, updatedAt: new Date().toISOString() };
}

/* ── candidates ──────────────────────────────────────────────────────────── */

type CandidateRef =
    | { type: "remote"; url: string; previewUrl?: string; limiter?: "coverart" }
    | { type: "embedded"; trackId: string; index: number; digest: string }
    | { type: "file"; filePath: string; scope: "music" }
    | { type: "native"; value: string };

interface StoredCandidate {
    kind: ArtworkKind;
    entityId: string;
    source: CandidateSource;
    ref: CandidateRef;
}

interface Found {
    source: CandidateSource;
    label: string;
    width?: number;
    height?: number;
    ref: CandidateRef;
}

const candidateKey = (userId: string, candidateId: string) => `artwork:candidate:${userId}:${candidateId}`;

async function readCandidate(userId: string, candidateId: string): Promise<StoredCandidate | null> {
    if (!/^[a-f0-9]{32}$/.test(candidateId)) return null;
    try {
        const raw = await redisClient.get(candidateKey(userId, candidateId));
        return raw ? (JSON.parse(raw) as StoredCandidate) : null;
    } catch {
        return null;
    }
}

/** Run `work` but give up (resolving to undefined) once `deadline` passes. */
function beforeDeadline<T>(work: Promise<T>, deadline: number): Promise<T | undefined> {
    const remaining = Math.max(0, deadline - Date.now());
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(undefined), remaining);
        work.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); reject(error); },
        );
    });
}

async function imageDimensions(bytes: Buffer): Promise<{ width?: number; height?: number }> {
    try {
        const meta = await sharp(bytes, SHARP_OPTIONS).metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) return {};
        return {
            width: meta.autoOrient?.width ?? meta.width,
            height: meta.autoOrient?.height ?? meta.height,
        };
    } catch {
        return {};
    }
}

/**
 * Read an image file beside the music, never following a symlink and never
 * leaving the music folder.
 */
async function readMusicFolderImage(filePath: string): Promise<Buffer | null> {
    const name = path.basename(filePath).toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(path.extname(name))) return null;
    let handle: fs.promises.FileHandle | null = null;
    try {
        const [root, dir] = await Promise.all([
            fs.promises.realpath(config.music.musicPath),
            fs.promises.realpath(path.dirname(filePath)),
        ]);
        if (!dir.startsWith(root + path.sep) && dir !== root) return null;
        handle = await fs.promises.open(
            path.join(dir, path.basename(filePath)),
            fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
        );
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size < MIN_LOCAL_IMAGE_BYTES || stat.size > MAX_SOURCE_BYTES) return null;
        const bytes = await handle.readFile();
        return bytes.length <= MAX_SOURCE_BYTES ? bytes : null;
    } catch {
        return null;
    } finally {
        await handle?.close().catch(() => undefined);
    }
}

async function embeddedPictures(filePath: string): Promise<Array<{ data: Buffer; type?: string }>> {
    const metadata = await parseFile(filePath, { duration: false, skipCovers: false });
    return (metadata.common.picture ?? [])
        .filter((p) => p?.data && p.data.length >= MIN_LOCAL_IMAGE_BYTES && p.data.length <= MAX_SOURCE_BYTES)
        .map((p) => ({ data: Buffer.from(p.data), type: p.type }));
}

async function trackFiles(trackIds: Array<{ id: string; filePath: string }>) {
    const resolved = await Promise.all(
        trackIds.map(async (t) => ({ id: t.id, path: await resolveExistingMusicFile(t.filePath) })),
    );
    return resolved.filter((t): t is { id: string; path: string } => !!t.path);
}

async function findEmbedded(tracks: Array<{ id: string; path: string }>): Promise<Found[]> {
    const found: Found[] = [];
    const seen = new Set<string>();
    for (const track of tracks) {
        let pictures: Array<{ data: Buffer; type?: string }> = [];
        try {
            pictures = await embeddedPictures(track.path);
        } catch {
            continue;
        }
        for (const [index, picture] of pictures.entries()) {
            const digest = crypto.createHash("sha256").update(picture.data).digest("hex");
            if (seen.has(digest)) continue;
            seen.add(digest);
            const dims = await imageDimensions(picture.data);
            if (!dims.width) continue;
            found.push({
                source: "embedded",
                label: picture.type || "Picture",
                ...dims,
                ref: { type: "embedded", trackId: track.id, index, digest },
            });
        }
    }
    return found;
}

async function folderImages(
    directories: string[],
    accept: (directory: string, stem: string) => boolean,
): Promise<Found[]> {
    const found: Found[] = [];
    const seen = new Set<string>();
    for (const directory of directories) {
        let entries: fs.Dirent[];
        try {
            entries = await fs.promises.readdir(directory, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            // Dirent.isFile() is false for symlinks, so links are never offered.
            if (!entry.isFile()) continue;
            const parsed = path.parse(entry.name);
            if (!IMAGE_EXTENSIONS.includes(parsed.ext.toLowerCase())) continue;
            if (!accept(directory, parsed.name.toLowerCase())) continue;
            const filePath = path.join(directory, entry.name);
            if (seen.has(filePath)) continue;
            seen.add(filePath);
            const bytes = await readMusicFolderImage(filePath);
            if (!bytes) continue;
            const dims = await imageDimensions(bytes);
            if (!dims.width) continue;
            // Only the file name is shown, never the folder it sits in.
            found.push({ source: "folder", label: entry.name, ...dims, ref: { type: "file", filePath, scope: "music" } });
        }
    }
    return found;
}

function normalizedName(value: string): string {
    return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function currentCandidate(value: string | null): Found[] {
    if (!value) return [];
    if (value.startsWith("native:")) return [{ source: "current", label: "Current", ref: { type: "native", value } }];
    if (/^https?:\/\//i.test(value)) return [{ source: "current", label: "Current", ref: { type: "remote", url: value } }];
    return [];
}

type SourceTask = { source: CandidateSource; run: () => Promise<Found[]> };

async function albumSources(id: string): Promise<SourceTask[]> {
    const album = await prisma.album.findUnique({
        where: { id },
        select: {
            title: true,
            displayTitle: true,
            rgMbid: true,
            coverUrl: true,
            userCoverUrl: true,
            artist: { select: { name: true } },
            tracks: {
                where: { missingSince: null },
                orderBy: [{ discNumber: { sort: "asc", nulls: "first" } }, { trackNo: "asc" }],
                take: 3,
                select: { id: true, filePath: true },
            },
        },
    });
    if (!album) throw new ArtworkError(404, "Album not found");
    const rgMbid = isMbid(album.rgMbid) ? album.rgMbid : null;
    const title = album.title;
    const artistName = album.artist?.name ?? "";
    const files = trackFiles(album.tracks);

    return [
        { source: "current", run: async () => currentCandidate(effectiveAlbumCover(album)) },
        { source: "embedded", run: async () => findEmbedded(await files) },
        {
            source: "folder",
            run: async () => {
                const dirs = [...new Set((await files).map((t) => path.dirname(t.path)))];
                return folderImages(dirs, (_dir, stem) => ALBUM_IMAGE_NAMES.includes(stem));
            },
        },
        {
            source: "coverartarchive",
            run: async () => {
                if (!rgMbid) return [];
                const images = await coverArtService.listReleaseGroupImages(rgMbid);
                return images.slice(0, 8).map((img) => ({
                    source: "coverartarchive" as const,
                    label: img.front ? "Front" : img.types.join(", ") || "Image",
                    ref: { type: "remote" as const, url: img.url, previewUrl: img.previewUrl, limiter: "coverart" as const },
                }));
            },
        },
        {
            source: "fanart",
            run: async () => {
                if (!rgMbid) return [];
                const images = await fanartService.listAlbumImages(rgMbid);
                return images.slice(0, 6).map((img) => ({
                    source: "fanart" as const,
                    label: img.kind === "cdart" ? "CD art" : "Album cover",
                    ref: { type: "remote" as const, url: img.url, previewUrl: fanartPreview(img.url) },
                }));
            },
        },
        {
            source: "deezer",
            run: async () => {
                if (!artistName || !title) return [];
                const hits = await deezerService.searchAlbumCovers(artistName, title);
                return hits.map((hit) => ({
                    source: "deezer" as const,
                    label: hit.label,
                    width: hit.size,
                    height: hit.size,
                    ref: { type: "remote" as const, url: hit.url, previewUrl: hit.previewUrl },
                }));
            },
        },
    ];
}

async function artistSources(id: string): Promise<SourceTask[]> {
    const artist = await prisma.artist.findUnique({
        where: { id },
        select: { name: true, mbid: true, heroUrl: true, userHeroUrl: true },
    });
    if (!artist) throw new ArtworkError(404, "Artist not found");
    const mbid = isMbid(artist.mbid) ? artist.mbid : null;
    const tracks = await prisma.track.findMany({
        where: { album: { artistId: id }, missingSince: null },
        take: 3,
        select: { id: true, filePath: true },
    });
    const files = trackFiles(tracks);

    return [
        { source: "current", run: async () => currentCandidate(effectiveArtistHero(artist)) },
        {
            source: "folder",
            run: async () => {
                const root = await fs.promises.realpath(config.music.musicPath).catch(() => null);
                if (!root) return [];
                // Every folder between the music root and the tracks, outermost first.
                const dirs = new Set<string>();
                for (const track of await files) {
                    const chain: string[] = [];
                    let dir = path.dirname(track.path);
                    while (dir.startsWith(root + path.sep)) {
                        chain.unshift(dir);
                        dir = path.dirname(dir);
                    }
                    chain.forEach((d) => dirs.add(d));
                }
                const wanted = normalizedName(artist.name);
                // folder.jpg is usually an album cover; only accept it in a folder named after the artist.
                return folderImages([...dirs], (dir, stem) =>
                    stem === "artist" || (stem === "folder" && !!wanted && normalizedName(path.basename(dir)) === wanted),
                );
            },
        },
        {
            source: "fanart",
            run: async () => {
                if (!mbid) return [];
                const images = await fanartService.listArtistImages(mbid);
                return images.slice(0, 8).map((img) => ({
                    source: "fanart" as const,
                    label: img.kind === "artistbackground" ? "Background" : "Thumbnail",
                    ref: { type: "remote" as const, url: img.url, previewUrl: fanartPreview(img.url) },
                }));
            },
        },
        {
            source: "deezer",
            run: async () => {
                const hits = await deezerService.searchArtistImages(artist.name);
                return hits.map((hit) => ({
                    source: "deezer" as const,
                    label: hit.label,
                    width: hit.size,
                    height: hit.size,
                    ref: { type: "remote" as const, url: hit.url, previewUrl: hit.previewUrl },
                }));
            },
        },
        {
            source: "wikidata",
            run: async () => {
                if (!mbid) return [];
                const info = await wikidataService.getArtistInfo(artist.name, mbid, { interactive: true });
                if (info === null) throw new Error("Wikidata did not answer");
                return info.heroUrl
                    ? [{ source: "wikidata" as const, label: "Wikimedia Commons", ref: { type: "remote" as const, url: info.heroUrl } }]
                    : [];
            },
        },
    ];
}

/** fanart.tv serves a smaller copy of every asset under /preview/. */
function fanartPreview(url: string): string | undefined {
    const prefix = "https://assets.fanart.tv/fanart/";
    return url.startsWith(prefix) ? "https://assets.fanart.tv/preview/" + url.slice(prefix.length) : undefined;
}

/**
 * Look for artwork in every source at once, spending at most ~8 s. Sources
 * that fail or run out of time are named in `failedSources`.
 */
export async function listCandidates(
    userId: string,
    kind: ArtworkKind,
    id: string,
    options: { budgetMs?: number } = {},
): Promise<CandidateList> {
    if (!ENTITY_ID.test(id)) throw new ArtworkError(404, `${kind === "album" ? "Album" : "Artist"} not found`);
    const tasks = kind === "album" ? await albumSources(id) : await artistSources(id);
    const deadline = Date.now() + (options.budgetMs ?? LISTING_BUDGET_MS);

    const failedSources: CandidateSource[] = [];
    const results = await Promise.all(
        tasks.map(async (task) => {
            try {
                const found = await beforeDeadline(task.run(), deadline);
                if (found === undefined) {
                    failedSources.push(task.source);
                    return [];
                }
                return found;
            } catch (error) {
                logger.debug(`[ArtworkStudio] ${task.source} failed for ${kind} ${id}: ${String(error)}`);
                failedSources.push(task.source);
                return [];
            }
        }),
    );

    // Same remote picture from two sources (or the current one) is offered once.
    const seenUrls = new Set<string>();
    const found = results.flat().filter((item) => {
        if (item.ref.type !== "remote") return true;
        if (seenUrls.has(item.ref.url)) return false;
        seenUrls.add(item.ref.url);
        return true;
    }).slice(0, MAX_CANDIDATES);

    const candidates: ArtworkCandidate[] = [];
    if (found.length > 0) {
        const pipeline = redisClient.multi();
        for (const item of found) {
            const candidateId = crypto.randomBytes(16).toString("hex");
            const stored: StoredCandidate = { kind, entityId: id, source: item.source, ref: item.ref };
            pipeline.setex(candidateKey(userId, candidateId), CANDIDATE_TTL_SECONDS, JSON.stringify(stored));
            candidates.push({
                candidateId,
                source: item.source,
                label: item.label,
                ...(item.width ? { width: item.width } : {}),
                ...(item.height ? { height: item.height } : {}),
                previewUrl: `/api/enrichment/artwork/candidates/${candidateId}/preview`,
            });
        }
        try {
            await pipeline.exec();
        } catch (error) {
            logger.warn(`[ArtworkStudio] Could not remember candidates: ${String(error)}`);
            throw new ArtworkError(503, "Artwork candidates are unavailable right now");
        }
    }

    const order: CandidateSource[] = tasks.map((t) => t.source);
    failedSources.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return { candidates, failedSources };
}

/** Previews are small, but several at once from remote hosts should queue. */
const MAX_ACTIVE_PREVIEWS = 4;
let activePreviews = 0;
const previewWaiters: Array<() => void> = [];

async function withPreviewSlot<T>(work: () => Promise<T>): Promise<T> {
    if (activePreviews >= MAX_ACTIVE_PREVIEWS) {
        await new Promise<void>((resolve) => previewWaiters.push(resolve));
    } else {
        activePreviews++;
    }
    try {
        return await work();
    } finally {
        const next = previewWaiters.shift();
        if (next) next();
        else activePreviews--;
    }
}

function mapFetchError(error: unknown): never {
    if (error instanceof ArtworkError) throw error;
    if (error instanceof SafeFetchError) {
        if (error.reason === "blocked") throw new ArtworkError(400, "This image source is not allowed");
        if (error.reason === "too_large") throw new ArtworkError(413, "The chosen image is too large");
        if (error.reason === "not_image") throw new ArtworkError(415, "The chosen source did not return an image");
    }
    throw new ArtworkError(502, "Could not fetch the chosen image");
}

async function remoteBytes(ref: Extract<CandidateRef, { type: "remote" }>, url: string): Promise<Buffer> {
    const fetchIt = () => fetchImageBytes(url, { timeoutMs: REMOTE_TIMEOUT_MS, maxBytes: MAX_SOURCE_BYTES, maxRedirects: 3 });
    try {
        const { bytes } = ref.limiter
            ? await rateLimiter.execute(ref.limiter, fetchIt, { priority: INTERACTIVE_PRIORITY, skipRetry: true })
            : await fetchIt();
        return bytes;
    } catch (error) {
        mapFetchError(error);
    }
}

async function candidateBytes(stored: StoredCandidate, purpose: "preview" | "select"): Promise<Buffer> {
    const { ref } = stored;
    if (ref.type === "remote") {
        return remoteBytes(ref, purpose === "preview" && ref.previewUrl ? ref.previewUrl : ref.url);
    }
    if (ref.type === "native") {
        const file = await getLocalImagePathAsync(ref.value);
        if (!file) throw new ArtworkError(404, "Image no longer exists");
        const stat = await fs.promises.stat(file);
        if (stat.size > MAX_SOURCE_BYTES) throw new ArtworkError(413, "Image is too large");
        return fs.promises.readFile(file);
    }
    if (ref.type === "file") {
        const bytes = await readMusicFolderImage(ref.filePath);
        if (!bytes) throw new ArtworkError(404, "Image no longer exists");
        return bytes;
    }
    // Embedded: re-read the track, and only accept the very picture listed.
    const track = await prisma.track.findUnique({ where: { id: ref.trackId }, select: { filePath: true } });
    const file = track ? await resolveExistingMusicFile(track.filePath) : null;
    if (!file) throw new ArtworkError(404, "Image no longer exists");
    const pictures = await embeddedPictures(file).catch(() => []);
    const picture = pictures[ref.index];
    if (!picture || crypto.createHash("sha256").update(picture.data).digest("hex") !== ref.digest) {
        throw new ArtworkError(404, "Image no longer exists");
    }
    return picture.data;
}

/** A ≤600 px JPEG of a listed candidate, for the admin who listed it. */
export async function previewCandidate(userId: string, candidateId: string): Promise<Buffer> {
    const stored = await readCandidate(userId, candidateId);
    if (!stored) throw new ArtworkError(404, "Candidate not found or expired");
    return withPreviewSlot(async () => {
        const bytes = await candidateBytes(stored, "preview");
        try {
            const meta = await sharp(bytes, SHARP_OPTIONS).metadata();
            if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) {
                throw new ArtworkError(415, "Unsupported image type");
            }
            return await sharp(bytes, SHARP_OPTIONS)
                .resize(PREVIEW_EDGE, PREVIEW_EDGE, { fit: "inside", withoutEnlargement: true })
                .flatten({ background: "#000000" })
                .jpeg({ quality: 80 })
                .toBuffer();
        } catch (error) {
            if (error instanceof ArtworkError) throw error;
            throw new ArtworkError(415, "Unsupported image");
        }
    });
}

/** Store a listed candidate (resolved server-side) as the entity's artwork. */
export async function selectCandidate(
    userId: string,
    kind: ArtworkKind,
    id: string,
    candidateId: string,
    crop?: CropRect,
): Promise<StoredArtwork> {
    const stored = await readCandidate(userId, candidateId);
    if (!stored || stored.kind !== kind || stored.entityId !== id) {
        throw new ArtworkError(404, "Candidate not found or expired");
    }
    const bytes = await candidateBytes(stored, "select");
    return storeUserArtwork(kind, id, bytes, crop, { maxBytes: MAX_SOURCE_BYTES });
}
