/**
 * The integrity check removes artists that have no album. A library scan makes
 * an artist first and its album a moment later, so the two can meet. The check
 * must never take an artist whose album is being written, or already is.
 * Real database, no prisma mock.
 */

import { prisma } from "../../utils/db";
import { runDataIntegrityCheck } from "../dataIntegrity";

jest.setTimeout(30_000);

const id = (n: string) => `dirace_${n}`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function wipe(): Promise<void> {
    await prisma.$executeRawUnsafe(`DELETE FROM "Artist" WHERE id LIKE 'dirace_%'`);
}

beforeEach(wipe);

afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
});

describe("integrity check beside a running scan", () => {
    it("keeps an artist whose first album is being written while the check runs", async () => {
        await prisma.artist.create({
            data: { id: id("art"), name: "Race Artist", identityKey: id("art") },
        });

        // The scan's album insert is under way: written, not yet committed.
        let albumWritten!: () => void;
        const written = new Promise<void>((resolve) => (albumWritten = resolve));
        let finishScan!: () => void;
        const mayFinish = new Promise<void>((resolve) => (finishScan = resolve));
        const scan = prisma.$transaction(async (tx) => {
            await tx.album.create({
                data: {
                    id: id("alb"),
                    rgMbid: id("rg"),
                    artistId: id("art"),
                    title: "Race Album",
                    primaryType: "Album",
                },
            });
            albumWritten();
            await mayFinish;
        });

        await written;
        const check = runDataIntegrityCheck();
        // Long enough for the check to reach the artist cleanup and wait there.
        await wait(1500);
        finishScan();
        await scan;
        await check;

        expect(await prisma.artist.findUnique({ where: { id: id("art") } })).not.toBeNull();
        expect(await prisma.album.findUnique({ where: { id: id("alb") } })).not.toBeNull();
    });

    it("still removes an artist that has no album", async () => {
        await prisma.artist.create({
            data: { id: id("lonely"), name: "Lonely Artist", identityKey: id("lonely") },
        });

        const report = await runDataIntegrityCheck();

        expect(await prisma.artist.findUnique({ where: { id: id("lonely") } })).toBeNull();
        expect(report.orphanedArtists).toBeGreaterThanOrEqual(1);
    });

    it("moves the albums of a temporary artist to the real one and removes it", async () => {
        await prisma.artist.create({
            data: { id: id("real"), name: "Merge Artist", identityKey: id("real"), normalizedName: id("merge"), mbid: id("mbid") },
        });
        await prisma.artist.create({
            data: { id: id("temp"), name: "Merge Artist", identityKey: id("temp"), normalizedName: id("merge"), mbid: `temp-${id("x")}` },
        });
        await prisma.album.create({
            data: { id: id("old"), rgMbid: id("rg-old"), artistId: id("temp"), title: "Old Album", primaryType: "Album" },
        });

        await runDataIntegrityCheck();

        expect(await prisma.artist.findUnique({ where: { id: id("temp") } })).toBeNull();
        const moved = await prisma.album.findUnique({ where: { id: id("old") } });
        expect(moved?.artistId).toBe(id("real"));
    });
});
