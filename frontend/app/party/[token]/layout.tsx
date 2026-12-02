import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "party - kima",
    description: "request songs for the party",
    // A join link is a capability: keep it out of search engines and link previews.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
};

export default function PartyLayout({ children }: { children: React.ReactNode }) {
    return children;
}
