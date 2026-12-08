/**
 * Which release the shell updates to. The repository's releases are mostly the server's (`v1.2.3`)
 * and the Android app's (`android-v…`); the shell looks only at its own, `desktop-v…`.
 */

export const TAG_PREFIX = "desktop-v";

export interface Version {
    numbers: [number, number, number];
    /** Empty for a final version; `["beta", 1]` for `-beta.1`. */
    pre: (string | number)[];
}

export function readVersion(text: string): Version | null {
    const found = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(text);
    if (!found) return null;
    return {
        numbers: [Number(found[1]), Number(found[2]), Number(found[3])],
        pre: found[4] ? found[4].split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)) : [],
    };
}

/** Below zero when `a` is older than `b`. The order of semantic versioning. */
export function compareVersions(a: Version, b: Version): number {
    for (let i = 0; i < 3; i += 1) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i]! - b.numbers[i]!;
    if (a.pre.length === 0 || b.pre.length === 0) return (a.pre.length === 0 ? 1 : 0) - (b.pre.length === 0 ? 1 : 0);
    for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i += 1) {
        const x = a.pre[i];
        const y = b.pre[i];
        if (x === undefined) return -1;
        if (y === undefined) return 1;
        if (x === y) continue;
        if (typeof x === "number" && typeof y === "number") return x - y;
        if (typeof x === "number") return -1;
        if (typeof y === "number") return 1;
        return x < y ? -1 : 1;
    }
    return 0;
}

export interface Update {
    tag: string;
    version: string;
}

/**
 * The newest desktop release that is newer than `current`, from GitHub's list of releases. A final
 * version moves only to final versions; a preview also moves to newer previews. Drafts never count.
 */
export function pickUpdate(releases: unknown, current: string): Update | null {
    const mine = readVersion(current);
    if (!mine || !Array.isArray(releases)) return null;
    let best: { update: Update; version: Version } | null = null;
    for (const release of releases) {
        if (typeof release !== "object" || release === null) continue;
        const { tag_name: tag, draft, prerelease } = release as Record<string, unknown>;
        if (typeof tag !== "string" || !tag.startsWith(TAG_PREFIX) || draft === true) continue;
        const text = tag.slice(TAG_PREFIX.length);
        const version = readVersion(text);
        if (!version) continue;
        const preview = prerelease === true || version.pre.length > 0;
        if (preview && mine.pre.length === 0) continue;
        if (compareVersions(version, mine) <= 0) continue;
        if (!best || compareVersions(version, best.version) > 0) best = { update: { tag, version: text }, version };
    }
    return best?.update ?? null;
}
