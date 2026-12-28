/**
 * An episode's identity: its guid, else its link, else its title, else its audio address, so items with none of
 * the first three still tell each other apart. An item without audio is not an episode.
 */
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
const mockGet = jest.fn();
jest.mock("../../utils/safeHttp", () => ({
    ...jest.requireActual("../../utils/safeHttp"),
    safeAxiosGet: (...args: unknown[]) => mockGet(...args),
}));

import { rssParserService } from "../rss-parser";

const AUDIO = (url: string) => `<enclosure url="${url}" length="1000" type="audio/mpeg"/>`;

const FEED = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Identity Show</title>
<item>${AUDIO("https://cdn.example.invalid/a.mp3")}</item>
<item>${AUDIO("https://cdn.example.invalid/b.mp3")}</item>
<item><title>All Three</title><link>https://ep.example/all</link><guid>g-all</guid>${AUDIO("https://cdn.example.invalid/all.mp3")}</item>
<item><title>Link And Title</title><link>https://ep.example/link</link>${AUDIO("https://cdn.example.invalid/link.mp3")}</item>
<item><title>Title Only</title>${AUDIO("https://cdn.example.invalid/title.mp3")}</item>
<item><description>A picture is not audio.</description><enclosure url="https://img.example/x.png" length="10" type="image/png"/></item>
<item><description>No enclosure at all.</description></item>
</channel></rss>`;

const parse = async () => {
    mockGet.mockResolvedValue({ status: 200, data: FEED, headers: {} });
    const feed = await rssParserService.parseFeed("https://feeds.example.invalid/feed.xml");
    if (feed.notModified) throw new Error("expected a parsed feed");
    return feed;
};

it("items with no guid, link or title take their own audio address as their guid", async () => {
    const feed = await parse();
    const bare = feed.episodes.filter((e) => e.title === "Unknown Episode");
    expect(bare.map((e) => e.guid)).toEqual([
        "https://cdn.example.invalid/a.mp3",
        "https://cdn.example.invalid/b.mp3",
    ]);
});

it("keeps the guid, then the link, then the title when an item has them", async () => {
    const feed = await parse();
    expect(feed.episodes.map((e) => e.guid)).toEqual([
        "https://cdn.example.invalid/a.mp3",
        "https://cdn.example.invalid/b.mp3",
        "g-all",
        "https://ep.example/link",
        "Title Only",
    ]);
});

it("an item without audio is not an episode", async () => {
    const feed = await parse();
    expect(feed.episodes).toHaveLength(5);
});
