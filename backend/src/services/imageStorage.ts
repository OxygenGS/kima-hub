/**
 * Image Storage Service
 *
 * Downloads and stores images locally for fast serving.
 * Images are stored in the covers directory and served directly from disk.
 */

import fs from "fs";
import path from "path";
import { logger } from "../utils/logger";
import { randomUUID } from "crypto";
import { config } from "../config";
import { fetchImageBytes } from "../utils/safeImageFetch";

const ARTIST_IMAGES_DIR = "artists";
const ALBUM_IMAGES_DIR = "albums";
const MAX_STORED_IMAGE_BYTES = 15 * 1024 * 1024;
const STORED_IMAGE_TIMEOUT_MS = 15_000;

/**
 * Get the base covers directory path
 */
export function getCoversBasePath(): string {
    return path.join(config.music.transcodeCachePath, "../covers");
}

/**
 * Ensure the covers directory exists
 */
function ensureCoversDir(subdir: string): string {
    const dirPath = path.join(getCoversBasePath(), subdir);
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
        logger.debug(`[ImageStorage] Created directory: ${dirPath}`);
    }
    return dirPath;
}

/** The path under the covers directory, or null when it escapes that directory. */
function resolveInCoversDir(relativePath: string): string | null {
    const basePath = getCoversBasePath();
    const resolvedBase = path.resolve(basePath);
    const fullPath = path.resolve(basePath, relativePath);
    if (!fullPath.startsWith(resolvedBase + path.sep) && fullPath !== resolvedBase) {
        return null;
    }
    return fullPath;
}

/**
 * Read-only cover paths must stay inside the physical covers directory, not
 * merely inside it lexically. A symlink can otherwise make a native: URL or
 * cached resized filename open a private file outside that directory.
 * Unlike resolveInCoversDir, this helper requires an existing regular file.
 */
export function getCanonicalCoverFilePath(filePath: string): string | null {
    try {
        const root = fs.realpathSync(getCoversBasePath());
        const actual = fs.realpathSync(filePath);
        if (!actual.startsWith(root + path.sep)) return null;
        if (!fs.statSync(actual).isFile()) return null;
        return actual;
    } catch {
        return null;
    }
}

/** `<name>_w<width>.jpg` siblings of a native cover file. */
export function nativeVariantPattern(originalPath: string): RegExp {
    const stem = path.parse(originalPath).name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${stem}_w\\d+\\.jpg$`);
}

/**
 * Delete every resized variant of a cover, for callers that overwrite the
 * original in place. Missing files and directories are not an error.
 */
export async function removeNativeCoverVariants(originalPath: string): Promise<void> {
    const dir = path.dirname(originalPath);
    const pattern = nativeVariantPattern(originalPath);
    let names: string[];
    try {
        names = await fs.promises.readdir(dir);
    } catch {
        return;
    }
    await Promise.all(
        names
            .filter((name) => pattern.test(name))
            .map((name) => fs.promises.rm(path.join(dir, name), { force: true }).catch(() => undefined)),
    );
}

/**
 * Download an image from URL and save locally
 * Returns the native path (e.g., "native:artists/artistId.jpg") or null on failure
 */
export async function downloadAndStoreImage(
    url: string,
    id: string,
    type: "artist" | "album"
): Promise<string | null> {
    if (!url) return null;

    const subdir = type === "artist" ? ARTIST_IMAGES_DIR : ALBUM_IMAGES_DIR;
    const dirPath = ensureCoversDir(subdir);
    const filename = `${id}.jpg`;
    const filePath = path.join(dirPath, filename);

    try {
        logger.debug(`[ImageStorage] Downloading ${type} image: ${url.substring(0, 60)}...`);

        // SSRF-checked on every redirect hop, with a deadline and a byte cap.
        const { bytes } = await fetchImageBytes(url, {
            timeoutMs: STORED_IMAGE_TIMEOUT_MS,
            maxBytes: MAX_STORED_IMAGE_BYTES,
        });
        if (bytes.byteLength < 1000) {
            logger.debug(`[ImageStorage] Image too small (${bytes.byteLength} bytes), likely placeholder`);
            return null;
        }

        // Write beside the target and rename, so a reader never sees half a
        // file, then drop resized copies of the image this one replaces.
        const temporary = path.join(dirPath, `.${filename}.${randomUUID()}.tmp`);
        try {
            await fs.promises.writeFile(temporary, bytes, { flag: "wx" });
            await fs.promises.rename(temporary, filePath);
        } finally {
            await fs.promises.rm(temporary, { force: true });
        }
        await removeNativeCoverVariants(filePath);
        logger.debug(`[ImageStorage] Saved ${type} image: ${filename}`);

        return `native:${subdir}/${filename}`;
    } catch (error: any) {
        logger.debug(`[ImageStorage] Download failed: ${error.message}`);
        return null;
    }
}

/**
 * Get the full filesystem path for a native image path, or null when it is not
 * a native path, escapes the covers directory, or points at no file.
 */
export function getLocalImagePath(nativePath: string): string | null {
    if (!nativePath.startsWith("native:")) return null;

    const fullPath = resolveInCoversDir(nativePath.replace("native:", ""));
    return fullPath ? getCanonicalCoverFilePath(fullPath) : null;
}

/**
 * Non-blocking, canonical native-cover lookup for image-serving requests.
 * Check real paths (not only lexical paths) so a symlink cannot serve files
 * from outside the covers directory. Keep the sync helper for legacy callers.
 */
export async function getLocalImagePathAsync(nativePath: string): Promise<string | null> {
    if (!nativePath.startsWith("native:")) return null;

    const candidate = resolveInCoversDir(nativePath.slice("native:".length));
    if (!candidate) return null;

    try {
        const [root, actual] = await Promise.all([
            fs.promises.realpath(getCoversBasePath()),
            fs.promises.realpath(candidate),
        ]);
        if (!actual.startsWith(root + path.sep)) return null;
        const stats = await fs.promises.stat(actual);
        return stats.isFile() ? actual : null;
    } catch {
        return null;
    }
}

/** Whether a native image path points to an existing file on disk. */
export function nativeFileExists(nativePath: string | null | undefined): boolean {
    return nativePath ? getLocalImagePath(nativePath) !== null : false;
}

/** Names only an artist folder uses for its picture. */
const ARTIST_ONLY_IMAGE_NAMES = ["artist.jpg", "artist.png", "artist.webp"] as const;
/** Every name an artist folder's picture may have; `folder.*` is also the album-cover convention. */
const ARTIST_IMAGE_NAMES = [
    ...ARTIST_ONLY_IMAGE_NAMES,
    "folder.jpg", "folder.png", "folder.webp",
] as const;

/**
 * Check for a local artist image file in the artist's music directory.
 * Copies to the image cache if found and returns a native path.
 */
async function checkLocalArtistImage(
    musicPath: string,
    artistDirName: string,
    artistId: string,
    candidates: readonly string[] = ARTIST_IMAGE_NAMES
): Promise<string | null> {
    const artistDir = path.join(musicPath, artistDirName);

    // Path traversal containment: ensure the resolved artist dir is inside musicPath
    const resolvedMusicPath = path.resolve(musicPath);
    const resolvedArtistDir = path.resolve(musicPath, artistDirName);
    if (!resolvedArtistDir.startsWith(resolvedMusicPath + path.sep)) {
        return null;
    }

    for (const filename of candidates) {
        const filePath = path.join(artistDir, filename);
        try {
            const lstat = await fs.promises.lstat(filePath);
            if (lstat.isSymbolicLink()) continue;
            if (lstat.isFile() && lstat.size > 1000) {
                const dirPath = ensureCoversDir(ARTIST_IMAGES_DIR);
                const ext = path.extname(filename);
                const cachePath = path.join(dirPath, `${artistId}${ext}`);
                await fs.promises.copyFile(filePath, cachePath);
                await removeNativeCoverVariants(cachePath);
                logger.debug(`[ImageStorage] Local artist image found: ${filePath}`);
                return `native:${ARTIST_IMAGES_DIR}/${artistId}${ext}`;
            }
        } catch {
            // Most candidate names do not exist; try the next.
        }
    }
    return null;
}

/**
 * An artist image in a folder above one of the artist's tracks (`relativeTrackPath`,
 * relative to the music folder), nearest folder first.
 */
export async function findLocalArtistImage(
    musicPath: string,
    relativeTrackPath: string,
    artistId: string
): Promise<string | null> {
    const parts = relativeTrackPath.split(path.sep);
    for (let i = parts.length - 2; i >= 0; i--) {
        // Below the top level, the track's own folder is its album's folder, whose
        // folder.jpg is the album cover (Artist/Album/folder.jpg). Only an
        // artist.* there names the artist; a top-level folder is the artist's own.
        const ownAlbumFolder = i === parts.length - 2 && parts.length > 2;
        const found = await checkLocalArtistImage(
            musicPath,
            parts.slice(0, i + 1).join(path.sep),
            artistId,
            ownAlbumFolder ? ARTIST_ONLY_IMAGE_NAMES : ARTIST_IMAGE_NAMES
        );
        if (found) return found;
    }
    return null;
}

/**
 * Check if a URL is a native local path
 */
export function isNativePath(url: string | null | undefined): boolean {
    if (!url) return false;
    return url.startsWith("native:");
}

/**
 * Resize an image buffer to the given width, preserving aspect ratio.
 * Returns the resized buffer as JPEG, or the original buffer if resizing fails.
 */
export async function resizeImageBuffer(
    buffer: Buffer,
    width: number
): Promise<Buffer> {
    // Skip resizing if width is unreasonably large or small
    if (width < 16 || width > 2048) return buffer;

    try {
        const sharp = (await import("sharp")).default;
        const metadata = await sharp(buffer).metadata();

        // Skip if image is already smaller than requested width
        if (metadata.width && metadata.width <= width) return buffer;

        return await sharp(buffer)
            .resize(width, undefined, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 85, progressive: true })
            .toBuffer();
    } catch (err: any) {
        logger.warn(`[ImageStorage] Resize failed: ${err.message}`);
        return buffer;
    }
}

/**
 * Get the path for a resized version of a native image.
 * Format: {basePath}/{subdir}/{id}_w{width}.jpg
 */
export function getResizedImagePath(nativePath: string, width: number): string | null {
    if (!nativePath.startsWith("native:")) return null;

    const relativePath = nativePath.replace("native:", "");
    const parsed = path.parse(relativePath);
    return resolveInCoversDir(path.join(parsed.dir, `${parsed.name}_w${width}.jpg`));
}

/**
 * The image type named by a buffer's leading bytes, or null when unknown.
 * Native files are all named `.jpg`, but an embedded tag or an image already
 * smaller than a requested width can hold PNG/WebP/GIF bytes, and resizing
 * turns everything else into JPEG, so the bytes decide the Content-Type.
 */
export function detectImageContentType(head: Uint8Array): string | null {
    const b = head;
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
        && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
    if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
    if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
        && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
    if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
        const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
        if (brand === "avif" || brand === "avis") return "image/avif";
    }
    return null;
}

/** The Content-Type of an image file on disk, read from its first bytes. */
export async function detectImageFileContentType(filePath: string): Promise<string | null> {
    const handle = await fs.promises.open(filePath, "r");
    try {
        const head = Buffer.alloc(16);
        const { bytesRead } = await handle.read(head, 0, head.length, 0);
        return detectImageContentType(head.subarray(0, bytesRead));
    } finally {
        await handle.close();
    }
}
