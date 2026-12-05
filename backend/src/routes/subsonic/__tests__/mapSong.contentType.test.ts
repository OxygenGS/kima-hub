import { canDirectPlayRequestedFormat, mapSong } from "../mappers";

const album = { id: "al1", title: "Album", displayTitle: null, year: 2020 };

function song(mime: string | null, filePath: string | null) {
    return mapSong(
        { id: "t1", title: "T", trackNo: 1, discNumber: 1, duration: 200, filePath, mime, fileSize: 1234 },
        album,
        "Artist",
        "ar1",
    );
}

describe("mapSong contentType/suffix match what stream.view sends", () => {
    // stream.view answers with the Content-Type of the file extension.
    it("advertises an AAC .m4a (scanner codec 'MPEG-4/AAC') as audio/mp4, not mp3", () => {
        const s = song("MPEG-4/AAC", "Artist/Album/01.m4a");
        expect(s["@_contentType"]).toBe("audio/mp4");
        expect(s["@_suffix"]).toBe("m4a");
    });

    it("advertises Ogg Vorbis (codec 'Vorbis I') as audio/ogg", () => {
        const s = song("Vorbis I", "Artist/Album/01.ogg");
        expect(s["@_contentType"]).toBe("audio/ogg");
        expect(s["@_suffix"]).toBe("ogg");
    });

    it("keeps MP3 and FLAC as before", () => {
        expect(song("MPEG 1 Layer 3", "a/b.mp3")["@_contentType"]).toBe("audio/mpeg");
        expect(song("MPEG 1 Layer 3", "a/b.mp3")["@_suffix"]).toBe("mp3");
        expect(song("FLAC", "a/b.flac")["@_contentType"]).toBe("audio/flac");
        expect(song("FLAC", "a/b.flac")["@_suffix"]).toBe("flac");
    });

    it("falls back to the codec label without a file path", () => {
        expect(song("MPEG-4/AAC", null)["@_contentType"]).toBe("audio/mp4");
        expect(song("MPEG-4/AAC", null)["@_suffix"]).toBe("m4a");
        expect(song("Vorbis I", null)["@_suffix"]).toBe("ogg");
    });

    it("no longer claims an AAC source can direct-play a requested mp3", () => {
        expect(canDirectPlayRequestedFormat("MPEG-4/AAC", "mp3")).toBe(false);
        expect(canDirectPlayRequestedFormat("MPEG-4/AAC", "m4a")).toBe(true);
    });
});
