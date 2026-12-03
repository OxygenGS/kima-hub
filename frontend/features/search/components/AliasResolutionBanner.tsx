import type { AliasInfo } from "../types";

interface AliasResolutionBannerProps {
    aliasInfo: AliasInfo;
}

export function AliasResolutionBanner({ aliasInfo }: AliasResolutionBannerProps) {
    return (
        <div className="text-sm text-[var(--text-secondary)] mb-4">
            Showing results for{" "}
            <span className="text-[var(--text-primary)] font-medium">{aliasInfo.canonical}</span>
            {" "}(searched &quot;{aliasInfo.original}&quot;)
        </div>
    );
}
