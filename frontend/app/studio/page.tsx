"use client";

import { useLanguage } from "@/lib/i18n/language-context";
import { SoundLabTile } from "@/features/studio/SoundLabTile";
import { TransitionsTile } from "@/features/studio/TransitionsTile";
import { DjStudioTile } from "@/features/studio/DjStudioTile";
import { PartyTile } from "@/features/studio/PartyTile";

/**
 * Studio: every way to shape playback in one place. Each tile wraps the
 * existing feature (Sound Lab session, crossfade/Auto DJ, DJ Studio, Party
 * mode); nothing here changes how they work.
 *
 * Desktop: Sound Lab large on the left, Transitions and DJ Studio stacked in
 * the middle, Party on the right. Phones: one column, desktop-only features
 * say so instead of hiding.
 */
export default function StudioPage() {
    const { t } = useLanguage();
    return (
        <div className="page-shell pb-32 pt-6 normal-case sm:pt-10" data-studio-page>
            <header className="max-w-2xl">
                <p className="text-sm font-bold text-brand-fg">Studio</p>
                <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-[44px] sm:leading-[1.05]">
                    {t("Make it your sound")}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                    {t("Equalizer, smooth transitions, DJ sets and a party with your guests, all in one place.")}
                </p>
            </header>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 lg:grid-cols-[1.25fr_1fr_1fr] lg:gap-[18px]">
                <SoundLabTile className="lg:col-start-1 lg:row-span-2 lg:row-start-1" />
                <PartyTile className="lg:col-start-3 lg:row-span-2 lg:row-start-1" />
                <DjStudioTile className="lg:col-start-2 lg:row-start-2" />
                <TransitionsTile className="lg:col-start-2 lg:row-start-1" />
            </div>
        </div>
    );
}
