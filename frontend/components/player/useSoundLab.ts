"use client";

import { useSyncExternalStore } from "react";
import { useAudioController } from "@/lib/audio-controller-context";
import { DEFAULT_SOUND_LAB, supportsSoundLab } from "@/lib/sound-lab-session";
import { SOUND_PRESETS, sanitizeSoundLab, type SoundLabSettings, type SoundPreset } from "@/lib/sound-lab-policy";

const noopSubscribe = () => () => {};
const defaultSnapshot = () => DEFAULT_SOUND_LAB;
const serverSupport = () => false;

export const SOUND_LAB_PRESETS: SoundPreset[] = ["flat", "bass", "voice", "warm", "custom"];
export const SOUND_LAB_BANDS = ["lowDb", "midDb", "highDb"] as const;
export const TRANSITION_OPTIONS = [0, 2, 4, 6, 8, "auto"] as const;
export type TransitionOption = (typeof TRANSITION_OPTIONS)[number];

/**
 * The device's Sound Lab session as React state, shared by the Queue panel,
 * Settings > Playback and the Studio page. All behaviour stays in
 * SoundLabSession; this hook only reads its snapshot and forwards actions.
 */
export function useSoundLab() {
    const controller = useAudioController();
    const session = controller?.soundLab;
    const supported = useSyncExternalStore(noopSubscribe, supportsSoundLab, serverSupport);
    const snapshot = useSyncExternalStore(session?.subscribe ?? noopSubscribe, session?.getSnapshot ?? defaultSnapshot, defaultSnapshot);
    const { settings, status, crossfadeSeconds, autoDj } = snapshot;

    const apply = (patch: Partial<SoundLabSettings>) => {
        void session?.apply(sanitizeSoundLab({ ...settings, ...patch }));
    };
    const setPreset = (preset: SoundPreset) => {
        apply(preset === "custom" ? { preset } : { preset, ...SOUND_PRESETS[preset] });
    };
    /** Crossfades run on the Sound Lab audio chain, active or in bypass. */
    const transitionsReady = supported && !!session && (status === "active" || status === "bypass");
    const transition: TransitionOption = autoDj ? "auto" : (crossfadeSeconds as TransitionOption);
    const setTransition = (value: TransitionOption) => {
        if (value === "auto") session?.setAutoDj();
        else session?.setCrossfadeSeconds(value);
    };

    return {
        ...snapshot,
        session,
        supported,
        busy: status === "starting",
        /** Controls that change the sound need a supported device and an idle session. */
        controlsDisabled: !supported || !session || status === "starting",
        transitionsReady,
        transition,
        apply,
        setPreset,
        setTransition,
    };
}
