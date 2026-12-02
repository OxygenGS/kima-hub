"use client";

import { useSyncExternalStore } from "react";
import { useAudioController } from "@/lib/audio-controller-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { supportsVolumeLeveling } from "@/lib/volume-leveling-policy";

const noopSubscribe = () => () => {};
const off = () => false;

/** Per-device volume leveling state; unsupported (and off) on iPhone/iPad. */
export function useVolumeLeveling() {
    const controller = useAudioController();
    const supported = useSyncExternalStore(noopSubscribe, supportsVolumeLeveling, off);
    const enabled = useSyncExternalStore(controller?.subscribeVolumeLeveling ?? noopSubscribe,
        controller?.getVolumeLeveling ?? off, off);
    return {
        supported: supported && !!controller,
        enabled,
        setEnabled: (value: boolean) => controller?.setVolumeLeveling(value),
    };
}

/** Compact toggle for the player surfaces; Settings uses its own row. */
export function VolumeLevelingToggle() {
    const { t } = useLanguage();
    const { supported, enabled, setEnabled } = useVolumeLeveling();
    return (
        <section className="my-3 rounded-xl border border-white/10 bg-[var(--bg-secondary)] p-4" data-volume-leveling>
            <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={enabled} disabled={!supported}
                    onChange={event => setEnabled(event.target.checked)} />
                {t("Level volume between songs")}
            </label>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {t("Uses Kima's estimated loudness to lower loud tracks so songs play at a similar level. Never boosts. Not available on iPhone/iPad.")}
            </p>
        </section>
    );
}
