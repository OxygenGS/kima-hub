"use client";

import { useId, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { Toggle } from "@/components/ui/Toggle";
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

/** Compact switch row for Studio; Settings uses its own row. */
export function VolumeLevelingToggle({ className }: { className?: string }) {
    const { t } = useLanguage();
    const labelId = useId();
    const { supported, enabled, setEnabled } = useVolumeLeveling();
    return (
        <div className={cn("rounded-control bg-white/[0.04] p-3", className)} data-volume-leveling>
            <div className="flex items-center justify-between gap-3">
                <span id={labelId} className="text-sm font-bold text-[var(--text-primary)]">{t("Level volume between songs")}</span>
                <Toggle checked={enabled && supported} disabled={!supported} onChange={setEnabled} aria-labelledby={labelId} />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {t("Uses Kima's estimated loudness to lower loud tracks so songs play at a similar level. Never boosts. Not available on iPhone/iPad.")}
            </p>
        </div>
    );
}
