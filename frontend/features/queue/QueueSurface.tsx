"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useVirtualizer, defaultRangeExtractor, measureElement as measureRowSize, type Range } from "@tanstack/react-virtual";
import { Music, Play, Pause, X, Trash2, ListMusic, ChevronUp, ChevronDown, Library, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Track } from "@/lib/audio-state-context";
import { CachedImage } from "@/components/ui/CachedImage";
import { useLanguage } from "@/lib/i18n/language-context";
import { formatTime } from "@/lib/format";
import { api } from "@/lib/api";
import styles from "./QueueSurface.module.css";

export interface QueueSurfaceProps {
    queue: Track[];
    currentIndex: number;
    /** True only when the selected queue item is the active audio source. */
    currentIsActive: boolean;
    isPlaying: boolean;
    onToggleCurrent: () => void;
    onPlay: (index: number) => void;
    onMove: (index: number, direction: -1 | 1) => void;
    onRemove: (index: number) => void;
    onClear: () => void;
    onBrowse: () => void;
}

/** Lists up to this many rows render in full; longer ones render only the rows near the viewport. */
export const QUEUE_VIRTUALIZE_THRESHOLD = 60;
const ESTIMATED_ROW_HEIGHT = 69;
const OVERSCAN_ROWS = 10;

type RowAction = "up" | "down" | "play" | "remove";
type Translate = ReturnType<typeof useLanguage>["t"];

function QueueCover({ track, large = false }: { track: Track; large?: boolean }) {
    return (
        <div className={large ? styles.largeCover : styles.cover}>
            <Music size={large ? 42 : 20} aria-hidden="true" className={styles.fallback} />
            {track.album?.coverArt && <CachedImage
                src={api.getCoverArtUrl(track.album.coverArt, large ? 300 : 100)}
                alt="" fill sizes={large ? "180px" : "48px"} className={styles.image}
            />}
        </div>
    );
}

interface QueueRowProps {
    track: Track;
    index: number;
    editable: boolean;
    canMoveUp: boolean;
    canMoveDown: boolean;
    t: Translate;
    onAction: (action: RowAction, index: number) => void;
    /** Virtualized rows only: the row's place in its list (also announced to assistive technology). */
    posInSet?: number;
    setSize?: number;
    /** Virtualized rows only: the row's offset from the top of its list, in pixels. */
    offsetY?: number;
    measureRef?: (element: HTMLLIElement | null) => void;
}

/**
 * One queue row. Its props are primitives plus stable callbacks, so a playback
 * change or an edit elsewhere in the queue re-renders only the rows it affects.
 */
const QueueRow = memo(function QueueRow({
    track, index, editable, canMoveUp, canMoveDown, t, onAction, posInSet, setSize, offsetY, measureRef,
}: QueueRowProps) {
    const title = track.displayTitle ?? track.title;
    const style: React.CSSProperties | undefined = offsetY === undefined ? undefined : {
        position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${offsetY}px)`,
    };
    return (
        <li ref={measureRef} className={styles.row} data-queue-index={index} data-index={posInSet === undefined ? undefined : posInSet - 1}
            data-history={!editable || undefined} style={style}
            aria-posinset={posInSet} aria-setsize={setSize}>
            <span className={styles.number} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <QueueCover track={track} />
            <div className={styles.trackInfo}>
                <h3 title={title}>{title}</h3>
                <p title={track.artist?.name}>{track.artist?.name}</p>
            </div>
            <span className={styles.duration}>{track.duration ? formatTime(track.duration) : ""}</span>
            {editable && <div className={styles.rowActions}>
                <button type="button" className={styles.iconButton} onClick={() => onAction("up", index)}
                    disabled={!canMoveUp} aria-label={`${t("Move up")}: ${title}`}>
                    <ChevronUp size={18} aria-hidden="true" />
                </button>
                <button type="button" className={styles.iconButton} onClick={() => onAction("down", index)}
                    disabled={!canMoveDown} aria-label={`${t("Move down")}: ${title}`}>
                    <ChevronDown size={18} aria-hidden="true" />
                </button>
                <button type="button" className={styles.iconButton} onClick={() => onAction("play", index)} aria-label={`${t("Play")}: ${title}`}>
                    <Play size={17} aria-hidden="true" />
                </button>
                <button type="button" className={`${styles.iconButton} ${styles.remove}`} onClick={() => onAction("remove", index)}
                    aria-label={`${t("Remove from queue")}: ${title}`}>
                    <X size={18} aria-hidden="true" />
                </button>
            </div>}
        </li>
    );
});

interface QueueListProps {
    tracks: Track[];
    /** Queue index of tracks[0]. */
    startIndex: number;
    editable: boolean;
    /** Queue index of the selected item; upcoming rows cannot move above it. */
    selectedIndex: number;
    queueLength: number;
    t: Translate;
    onAction: (action: RowAction, index: number) => void;
}

function rowFlags(index: number, selectedIndex: number, queueLength: number) {
    return { canMoveUp: index > selectedIndex + 1, canMoveDown: index < queueLength - 1 };
}

function PlainQueueList({ tracks, startIndex, editable, selectedIndex, queueLength, t, onAction }: QueueListProps) {
    return (
        <ol className={styles.trackList}>
            {tracks.map((track, offset) => {
                const index = startIndex + offset;
                const { canMoveUp, canMoveDown } = rowFlags(index, selectedIndex, queueLength);
                return <QueueRow key={`${track.id}-${index}`} track={track} index={index} editable={editable}
                    canMoveUp={canMoveUp} canMoveDown={canMoveDown} t={t} onAction={onAction} />;
            })}
        </ol>
    );
}

function findScrollParent(element: HTMLElement | null): HTMLElement | null {
    const main = typeof document !== "undefined" ? document.getElementById("main-content") : null;
    if (main && element && main.contains(element)) return main;
    let node = element?.parentElement ?? null;
    while (node) {
        const overflowY = getComputedStyle(node).overflowY;
        if (overflowY === "auto" || overflowY === "scroll") return node;
        node = node.parentElement;
    }
    return main ?? (typeof document !== "undefined" ? (document.scrollingElement as HTMLElement | null) : null);
}

/**
 * A long queue renders only the rows near the viewport of the page's scroll
 * container. The row holding keyboard focus stays mounted while it is scrolled
 * away, and every row announces its place in the whole list.
 */
function VirtualQueueList({ tracks, startIndex, editable, selectedIndex, queueLength, t, onAction }: QueueListProps) {
    const listRef = useRef<HTMLOListElement>(null);
    const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
    const [scrollMargin, setScrollMargin] = useState(0);
    const focusedRef = useRef<number | null>(null);

    useLayoutEffect(() => {
        const list = listRef.current;
        const scroller = findScrollParent(list);
        setScrollElement(scroller);
        if (!list || !scroller) return;
        // The list's offset inside the scroller, re-measured whenever content above it reflows.
        const measure = () => {
            const offset = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
            setScrollMargin((previous) => (Math.abs(previous - offset) < 0.5 ? previous : offset));
        };
        measure();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(measure);
        observer.observe(scroller);
        const surface = list.closest("[data-queue-surface]");
        if (surface) observer.observe(surface);
        return () => observer.disconnect();
    }, []);

    const rangeExtractor = useCallback((range: Range) => {
        const indexes = defaultRangeExtractor(range);
        const focused = focusedRef.current;
        if (focused === null || focused >= range.count || indexes.includes(focused)) return indexes;
        return [...indexes, focused].sort((a, b) => a - b);
    }, []);

    // TanStack Virtual returns functions the React Compiler cannot memoize; this
    // component is not compiled, as with the playlist page's virtualized list.
    // eslint-disable-next-line react-hooks/incompatible-library
    const virtualizer = useVirtualizer({
        count: tracks.length,
        estimateSize: () => ESTIMATED_ROW_HEIGHT,
        overscan: OVERSCAN_ROWS,
        getScrollElement: () => scrollElement,
        scrollMargin,
        rangeExtractor,
        initialRect: { width: 0, height: typeof window !== "undefined" ? window.innerHeight || 800 : 800 },
        getItemKey: (offset) => `${tracks[offset]?.id}-${startIndex + offset}`,
        // A row that measures 0 (hidden, or not laid out yet) keeps its estimate
        // instead of collapsing the list and pulling every row into the window.
        measureElement: (element, entry, instance) => measureRowSize(element, entry, instance) || ESTIMATED_ROW_HEIGHT,
    });

    const onFocus = (event: React.FocusEvent<HTMLOListElement>) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
        const value = row ? Number(row.dataset.index) : NaN;
        focusedRef.current = Number.isInteger(value) ? value : null;
    };
    const onBlur = (event: React.FocusEvent<HTMLOListElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusedRef.current = null;
    };

    useEffect(() => {
        if (focusedRef.current !== null && focusedRef.current >= tracks.length) focusedRef.current = null;
    }, [tracks.length]);

    return (
        <ol ref={listRef} className={styles.trackList} onFocus={onFocus} onBlur={onBlur}
            style={{ position: "relative", height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
                const track = tracks[item.index];
                const index = startIndex + item.index;
                const { canMoveUp, canMoveDown } = rowFlags(index, selectedIndex, queueLength);
                return <QueueRow key={item.key} track={track} index={index} editable={editable}
                    canMoveUp={canMoveUp} canMoveDown={canMoveDown} t={t} onAction={onAction}
                    posInSet={item.index + 1} setSize={tracks.length}
                    offsetY={item.start - virtualizer.options.scrollMargin}
                    measureRef={virtualizer.measureElement} />;
            })}
        </ol>
    );
}

function QueueList(props: QueueListProps) {
    return props.tracks.length > QUEUE_VIRTUALIZE_THRESHOLD
        ? <VirtualQueueList {...props} />
        : <PlainQueueList {...props} />;
}

/** Rendering only. Queue positions, mutations, confirmations and playback are owned by the page. */
export function QueueSurface({
    queue, currentIndex, currentIsActive, isPlaying, onToggleCurrent,
    onPlay, onMove, onRemove, onClear, onBrowse,
}: QueueSurfaceProps) {
    const { t, locale } = useLanguage();
    const selectedIndex = Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex < queue.length ? currentIndex : -1;
    const selected = queue[selectedIndex];
    const previous = selectedIndex >= 0 ? queue.slice(0, selectedIndex) : [];
    const upcoming = queue.slice(selectedIndex + 1);
    const active = currentIsActive && isPlaying;

    // The page passes fresh callbacks on each render; rows get one stable
    // dispatcher that always calls the latest of them.
    const handlers = useRef({ onPlay, onMove, onRemove });
    useLayoutEffect(() => {
        handlers.current = { onPlay, onMove, onRemove };
    });
    const onAction = useCallback((action: RowAction, index: number) => {
        const { onPlay: play, onMove: move, onRemove: remove } = handlers.current;
        if (action === "up") move(index, -1);
        else if (action === "down") move(index, 1);
        else if (action === "play") play(index);
        else remove(index);
    }, []);

    return (
        <div className={styles.page} data-queue-surface>
            <header className={styles.header}>
                <div>
                    <p className={styles.eyebrow}><ListMusic size={15} aria-hidden="true" />{t("Playing next")}</p>
                    <h1>{t("Queue")}</h1>
                    <p className={styles.description}>{locale === "nl" ? "Jij bepaalt wat hierna komt." : "Your next listen, your way."}</p>
                    <p className={styles.total}>{queue.length.toLocaleString(locale)} {t(queue.length === 1 ? "track" : "tracks")}</p>
                </div>
                {queue.length > 0 && <button type="button" className={styles.clear} onClick={onClear}>
                    <Trash2 size={16} aria-hidden="true" />{t("Clear queue")}
                </button>}
            </header>

            {queue.length === 0 ? (
                <section className={styles.empty}>
                    <span className={styles.emptyIcon}><ListMusic size={36} aria-hidden="true" /></span>
                    <h2>{t("No tracks in queue")}</h2>
                    <p>{t("Start playing music to see your queue here")}</p>
                    <button type="button" className={styles.primary} onClick={onBrowse}>
                        <Library size={17} aria-hidden="true" />{t("Browse Library")}
                    </button>
                </section>
            ) : (
                <div className={styles.layout}>
                    {selected && <section className={styles.current} aria-labelledby="queue-current-heading">
                        <p className={styles.eyebrow} id="queue-current-heading">
                            <span className={styles.dot} aria-hidden="true" />
                            {currentIsActive ? t("Now Playing") : (locale === "nl" ? "Geselecteerd nummer" : "Selected track")}
                        </p>
                        <QueueCover track={selected} large />
                        <h2 className={styles.currentTitle}>{selected.displayTitle ?? selected.title}</h2>
                        <p className={styles.currentArtist}>{selected.artist?.name}</p>
                        <p className={styles.currentAlbum}>{selected.album?.title}</p>
                        <div className={styles.currentActions}>
                            <button type="button" className={styles.primary} onClick={onToggleCurrent} aria-label={t(active ? "Pause" : "Play")}>
                                {active ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
                                {t(active ? "Pause" : "Play")}
                            </button>
                            {selected.album?.id && <Link href={`/album/${selected.album.id}`} prefetch={false} className={styles.albumLink}>
                                {t("Album")}<ArrowUpRight size={16} aria-hidden="true" />
                            </Link>}
                        </div>
                    </section>}
                    <div className={styles.lists}>
                        <section className={styles.listSection} aria-labelledby="queue-upcoming-heading">
                            <div className={styles.sectionHeading}>
                                <h2 id="queue-upcoming-heading">{t("Next Up")}</h2>
                                <span>{upcoming.length.toLocaleString(locale)}</span>
                            </div>
                            {upcoming.length > 0 ? <QueueList tracks={upcoming} startIndex={selectedIndex + 1} editable
                                selectedIndex={selectedIndex} queueLength={queue.length} t={t} onAction={onAction} />
                                : <p className={styles.end}>{locale === "nl" ? "Je bent aan het einde van de wachtrij." : "You have reached the end of the queue."}</p>}
                        </section>
                        {previous.length > 0 && <section className={styles.listSection} aria-labelledby="queue-history-heading">
                            <div className={styles.sectionHeading}>
                                <h2 id="queue-history-heading">{t("Previously Played")}</h2>
                                <span>{previous.length.toLocaleString(locale)}</span>
                            </div>
                            <QueueList tracks={previous} startIndex={0} editable={false}
                                selectedIndex={selectedIndex} queueLength={queue.length} t={t} onAction={onAction} />
                        </section>}
                    </div>
                </div>
            )}
        </div>
    );
}
