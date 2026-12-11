import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../utils/db";
import { subsonicOk, subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { searchService } from "../../services/search";
import { wrap, clamp, parseIntParam, firstArtistGenre, mapAlbum, mapArtist, mapSong } from "./mappers";
import { SUBSONIC_SONG_SELECT, SUBSONIC_SONG_ALBUM_SELECT } from "../../utils/trackSelects";
import { LIBRARY_LOCATION } from "../../services/libraryFilters";
import { overrideOr } from "../../utils/metadataOverrides";

export const searchRouter = Router();

// ===================== SEARCH =====================

searchRouter.all(["/search3.view", "/search2.view", "/search.view"], wrap(async (req, res) => {
    const rawQuery = (req.query.query as string | undefined) ?? "";
    // Symfonium sends query="" (literal quote characters) for fast library sync.
    // OpenSubsonic requires treating it like an empty query, not searching for
    // two quote characters. Keep non-empty quoted search phrases unchanged.
    const query = rawQuery.trim() === '""' ? "" : rawQuery;

    const artistCount = clamp(parseIntParam(req.query.artistCount as string | undefined, 20), 0, 500);
    const albumCount  = clamp(parseIntParam(req.query.albumCount  as string | undefined, 20), 0, 500);
    const songCount   = clamp(parseIntParam(req.query.songCount   as string | undefined, 20), 0, 500);
    const artistOffset = Math.max(0, parseIntParam(req.query.artistOffset as string | undefined, 0));
    const albumOffset  = Math.max(0, parseIntParam(req.query.albumOffset  as string | undefined, 0));
    const songOffset   = Math.max(0, parseIntParam(req.query.songOffset   as string | undefined, 0));

    const isSearch3 = req.path.startsWith("/search3");
    const isLegacySearch = req.path === "/search.view";
    const responseKey = isSearch3 ? "searchResult3" : isLegacySearch ? "searchResult" : "searchResult2";

    if (!query.trim()) {
        // Symfonium uses empty search3 queries to page through the entire music
        // library. Returning an empty object forces its compatibility mode.
        // Fetch each category independently with bounded offsets and ensure
        // DISCOVER-only albums are never exposed as library music.
        if (!isSearch3) return subsonicOk(req, res, { [responseKey]: {} });
        const [artists, albums, tracks] = await Promise.all([
            artistCount ? prisma.artist.findMany({
                where: { albums: { some: { location: LIBRARY_LOCATION } } },
                orderBy: [{ sortName: "asc" }, { id: "asc" }],
                skip: artistOffset, take: artistCount,
                select: { id: true, name: true, displayName: true },
            }) : Promise.resolve([]),
            albumCount ? prisma.album.findMany({
                where: { location: LIBRARY_LOCATION },
                orderBy: [{ sortName: "asc" }, { id: "asc" }],
                skip: albumOffset, take: albumCount,
                select: { id: true, title: true, displayTitle: true, year: true,
                    artistId: true, artist: { select: { name: true, displayName: true } } },
            }) : Promise.resolve([]),
            songCount ? prisma.track.findMany({
                where: { album: { location: LIBRARY_LOCATION }, corrupt: false, missingSince: null },
                orderBy: [{ title: "asc" }, { id: "asc" }],
                skip: songOffset, take: songCount,
                select: { id: true, title: true, displayTitle: true, duration: true, mime: true,
                    trackNo: true, discNumber: true, fileSize: true, filePath: true,
                    albumId: true, album: { select: { title: true, displayTitle: true, year: true,
                        artistId: true, artist: { select: { name: true, displayName: true } } } } },
            }) : Promise.resolve([]),
        ]);
        return subsonicOk(req, res, { searchResult3: {
            ...(artists.length ? { artist: artists.map(a => ({
                "@_id": a.id, "@_name": overrideOr(a.displayName, a.name), "@_coverArt": `ar-${a.id}`,
            })) } : {}),
            ...(albums.length ? { album: albums.map(a => ({
                "@_id": a.id, "@_name": overrideOr(a.displayTitle, a.title),
                "@_artist": overrideOr(a.artist.displayName, a.artist.name), "@_artistId": a.artistId,
                "@_coverArt": a.id, "@_year": a.year || undefined,
            })) } : {}),
            ...(tracks.length ? { song: tracks.map(t => mapSong(
                { id: t.id, title: overrideOr(t.displayTitle, t.title), trackNo: t.trackNo,
                  discNumber: t.discNumber, duration: t.duration, filePath: t.filePath ?? null,
                  mime: t.mime, fileSize: t.fileSize },
                { id: t.albumId, title: t.album.title, displayTitle: t.album.displayTitle,
                  year: t.album.year },
                overrideOr(t.album.artist.displayName, t.album.artist.name), t.album.artistId,
            )) } : {}),
        } });
    }

    // libraryOnly filters DISCOVER albums inside the queries, so a page is
    // never cut short after LIMIT/OFFSET (a short page reads as the last one).
    const [artistHits, albumHits, trackHits] = await Promise.all([
        artistCount > 0
            ? searchService.searchArtists({ query, limit: artistCount, offset: artistOffset, libraryOnly: true })
            : Promise.resolve([]),
        albumCount > 0
            ? searchService.searchAlbums({ query, limit: albumCount, offset: albumOffset, libraryOnly: true })
            : Promise.resolve([]),
        songCount > 0
            ? searchService.searchTracks({ query, limit: songCount, offset: songOffset, libraryOnly: true })
            : Promise.resolve([]),
    ]);

    // The search hits only carry ranking columns; load the full rows so every
    // entry has the fields the spec requires (isDir, songCount, duration, ...),
    // with display overrides, exactly like the browse endpoints.
    const [artistRows, albumRows, songRows] = await Promise.all([
        artistHits.length > 0
            ? prisma.artist.findMany({
                  where: { id: { in: artistHits.map((a) => a.id) } },
                  select: { id: true, name: true, displayName: true, heroUrl: true, libraryAlbumCount: true },
              })
            : Promise.resolve([]),
        albumHits.length > 0
            ? prisma.album.findMany({
                  where: { id: { in: albumHits.map((a) => a.id) } },
                  include: {
                      artist: { select: { id: true, name: true, displayName: true, genres: true, userGenres: true } },
                      tracks: { where: { corrupt: false, missingSince: null }, select: { duration: true } },
                  },
              })
            : Promise.resolve([]),
        trackHits.length > 0
            ? prisma.track.findMany({
                  where: { id: { in: trackHits.map((t) => t.id) } },
                  select: {
                      ...SUBSONIC_SONG_SELECT,
                      album: {
                          select: {
                              ...SUBSONIC_SONG_ALBUM_SELECT,
                              artist: { select: { id: true, name: true, displayName: true, genres: true, userGenres: true } },
                          },
                      },
                  },
              })
            : Promise.resolve([]),
    ]);

    const result: Record<string, unknown> = {};

    const artistById = new Map(artistRows.map((a) => [a.id, a]));
    const artists = artistHits.flatMap((hit) => {
        const a = artistById.get(hit.id);
        return a ? [mapArtist({ ...a, albumCount: a.libraryAlbumCount })] : [];
    });
    if (artists.length > 0) result.artist = artists;

    const albumById = new Map(albumRows.map((a) => [a.id, a]));
    const albums = albumHits.flatMap((hit) => {
        const al = albumById.get(hit.id);
        if (!al) return [];
        const artistName = overrideOr(al.artist.displayName, al.artist.name);
        return [mapAlbum({
            ...al,
            songCount: al.tracks.length,
            duration: al.tracks.reduce((sum, t) => sum + (t.duration ?? 0), 0),
            genre: firstArtistGenre(al.artist.genres, al.artist.userGenres),
        }, artistName)];
    });
    if (albums.length > 0) result.album = albums;

    const songById = new Map(songRows.map((t) => [t.id, t]));
    const songs = trackHits.flatMap((hit) => {
        const t = songById.get(hit.id);
        if (!t) return [];
        const artist = t.album.artist;
        return [mapSong(
            t,
            t.album,
            overrideOr(artist.displayName, artist.name),
            artist.id,
            firstArtistGenre(artist.genres, artist.userGenres),
        )];
    });
    if (songs.length > 0) result.song = songs;

    return subsonicOk(req, res, { [responseKey]: result });
}));

// ===================== RANDOM SONGS =====================

searchRouter.all("/getRandomSongs.view", wrap(async (req, res) => {
    const size  = clamp(parseIntParam(req.query.size as string | undefined, 10), 1, 500);
    const genre = req.query.genre as string | undefined;
    const fromYear = req.query.fromYear !== undefined && req.query.fromYear !== ""
        ? parseInt(req.query.fromYear as string, 10)
        : undefined;
    const toYear = req.query.toYear !== undefined && req.query.toYear !== ""
        ? parseInt(req.query.toYear as string, 10)
        : undefined;

    // Never hand out songs whose file is gone or unreadable: stream.view would fail on them.
    const whereConditions: Prisma.Sql[] = [
        Prisma.sql`t.corrupt = false`,
        Prisma.sql`t."missingSince" IS NULL`,
        Prisma.sql`al.location = 'LIBRARY'`,
    ];

    if (fromYear !== undefined && !isNaN(fromYear) && toYear !== undefined && !isNaN(toYear)) {
        const lo = Math.min(fromYear, toYear);
        const hi = Math.max(fromYear, toYear);
        whereConditions.push(Prisma.sql`al.year BETWEEN ${lo} AND ${hi}`);
    } else if (fromYear !== undefined && !isNaN(fromYear)) {
        whereConditions.push(Prisma.sql`al.year >= ${fromYear}`);
    } else if (toYear !== undefined && !isNaN(toYear)) {
        whereConditions.push(Prisma.sql`al.year <= ${toYear}`);
    }

    if (genre) {
        // Genre lives on Artist, not Album — filter via artist's enriched genres
        whereConditions.push(Prisma.sql`EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(
                COALESCE(NULLIF(NULLIF(ar."userGenres", 'null'::jsonb), '[]'::jsonb), ar.genres)
            ) g WHERE g ILIKE '%' || ${genre} || '%'
        )`);
    }

    const whereClause = Prisma.join(whereConditions, " AND ");

    const rows = await prisma.$queryRaw<{
        id: string;
        title: string;
        trackNo: number | null;
        discNumber: number | null;
        duration: number | null;
        mime: string | null;
        fileSize: bigint | number | null;
        filePath: string | null;
        albumId: string;
        albumTitle: string;
        albumDisplayTitle: string | null;
        albumYear: number | null;
        artistId: string;
        artistName: string;
        artistDisplayName: string | null;
        artistGenres: unknown;
        artistUserGenres: unknown;
    }[]>`
        SELECT t.id, t.title, t."trackNo", t."discNumber", t.duration, t.mime, t."fileSize", t."filePath",
               al.id AS "albumId", al.title AS "albumTitle", al."displayTitle" AS "albumDisplayTitle", al.year AS "albumYear",
               ar.id AS "artistId", ar.name AS "artistName", ar."displayName" AS "artistDisplayName",
               ar.genres AS "artistGenres", ar."userGenres" AS "artistUserGenres"
        FROM "Track" t
        JOIN "Album" al ON t."albumId" = al.id
        JOIN "Artist" ar ON al."artistId" = ar.id
        WHERE ${whereClause}
        ORDER BY RANDOM()
        LIMIT ${size}
    `;

    // mapSong, like every other song list: a MIME contentType from the file
    // extension (not the codec label), suffix, isDir, parent, bitRate.
    const songs = rows.map((r) => mapSong(
        {
            id: r.id,
            title: r.title,
            trackNo: r.trackNo,
            discNumber: r.discNumber,
            duration: r.duration,
            filePath: r.filePath,
            mime: r.mime,
            fileSize: r.fileSize,
        },
        { id: r.albumId, title: r.albumTitle, displayTitle: r.albumDisplayTitle, year: r.albumYear },
        overrideOr(r.artistDisplayName, r.artistName),
        r.artistId,
        firstArtistGenre(r.artistGenres, r.artistUserGenres),
    ));

    return subsonicOk(req, res, {
        randomSongs: songs.length > 0 ? { song: songs } : {},
    });
}));

// ===================== SONGS BY GENRE =====================

searchRouter.all("/getSongsByGenre.view", wrap(async (req, res) => {
    const genre = req.query.genre as string | undefined;
    if (!genre) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: genre");
    }

    const count = clamp(parseIntParam(req.query.count as string | undefined, 50), 1, 500);
    const offset = Math.max(0, parseIntParam(req.query.offset as string | undefined, 0));

    const rows = await prisma.$queryRaw<{
        id: string;
        title: string;
        trackNo: number | null;
        discNumber: number | null;
        duration: number | null;
        mime: string | null;
        fileSize: bigint | number | null;
        filePath: string | null;
        albumId: string;
        albumTitle: string;
        albumDisplayTitle: string | null;
        albumYear: number | null;
        artistId: string;
        artistName: string;
        artistDisplayName: string | null;
        artistGenres: unknown;
        artistUserGenres: unknown;
    }[]>`
        SELECT t.id, t.title, t."trackNo", t."discNumber", t.duration, t.mime, t."fileSize", t."filePath",
               al.id AS "albumId", al.title AS "albumTitle", al."displayTitle" AS "albumDisplayTitle", al.year AS "albumYear",
               ar.id AS "artistId", ar.name AS "artistName", ar."displayName" AS "artistDisplayName",
               ar.genres AS "artistGenres", ar."userGenres" AS "artistUserGenres"
        FROM "Track" t
        JOIN "Album" al ON t."albumId" = al.id
        JOIN "Artist" ar ON al."artistId" = ar.id
        WHERE t.corrupt = false
          AND t."missingSince" IS NULL
          AND al.location = 'LIBRARY'
          AND EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(
                COALESCE(NULLIF(NULLIF(ar."userGenres", 'null'::jsonb), '[]'::jsonb), ar.genres)
            ) g WHERE g ILIKE '%' || ${genre} || '%'
          )
        ORDER BY LOWER(t.title) ASC, t.title ASC
        OFFSET ${offset}
        LIMIT ${count}
    `;

    const songs = rows.map((row) => {
        const artistName = row.artistDisplayName || row.artistName;
        const songGenre = firstArtistGenre(row.artistGenres, row.artistUserGenres);
        return mapSong(
            {
                id: row.id,
                title: row.title,
                trackNo: row.trackNo,
                discNumber: row.discNumber,
                duration: row.duration,
                filePath: row.filePath,
                mime: row.mime,
                fileSize: row.fileSize,
            },
            {
                id: row.albumId,
                title: row.albumTitle,
                displayTitle: row.albumDisplayTitle,
                year: row.albumYear,
            },
            artistName,
            row.artistId,
            songGenre
        );
    });

    return subsonicOk(req, res, {
        songsByGenre: songs.length > 0 ? { song: songs } : {},
    });
}));

// ===================== TOP SONGS =====================

searchRouter.all("/getTopSongs.view", wrap(async (req, res) => {
    const artistParam = req.query.artist as string | undefined;
    if (!artistParam) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: artist");
    }

    const count = clamp(parseIntParam(req.query.count as string | undefined, 50), 1, 500);

    const artist = await prisma.artist.findFirst({
        where: {
            OR: [
                { name: { equals: artistParam, mode: "insensitive" } },
                { displayName: { equals: artistParam, mode: "insensitive" } },
                { name: { contains: artistParam, mode: "insensitive" } },
                { displayName: { contains: artistParam, mode: "insensitive" } },
            ],
            libraryAlbumCount: { gt: 0 },
        },
        select: { id: true, name: true, displayName: true, genres: true, userGenres: true },
    });

    if (!artist) {
        return subsonicOk(req, res, { topSongs: {} });
    }

    const rows = await prisma.$queryRaw<{
        id: string;
        title: string;
        trackNo: number | null;
        discNumber: number | null;
        duration: number | null;
        mime: string | null;
        fileSize: bigint | number | null;
        filePath: string | null;
        albumId: string;
        albumTitle: string;
        albumDisplayTitle: string | null;
        albumYear: number | null;
        playCount: number;
    }[]>`
        SELECT t.id, t.title, t."trackNo", t."discNumber", t.duration, t.mime, t."fileSize", t."filePath",
               al.id AS "albumId", al.title AS "albumTitle", al."displayTitle" AS "albumDisplayTitle", al.year AS "albumYear",
               COUNT(p.id)::int AS "playCount"
        FROM "Track" t
        JOIN "Album" al ON t."albumId" = al.id
        LEFT JOIN "Play" p ON p."trackId" = t.id
        WHERE al.location = 'LIBRARY'
          AND t.corrupt = false
          AND t."missingSince" IS NULL
          AND al."artistId" = ${artist.id}
        GROUP BY t.id, t.title, t."trackNo", t."discNumber", t.duration, t.mime, t."fileSize", t."filePath",
                 al.id, al.title, al."displayTitle", al.year
        ORDER BY "playCount" DESC, LOWER(t.title) ASC, t.title ASC
        LIMIT ${count}
    `;

    const artistName = overrideOr(artist.displayName, artist.name);
    const genre = firstArtistGenre(artist.genres, artist.userGenres);

    const songs = rows.map((row) =>
        mapSong(
            {
                id: row.id,
                title: row.title,
                trackNo: row.trackNo,
                discNumber: row.discNumber,
                duration: row.duration,
                filePath: row.filePath,
                mime: row.mime,
                fileSize: row.fileSize,
            },
            {
                id: row.albumId,
                title: row.albumTitle,
                displayTitle: row.albumDisplayTitle,
                year: row.albumYear,
            },
            artistName,
            artist.id,
            genre
        )
    );

    return subsonicOk(req, res, {
        topSongs: songs.length > 0 ? { song: songs } : {},
    });
}));

// ===================== SIMILAR SONGS =====================

searchRouter.all(["/getSimilarSongs2.view", "/getSimilarSongs.view"], wrap(async (req, res) => {
    const id = req.query.id as string | undefined;
    if (!id) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "Required parameter is missing: id");
    }

    const count = clamp(parseIntParam(req.query.count as string | undefined, 50), 1, 500);

    // `id` may be an artist, album or song; clients usually send a song id.
    let artistId: string | null = null;
    const track = await prisma.track.findUnique({
        where: { id },
        select: { album: { select: { artistId: true } } },
    });
    if (track) {
        artistId = track.album.artistId;
    } else {
        const album = await prisma.album.findUnique({
            where: { id },
            select: { artistId: true },
        });
        artistId =
            album?.artistId ??
            (await prisma.artist.findUnique({ where: { id }, select: { id: true } }))?.id ??
            null;
    }

    if (!artistId) {
        const emptyKey = req.path.startsWith("/getSimilarSongs2") ? "similarSongs2" : "similarSongs";
        return subsonicOk(req, res, { [emptyKey]: {} });
    }

    const similarArtists = await prisma.similarArtist.findMany({
        where: {
            fromArtistId: artistId,
            toArtist: { libraryAlbumCount: { gt: 0 } },
        },
        orderBy: { weight: "desc" },
        take: 50,
        select: { toArtistId: true },
    });

    const artistIds = Array.from(
        new Set([artistId, ...similarArtists.map((item) => item.toArtistId)])
    );

    if (artistIds.length === 0) {
        const emptyKey = req.path.startsWith("/getSimilarSongs2") ? "similarSongs2" : "similarSongs";
        return subsonicOk(req, res, { [emptyKey]: {} });
    }

    const artistIdList = artistIds.map((artistId) => Prisma.sql`${artistId}`);

    const rows = await prisma.$queryRaw<{
        id: string;
        title: string;
        trackNo: number | null;
        discNumber: number | null;
        duration: number | null;
        mime: string | null;
        fileSize: bigint | number | null;
        filePath: string | null;
        albumId: string;
        albumTitle: string;
        albumDisplayTitle: string | null;
        albumYear: number | null;
        artistId: string;
        artistName: string;
        artistDisplayName: string | null;
        artistGenres: unknown;
        artistUserGenres: unknown;
    }[]>`
        SELECT t.id, t.title, t."trackNo", t."discNumber", t.duration, t.mime, t."fileSize", t."filePath",
               al.id AS "albumId", al.title AS "albumTitle", al."displayTitle" AS "albumDisplayTitle", al.year AS "albumYear",
               ar.id AS "artistId", ar.name AS "artistName", ar."displayName" AS "artistDisplayName",
               ar.genres AS "artistGenres", ar."userGenres" AS "artistUserGenres"
        FROM "Track" t
        JOIN "Album" al ON t."albumId" = al.id
        JOIN "Artist" ar ON al."artistId" = ar.id
        WHERE al.location = 'LIBRARY'
          AND t.corrupt = false
          AND t."missingSince" IS NULL
          AND al."artistId" IN (${Prisma.join(artistIdList, ", ")})
        ORDER BY RANDOM()
        LIMIT ${count}
    `;

    const songs = rows.map((row) => {
        const artistName = row.artistDisplayName || row.artistName;
        const songGenre = firstArtistGenre(row.artistGenres, row.artistUserGenres);
        return mapSong(
            {
                id: row.id,
                title: row.title,
                trackNo: row.trackNo,
                discNumber: row.discNumber,
                duration: row.duration,
                filePath: row.filePath,
                mime: row.mime,
                fileSize: row.fileSize,
            },
            {
                id: row.albumId,
                title: row.albumTitle,
                displayTitle: row.albumDisplayTitle,
                year: row.albumYear,
            },
            artistName,
            row.artistId,
            songGenre
        );
    });

    const responseKey = req.path.startsWith("/getSimilarSongs2") ? "similarSongs2" : "similarSongs";
    return subsonicOk(req, res, {
        [responseKey]: songs.length > 0 ? { song: songs } : {},
    });
}));
