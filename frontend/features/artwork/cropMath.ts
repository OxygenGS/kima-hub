/**
 * Crop rectangle arithmetic for the Artwork Studio, in SOURCE pixels of the
 * (EXIF-oriented) image. Pure functions so they are easy to test; the server
 * validates the same rules again (whole pixels, inside the image, >= 200 px).
 */

export interface CropRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ImageSize {
    width: number;
    height: number;
}

/** The server refuses smaller crops. */
export const MIN_CROP = 200;

/** Width / height; null means free. */
export type Aspect = number | null;

/** The smallest crop edge allowed for this image (the whole image if it is smaller than MIN_CROP). */
export function minEdge(size: ImageSize): number {
    return Math.min(MIN_CROP, size.width, size.height);
}

/** The largest centred rectangle with `aspect` (or the whole image when free). */
export function initialCrop(size: ImageSize, aspect: Aspect): CropRect {
    if (!aspect) return { x: 0, y: 0, width: size.width, height: size.height };
    let width = size.width;
    let height = Math.round(width / aspect);
    if (height > size.height) {
        height = size.height;
        width = Math.round(height * aspect);
    }
    width = Math.min(width, size.width);
    height = Math.min(height, size.height);
    return {
        x: Math.floor((size.width - width) / 2),
        y: Math.floor((size.height - height) / 2),
        width,
        height,
    };
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Whole pixels, inside the image, at least the minimum size, and (when an
 * aspect is set) of that aspect. Size is fixed first, then position.
 */
export function normalizeCrop(rect: CropRect, size: ImageSize, aspect: Aspect): CropRect {
    const min = minEdge(size);
    let width = clamp(Math.round(rect.width), min, size.width);
    let height = clamp(Math.round(rect.height), min, size.height);
    if (aspect) {
        // Keep the requested width where possible, else shrink to fit.
        height = Math.round(width / aspect);
        if (height > size.height) {
            height = size.height;
            width = Math.round(height * aspect);
        }
        if (height < min) {
            height = min;
            width = Math.round(height * aspect);
        }
        if (width < min) {
            width = min;
            height = Math.round(width / aspect);
        }
        if (width > size.width) {
            width = size.width;
            height = Math.min(size.height, Math.round(width / aspect));
        }
    }
    const x = clamp(Math.round(rect.x), 0, size.width - width);
    const y = clamp(Math.round(rect.y), 0, size.height - height);
    return { x, y, width, height };
}

/** Move by (dx, dy) source pixels, staying inside the image. */
export function moveCrop(rect: CropRect, dx: number, dy: number, size: ImageSize): CropRect {
    return {
        ...rect,
        x: clamp(Math.round(rect.x + dx), 0, size.width - rect.width),
        y: clamp(Math.round(rect.y + dy), 0, size.height - rect.height),
    };
}

/**
 * Resize from the bottom-right corner by (dx, dy), keeping the top-left
 * corner where it is (and the aspect when set).
 */
export function resizeCrop(rect: CropRect, dx: number, dy: number, size: ImageSize, aspect: Aspect): CropRect {
    const min = minEdge(size);
    let width = clamp(rect.width + dx, min, size.width - rect.x);
    let height = clamp(rect.height + dy, min, size.height - rect.y);
    if (aspect) {
        // Follow whichever edge moved further, then fit inside the image.
        if (Math.abs(dx) >= Math.abs(dy)) height = width / aspect;
        else width = height * aspect;
        if (rect.x + width > size.width) {
            width = size.width - rect.x;
            height = width / aspect;
        }
        if (rect.y + height > size.height) {
            height = size.height - rect.y;
            width = height * aspect;
        }
        if (width < min || height < min) return rect;
    }
    return { ...rect, width: Math.round(width), height: Math.round(height) };
}

/** Grow or shrink around the centre by `delta` pixels of width (keyboard + / -). */
export function scaleCrop(rect: CropRect, delta: number, size: ImageSize, aspect: Aspect): CropRect {
    const ratio = aspect ?? rect.width / rect.height;
    const min = minEdge(size);
    // Never smaller than the minimum on either side, so the centre holds.
    const width = Math.max(rect.width + delta, min, min * ratio);
    const height = width / ratio;
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    return normalizeCrop(
        { x: cx - width / 2, y: cy - height / 2, width, height },
        size,
        aspect ?? ratio,
    );
}

/** Convert between the image as shown on screen and its source pixels. */
export function displayScale(size: ImageSize, displayedWidth: number): number {
    return displayedWidth > 0 ? size.width / displayedWidth : 1;
}

/** Scale a crop made on a preview to the full-size image it stands for. */
export function scaleToSource(rect: CropRect, from: ImageSize, to: ImageSize): CropRect {
    const sx = to.width / from.width;
    const sy = to.height / from.height;
    return normalizeCrop(
        { x: rect.x * sx, y: rect.y * sy, width: rect.width * sx, height: rect.height * sy },
        to,
        null,
    );
}

/** Whether a crop is worth sending: it is valid for the server and not the whole image. */
export function cropToSend(rect: CropRect, size: ImageSize): CropRect | undefined {
    if (size.width < MIN_CROP || size.height < MIN_CROP) return undefined;
    if (rect.x === 0 && rect.y === 0 && rect.width === size.width && rect.height === size.height) return undefined;
    if (rect.width < MIN_CROP || rect.height < MIN_CROP) return undefined;
    if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > size.width || rect.y + rect.height > size.height) {
        return undefined;
    }
    return rect;
}

/** Percentages for absolutely positioning the crop box over the image. */
export function cropStyle(rect: CropRect, size: ImageSize): { left: string; top: string; width: string; height: string } {
    const pct = (v: number, total: number) => `${(v / total) * 100}%`;
    return {
        left: pct(rect.x, size.width),
        top: pct(rect.y, size.height),
        width: pct(rect.width, size.width),
        height: pct(rect.height, size.height),
    };
}
