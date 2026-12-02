import {
    BarChart3, BookOpen, CalendarDays, Compass, Download, House, Library, ListMusic, ListOrdered,
    Podcast, Radio, Search, Settings, SlidersVertical, Sparkles, Waves, Globe, type LucideProps,
} from "lucide-react";
import type { NavIconName } from "@/lib/navigation";

const ICONS = {
    home: House,
    library: Library,
    discover: Compass,
    studio: SlidersVertical,
    playlists: ListMusic,
    queue: ListOrdered,
    podcasts: Podcast,
    audiobooks: BookOpen,
    downloads: Download,
    stats: BarChart3,
    flow: Sparkles,
    vibe: Waves,
    radio: Radio,
    releases: CalendarDays,
    browse: Globe,
    search: Search,
    settings: Settings,
} as const satisfies Record<NavIconName, unknown>;

export function NavIcon({ name, ...props }: { name: NavIconName } & LucideProps) {
    const Icon = ICONS[name];
    return <Icon aria-hidden="true" {...props} />;
}
