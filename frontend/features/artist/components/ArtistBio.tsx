"use client";

import { sanitizeRichText } from "@/lib/sanitize-html";
import { useLanguage } from "@/lib/i18n/language-context";
import { SectionHeader } from "@/components/ui/SectionHeader";

interface ArtistBioProps {
  bio: string;
}

export function ArtistBio({ bio }: ArtistBioProps) {
  const { t } = useLanguage();
  if (!bio) return null;

  return (
    <section id="artist-about" className="scroll-mt-28">
      <SectionHeader type="artist" title={t("About")} />
      <div className="bg-surface-1 border border-hairline rounded-card p-4 sm:p-5">
        <div
          className="prose prose-sm md:prose-base prose-invert max-w-none leading-relaxed [&_a]:text-brand-fg [&_a]:no-underline [&_a:hover]:underline"
          style={{ color: "var(--text-secondary)" }}
          dangerouslySetInnerHTML={{ __html: sanitizeRichText(bio) }}
        />
      </div>
    </section>
  );
}
