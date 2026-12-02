"use client";

import { Surface } from "@/components/ui/Surface";
import { PartyPanel } from "@/features/party/PartyPanel";

/** Party mode, unchanged: the existing panel inside a Studio tile. */
export function PartyTile({ className }: { className?: string }) {
    return (
        <Surface as="div" radius="tile" padding="none" className={className} data-studio-tile="party" id="party">
            <div className="px-4 py-1 sm:px-5">
                <PartyPanel embedded />
            </div>
        </Surface>
    );
}
