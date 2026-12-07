/* eslint-disable @next/next/no-img-element -- Isolated browser fixture, not app artwork. */
import React, { useEffect, useState, type ComponentProps } from "react";
import { AudioWaveform, Cast, Timer } from "lucide-react";
import { translate } from "../i18n";

const art = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#15343a"/><stop offset="1" stop-color="#a1603c"/></linearGradient></defs><path fill="url(#g)" d="M0 0h600v600H0z"/><circle cx="300" cy="280" r="150" fill="#dfb978"/><path d="M0 350 180 220 390 430 600 280V600H0Z" fill="#182d33"/><text x="38" y="62" fill="#f4e4c8" font-size="24" letter-spacing="6" font-family="sans-serif">SLOW LIGHT</text><text x="38" y="550" fill="#f4e4c8" font-size="15" letter-spacing="3" font-family="sans-serif">SYNTHETIC TEST ARTWORK</text></svg>`;
export const defaults = {
    locale: "en" as "en" | "nl", type: "track", id: "fixture-track", title: "Night Transit",
    subtitle: "Paper Satellites", cover: `data:image/svg+xml,${encodeURIComponent(art)}` as string | null,
    hasMedia: true, playing: true, buffering: false, error: false, mobile: true, tablet: false,
    lyrics: false, shuffled: false, repeat: "off", operation: "idle", progress: 35,
    // Studio state: a running Sound Lab chain, its profile and transition, and party mode.
    soundStatus: "active", soundPreset: "flat", nightMode: false, autoDj: false, crossfade: 0, party: false,
};
export const state = { ...defaults };
export const calls: string[] = [];
export function useLanguage() { return { locale: state.locale, t: (key: string) => translate(state.locale, key) }; }
export function usePlayerControls() { return {
    currentTrack: state.hasMedia && state.type === "track" ? { id: state.id } : null,
    currentPodcast: state.hasMedia && state.type === "podcast" ? { id: state.id } : null,
    currentAudiobook: state.hasMedia && state.type === "audiobook" ? { id: state.id } : null,
    playbackType: state.type, activeOperation: { type: state.operation }, isPlaying: state.playing,
    isBuffering: state.buffering, audioError: state.error, isShuffle: state.shuffled, repeatMode: state.repeat,
    duration: 240, displayTime: 84, progress: state.progress, canSeek: true, downloadProgress: undefined,
    pause: () => calls.push("pause"), resumeWithGesture: () => calls.push("resume"),
    next: () => calls.push("next"), previous: () => calls.push("previous"),
    setPlayerMode: (mode: string) => calls.push(`mode:${mode}`), returnToPreviousMode: () => calls.push("close"),
    seek: (time: number) => calls.push(`seek:${time}`), skipForward: (time: number) => calls.push(`forward:${time}`),
    skipBackward: (time: number) => calls.push(`back:${time}`), toggleShuffle: () => calls.push("shuffle"),
    toggleRepeat: () => calls.push("repeat"),
    // Desktop dock only.
    volume: 0.7, isMuted: false, queue: [], currentIndex: 0,
    setVolume: (value: number) => calls.push(`volume:${value}`), toggleMute: () => calls.push("mute"),
}; }
export function useMediaInfo() { return { hasMedia: state.hasMedia, title: state.title, subtitle: state.subtitle,
    coverUrl: state.cover, mediaLink: "/album/fixture", artistLink: "/artist/fixture" }; }
export function useIsMobile() { return state.mobile; }
export function useIsTablet() { return state.tablet; }
export function useLyricsToggle() { return { isLyricsActive: state.lyrics, handleLyricsToggle: () => calls.push("lyrics") }; }
export default function Link({ children, prefetch, onClick, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) {
    return <a {...props} data-prefetch={String(prefetch)} onClick={(event) => { onClick?.(event); event.preventDefault(); }}>{children}</a>;
}
export function CachedImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
    const [failed, setFailed] = useState(false);
    const [shownSrc, setShownSrc] = useState(src);
    if (src !== shownSrc) { setShownSrc(src); setFailed(false); }
    return failed ? null : <img src={src} alt={alt} className={className} onError={() => setFailed(true)}
        style={{ position: "absolute", inset: 0, height: "100%", width: "100%" }} />;
}
export function PlayCountLine() { return null; }
export function LyricsView() { return <div style={{ padding: 28, fontSize: 22, lineHeight: 2 }}>Synthetic lyrics fixture<br />A quiet line<br />Another line</div>; }
export function SeekSlider({ onSeek }: { onSeek: (time: number) => void }) { return <input aria-label="Seek" type="range" min="0" max="240" defaultValue="84" onChange={(event) => onSeek(Number(event.target.value))} style={{ width: "100%", height: 24, accentColor: "var(--color-brand)" }} />; }
export function VibeToggleButton({ unavailable, hideWhenUnavailable, className }: { unavailable: boolean; hideWhenUnavailable?: boolean; className?: string }) {
    return unavailable && hideWhenUnavailable ? null : <button type="button" className={className} disabled={unavailable} aria-label="Vibe"><AudioWaveform size={20} /></button>;
}
// The cast menu is tested independently; this isolated fixture shows only its trigger (no signed-in user or API).
export function CastButton({ className }: { className?: string }) {
    return <button type="button" className={className} aria-label="Play on a speaker or TV"><Cast size={18} /></button>;
}
export function SleepTimer() {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
        if (open) document.addEventListener("keydown", escape);
        return () => document.removeEventListener("keydown", escape);
    }, [open]);
    return <div style={{ position: "relative" }}><button type="button" aria-label="Sleep timer" aria-expanded={open} onClick={() => setOpen(!open)} style={{ background: "none", border: 0, color: "inherit", display: "flex" }}><Timer size={20} /></button>
        {open && <div role="dialog" aria-label="Timer options" style={{ position: "absolute", bottom: "100%", width: 160, padding: 16, background: "#232323", borderRadius: 12 }}><button type="button" onClick={() => setOpen(false)}>15 min</button></div>}
    </div>;
}

// --- Studio fixtures: Sound Lab session, queue, party ---------------------------------------
const swatch = (a: string, b: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h96v96H0z"/></svg>`)}`;
const track = (id: string, title: string, artist: string, duration: number, cover: string) =>
    ({ id, title, artist: { name: artist }, album: { title: "Synthetic album", coverArt: cover }, duration });
const queue = [
    track("q0", "Morning Static", "Paper Satellites", 201, swatch("#3a4a5c", "#c9a27a")),
    track("q1", "Harbour Lights", "Low Orbit", 187, swatch("#1f3b3a", "#86b3a5")),
    track("fixture-track", "Night Transit", "Paper Satellites", 240, swatch("#15343a", "#a1603c")),
    track("q3", "Glass Rooms", "The Quiet Hours", 224, swatch("#2c2540", "#b58bb0")),
    track("q4", "Northern Line", "Low Orbit", 199, swatch("#1d2b3f", "#7c9cc4")),
    track("q5", "Signal Fires", "Paper Satellites", 263, swatch("#3e2a1e", "#d29a63")),
    track("q6", "Late Arrivals", "Field Notes", 178, swatch("#22303a", "#9fb1a0")),
    track("q7", "Soft Machines", "The Quiet Hours", 245, swatch("#2a2a2a", "#a3a3a3")),
];
export function useAudioState() {
    return { queue, currentIndex: 2, isShuffle: state.shuffled, shuffleIndices: [] as number[],
        repeatMode: state.repeat as "off" | "one" | "all", playbackType: state.type };
}
export function useAudioControls() { return { playTracks: (_tracks: unknown[], index: number) => calls.push(`play:${index}`) }; }
export function getNextTrackInfo(list: typeof queue, index: number) { return list[index + 1] ? { ...list[index + 1], index: index + 1 } : null; }
export function useQuery() { return { data: { party: state.party ? { id: "fixture-party" } : null, requests: [] } }; }
export const partyApi = { current: async () => ({ party: null, requests: [] }) };
// Likes: the heart in the players shows unliked (the query above names no liked ids); a tap is recorded, nothing is sent.
export function useMutation() { return { mutate: (change: { trackId: string; like: boolean }) => { calls.push(`like:${change.trackId}:${change.like}`); } }; }
export function useQueryClient() { return {}; }
export const api = { getCoverArtUrl: (id: string) => id };

const PRESETS: Record<string, [number, number, number]> = { flat: [0, 0, 0], bass: [4, -1, 0], voice: [-3, 3, 1], warm: [2, 0, -2] };
const listeners = new Set<() => void>();
let snapshot = makeSnapshot();
function makeSnapshot() {
    const [lowDb, midDb, highDb] = PRESETS[state.soundPreset] ?? [0, 0, 0];
    return {
        settings: { enabled: state.soundStatus === "active", preset: state.soundPreset, lowDb, midDb, highDb, nightMode: state.nightMode },
        status: state.soundStatus, crossfadeSeconds: state.autoDj ? 4 : state.crossfade, beatGuided: false,
        autoDj: state.autoDj, beatTimingStatus: "idle",
    };
}
const emit = () => listeners.forEach((listener) => listener());
const soundLab = {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => snapshot,
    apply: async (settings: typeof snapshot.settings) => { calls.push(`sound:${settings.preset}`); snapshot = { ...snapshot, settings }; emit(); },
    setCrossfadeSeconds: (seconds: number) => { calls.push(`crossfade:${seconds}`); snapshot = { ...snapshot, crossfadeSeconds: seconds, autoDj: false }; emit(); },
    setAutoDj: () => { calls.push("autodj"); snapshot = { ...snapshot, crossfadeSeconds: 4, autoDj: true }; emit(); },
    setBeatGuided: (beatGuided: boolean) => { snapshot = { ...snapshot, beatGuided }; emit(); },
    readPeak: () => 0,
};
export function resetSoundLab() { snapshot = makeSnapshot(); emit(); }
const controller = { soundLab, subscribeVolumeLeveling: () => () => {}, getVolumeLeveling: () => true, setVolumeLeveling: () => {} };
export function useAudioController() { return controller; }
