import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/translations";
import { DEFAULT_SOUND_LAB, type SoundLabSnapshot } from "@/lib/sound-lab-session";

const state = vi.hoisted(() => ({
    locale: "en" as "en" | "nl",
    controller: null as null | Record<string, unknown>,
    playbackType: "track" as string,
    queue: [] as unknown[],
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: state.locale, t: (key: string) => translate(state.locale, key) }),
}));
vi.mock("@/lib/audio-controller-context", () => ({ useAudioController: () => state.controller }));
vi.mock("@/lib/audio-context", () => ({
    useAudioState: () => ({ queue: state.queue, playbackType: state.playbackType, currentIndex: 0 }),
    useAudioControls: () => ({ playTracks: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/features/party/PartyPanel", () => ({ PartyPanel: ({ embedded }: { embedded?: boolean }) => <section data-party-panel={String(!!embedded)} aria-label="Party mode" /> }));
vi.mock("@/features/queue/DjStudio", () => ({ DjStudio: ({ embedded }: { embedded?: boolean }) => <div data-dj-studio={String(!!embedded)} /> }));

import StudioPage from "@/app/studio/page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
const originalAudioContext = (window as { AudioContext?: unknown }).AudioContext;

function fakeSession(snapshot: SoundLabSnapshot) {
    let current = snapshot;
    const listeners = new Set<() => void>();
    const publish = (next: Partial<SoundLabSnapshot>) => { current = { ...current, ...next }; listeners.forEach((l) => l()); };
    return {
        subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
        getSnapshot: () => current,
        apply: vi.fn(async (settings: SoundLabSnapshot["settings"]) => publish({ settings, status: settings.enabled ? "active" : "bypass" })),
        setAutoDj: vi.fn(() => publish({ autoDj: true, crossfadeSeconds: 4 })),
        setCrossfadeSeconds: vi.fn((seconds: number) => publish({ autoDj: false, crossfadeSeconds: seconds })),
        setBeatGuided: vi.fn(),
        readPeak: () => 0,
    };
}

beforeEach(() => {
    state.locale = "en"; state.controller = null; state.playbackType = "track"; state.queue = [];
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount()); host.remove();
    (window as { AudioContext?: unknown }).AudioContext = originalAudioContext;
});

const tile = (name: string) => host.querySelector(`[data-studio-tile="${name}"]`) as HTMLElement;

describe("Studio page", () => {
    it("renders Sound Lab, Transitions, DJ Studio and Party as labelled sections", () => {
        act(() => root.render(<StudioPage />));
        expect(host.querySelector("h1")!.textContent).toBe("Make it your sound");
        for (const name of ["sound-lab", "transitions", "dj-studio", "party"]) expect(tile(name), name).not.toBeNull();
        for (const name of ["sound-lab", "transitions", "dj-studio"]) {
            const id = tile(name).getAttribute("aria-labelledby")!;
            expect(document.getElementById(id)?.tagName).toBe("H2");
        }
        expect(host.querySelector('[data-party-panel="true"]')).not.toBeNull();
    });

    it("is honest about desktop-only features on a device without Web Audio", () => {
        (window as { AudioContext?: unknown }).AudioContext = undefined;
        state.locale = "nl";
        act(() => root.render(<StudioPage />));
        expect(tile("sound-lab").textContent).toContain("Alleen op desktop");
        expect(tile("sound-lab").querySelector('[role="switch"][aria-label="Sound Lab"]')).toBeNull();
        expect(tile("transitions").textContent).toContain("Crossfades werken in desktopbrowsers.");
        for (const chip of tile("transitions").querySelectorAll("button[aria-pressed]")) {
            expect((chip as HTMLButtonElement).disabled).toBe(true);
        }
    });

    it("drives the existing Sound Lab session: switch, presets and Auto DJ", async () => {
        (window as { AudioContext?: unknown }).AudioContext = function AudioContext() {};
        const session = fakeSession({ ...DEFAULT_SOUND_LAB, status: "bypass" });
        state.controller = { soundLab: session, subscribeVolumeLeveling: () => () => {}, getVolumeLeveling: () => false, setVolumeLeveling: vi.fn() };
        act(() => root.render(<StudioPage />));

        const power = tile("sound-lab").querySelector('[role="switch"][aria-label="Sound Lab"]') as HTMLButtonElement;
        expect(power.getAttribute("aria-checked")).toBe("false");
        await act(async () => power.click());
        expect(session.apply).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
        expect(power.getAttribute("aria-checked")).toBe("true");

        const bass = Array.from(tile("sound-lab").querySelectorAll("button[aria-pressed]")).find((b) => b.textContent === "Bass") as HTMLButtonElement;
        await act(async () => bass.click());
        expect(bass.getAttribute("aria-pressed")).toBe("true");

        const chips = Array.from(tile("transitions").querySelectorAll("button[aria-pressed]")) as HTMLButtonElement[];
        expect(chips.map((c) => c.textContent)).toEqual(["Off", "2 s", "4 s", "6 s", "8 s", "Auto DJ"]);
        act(() => chips[5].click());
        expect(session.setAutoDj).toHaveBeenCalledOnce();
        expect(chips[5].getAttribute("aria-pressed")).toBe("true");
        act(() => chips[2].click());
        expect(session.setCrossfadeSeconds).toHaveBeenCalledWith(4);
    });

    it("opens DJ Studio in a dialog only when there is a music queue", () => {
        act(() => root.render(<StudioPage />));
        const open = Array.from(tile("dj-studio").querySelectorAll("button")).find((b) => b.textContent === "Open DJ Studio") as HTMLButtonElement;
        expect(open.disabled).toBe(true);

        state.queue = [{ id: "t1" }];
        act(() => root.render(<StudioPage />));
        const enabled = Array.from(tile("dj-studio").querySelectorAll("button")).find((b) => b.textContent === "Open DJ Studio") as HTMLButtonElement;
        expect(enabled.disabled).toBe(false);
        act(() => enabled.click());
        const dialog = document.querySelector('[role="dialog"]')!;
        expect(dialog).not.toBeNull();
        expect(dialog.querySelector('[data-dj-studio="true"]')).not.toBeNull();
    });
});
