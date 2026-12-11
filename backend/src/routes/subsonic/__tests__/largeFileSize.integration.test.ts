/**
 * A song file can pass 2 GiB (a long hi-res WAV or DSF). Its size is stored 64-bit, so the song is filed, and it
 * leaves as a plain number: in Subsonic's `size` and in any row sent as JSON.
 */
import { prisma } from "../../../utils/db";
import { mapSong } from "../mappers";

const THREE_GIB = 3 * 1024 * 1024 * 1024;

beforeAll(async () => {
    await prisma.artist.create({ data: { id: "art_big", name: "Big Artist", identityKey: "a_big" } });
    await prisma.album.create({
        data: { id: "alb_big", rgMbid: "rg_big", artistId: "art_big", title: "Big Album", primaryType: "Album" },
    });
});

afterAll(async () => {
    await prisma.track.deleteMany({ where: { albumId: "alb_big" } });
    await prisma.album.deleteMany({ where: { id: "alb_big" } });
    await prisma.artist.deleteMany({ where: { id: "art_big" } });
});

it("files a song over 2 GiB and reports its size as a number", async () => {
    const track = await prisma.track.create({
        data: {
            id: "trk_big", albumId: "alb_big", title: "Long Take", trackNo: 1, duration: 9000, mime: "WAVE",
            filePath: "/tmp/big/long-take.wav", fileModified: new Date(), fileSize: THREE_GIB,
        },
    });
    expect(track.fileSize).toBe(BigInt(THREE_GIB));

    const album = { id: "alb_big", title: "Big Album", displayTitle: null, year: null };
    expect(mapSong(track, album, "Big Artist", "art_big")["@_size"]).toBe(THREE_GIB);
    expect(JSON.parse(JSON.stringify(track)).fileSize).toBe(THREE_GIB);

    const raw = await prisma.$queryRaw<Array<{ fileSize: bigint }>>`SELECT "fileSize" FROM "Track" WHERE id = 'trk_big'`;
    expect(mapSong({ ...track, fileSize: raw[0].fileSize }, album, "Big Artist", "art_big")["@_size"]).toBe(THREE_GIB);
});

it("stores a podcast episode over 2 GiB", async () => {
    const podcast = await prisma.podcast.create({
        data: { feedUrl: "https://feed.invalid/big.xml", title: "Big Show" },
    });
    try {
        const episode = await prisma.podcastEpisode.create({
            data: {
                podcastId: podcast.id, guid: "big-1", title: "Big Episode", audioUrl: "https://feed.invalid/big.mp3",
                publishedAt: new Date(), fileSize: THREE_GIB,
            },
        });
        expect(Number(episode.fileSize)).toBe(THREE_GIB);
    } finally {
        await prisma.podcast.delete({ where: { id: podcast.id } });
    }
});
