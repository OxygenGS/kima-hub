import assert from "node:assert/strict";
import { test } from "node:test";
import { LIBRARY, albumCount, fileName, trackCount } from "./library.mjs";
import { ACCOUNTS, seed } from "./seed.mjs";

test("the generated library is the size the seed waits for", () => {
    assert.equal(albumCount(), 3);
    assert.equal(trackCount(), 8);
});

test("every track has what a scanner needs, and no two share a place on an album", () => {
    for (const { artist, albums } of LIBRARY) {
        assert.ok(artist.length > 0);
        for (const album of albums) {
            assert.ok(["flac", "mp3"].includes(album.format), album.title);
            const places = album.tracks.map((track) => `${track.disc}-${track.number}`);
            assert.equal(new Set(places).size, places.length, `${album.title}: a disc and number used twice`);
            for (const track of album.tracks) assert.ok(track.seconds > 0 && track.hertz > 0 && track.title.length > 0);
        }
    }
});

test("has a track long enough for a play to count, and one too short for it", () => {
    const seconds = LIBRARY.flatMap((artist) => artist.albums).flatMap((album) => album.tracks).map((track) => track.seconds);

    assert.ok(seconds.some((length) => length >= 30));
    assert.ok(seconds.some((length) => length < 10));
});

test("turns a title into a file name every system accepts", () => {
    assert.equal(fileName("Où est la lune ?"), "Où est la lune");
    assert.equal(fileName('A/B\\C: "D"'), "ABC D");
    assert.equal(fileName("Ends with dots..."), "Ends with dots");
});

test("the seed refuses a server that already has accounts, and says why", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
        const route = new URL(url).pathname;
        if (route === "/api/client/info") return new Response(JSON.stringify({ product: "kima-hub", version: "0.0.0", apiLevel: 1 }));
        if (route === "/api/onboarding/register") return new Response(JSON.stringify({ error: "Registration is closed" }), { status: 403 });
        throw new Error(`The seed went on to ${route} after being refused`);
    };
    try {
        await assert.rejects(seed("http://kima.invalid", { log: () => {} }), /already has accounts/);
    } finally {
        globalThis.fetch = realFetch;
    }
});

test("the test accounts cannot be mistaken for real ones", () => {
    for (const account of Object.values(ACCOUNTS)) {
        assert.match(account.username, /^test-/);
        assert.match(account.password, /^kima-test-/);
    }
});
