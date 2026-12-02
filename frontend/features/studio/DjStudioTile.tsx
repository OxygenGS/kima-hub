"use client";

import { useId, useState } from "react";
import { Disc3 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Surface } from "@/components/ui/Surface";
import { QueueDjStudio } from "@/features/queue/QueueDjStudio";
import { useAudioState } from "@/lib/audio-context";
import { useLanguage } from "@/lib/i18n/language-context";

/** DJ Studio opens in a dialog over Studio; it prepares a set from the live queue. */
export function DjStudioTile({ className }: { className?: string }) {
    const { t } = useLanguage();
    const headingId = useId();
    const { queue, playbackType } = useAudioState();
    const [open, setOpen] = useState(false);
    const ready = playbackType === "track" && queue.length > 0;

    return (
        <Surface as="section" radius="tile" padding="lg" aria-labelledby={headingId} className={className} data-studio-tile="dj-studio">
            <div className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-tint text-brand-fg">
                        <Disc3 className="h-5 w-5" />
                    </span>
                    <h2 id={headingId} className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">DJ Studio</h2>
                </div>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {t("Prepare a set from your queue by tempo, key and energy. Review it first, then play.")}
                </p>
                {!ready && <p className="text-xs text-[var(--text-muted)]">{t("Play some music first: DJ Studio builds a set from your queue.")}</p>}
                <Button variant={ready ? "primary" : "secondary"} className="mt-auto self-start rounded-pill" disabled={!ready} onClick={() => setOpen(true)}>
                    {t("Open DJ Studio")}
                </Button>
            </div>
            <Modal isOpen={open} onClose={() => setOpen(false)} title="DJ Studio" className="max-h-[85vh] max-w-3xl overflow-y-auto">
                <QueueDjStudio embedded />
            </Modal>
        </Surface>
    );
}
