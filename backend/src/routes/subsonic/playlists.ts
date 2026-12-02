import { Router } from "express";
import { rankForPosition } from "../../utils/lexoRank";
import { allocateAppendRanks, lockPlaylist } from "../../services/playlistService";
import { prisma } from "../../utils/db";
import { subsonicOk, subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { mapSong, wrap } from "./mappers";
import { overrideOr } from "../../utils/metadataOverrides";
import { SUBSONIC_SONG_SELECT, SUBSONIC_SONG_ALBUM_SELECT } from "../../utils/trackSelects";

export const playlistRouter = Router();

const SMART_PLAYLIST_READ_ONLY =
    "Smart playlists are filled by their rules; convert it to a regular playlist to edit its tracks";

// ===================== PLAYLISTS =====================

playlistRouter.all("/getPlaylists.view", wrap(async (req, res) => {
    const userId = req.user!.id;

    const playlists = await prisma.playlist.findMany({
        where: { OR: [{ userId }, { isPublic: true }] },
        select: {
            id: true,
            name: true,
            isPublic: true,
            user: { select: { username: true } },
        },
        orderBy: { createdAt: "desc" },
    });

    // Song count and total duration per playlist, aggregated in SQL instead of
    // loading every item of every visible playlist.
    const totals = playlists.length === 0 ? [] : await prisma.$queryRaw<
        Array<{ playlistId: string; songs: number; duration: number }>
    >`
        SELECT pi."playlistId" AS "playlistId",
               count(*)::int AS songs,
               coalesce(sum(t.duration), 0)::float8 AS duration
        FROM "PlaylistItem" pi
        JOIN "Track" t ON t.id = pi."trackId"
        WHERE pi."playlistId" = ANY(${playlists.map((pl) => pl.id)}::text[])
        GROUP BY pi."playlistId"
    `;
    const totalsById = new Map(totals.map((row) => [row.playlistId, row]));

    return subsonicOk(req, res, {
        playlists: {
            playlist: playlists.map((pl) => ({
                "@_id": pl.id,
                "@_name": pl.name,
                "@_songCount": totalsById.get(pl.id)?.songs ?? 0,
                "@_duration": Math.round(totalsById.get(pl.id)?.duration ?? 0),
                "@_public": pl.isPublic,
                "@_owner": pl.user.username,
            })),
        },
    });
}));

playlistRouter.all("/getPlaylist.view", wrap(async (req, res) => {
    const id = req.query.id as string | undefined;
    if (!id) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "id is required");
    }

    // Access is checked before any item is loaded.
    const playlist = await prisma.playlist.findUnique({
        where: { id },
        select: {
            id: true,
            name: true,
            userId: true,
            isPublic: true,
            user: { select: { username: true } },
        },
    });

    if (!playlist) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Playlist not found");
    }

    if (playlist.userId !== req.user!.id && !playlist.isPublic) {
        return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Access denied");
    }

    const items = await prisma.playlistItem.findMany({
        where: { playlistId: playlist.id },
        orderBy: { rank: "asc" },
        select: {
            track: {
                select: {
                    ...SUBSONIC_SONG_SELECT,
                    album: {
                        select: {
                            ...SUBSONIC_SONG_ALBUM_SELECT,
                            artist: { select: { id: true, name: true, displayName: true } },
                        },
                    },
                },
            },
        },
    });

    let totalDuration = 0;
    const entries = items.map((item) => {
        const { track } = item;
        const { album } = track;
        const artist = album.artist;
        const artistName = overrideOr(artist.displayName, artist.name);
        const artistId = artist.id;
        totalDuration += track.duration ?? 0;
        return mapSong(track, album, artistName, artistId);
    });

    return subsonicOk(req, res, {
        playlist: {
            "@_id": playlist.id,
            "@_name": playlist.name,
            "@_songCount": items.length,
            "@_duration": Math.round(totalDuration),
            "@_public": playlist.isPublic,
            "@_owner": playlist.user.username,
            ...(entries.length > 0 ? { entry: entries } : {}),
        },
    });
}));

playlistRouter.all("/createPlaylist.view", wrap(async (req, res) => {
    const playlistId = req.query.playlistId as string | undefined;
    const name = req.query.name as string | undefined;
    const userId = req.user!.id;

    const rawSongIds = req.query.songId;
    const songIds: string[] = (
        Array.isArray(rawSongIds)
            ? rawSongIds
            : rawSongIds !== undefined
            ? [rawSongIds]
            : []
    ).filter(Boolean) as string[];

    let resolvedPlaylistId: string;

    if (playlistId) {
        const playlist = await prisma.playlist.findUnique({ where: { id: playlistId } });
        if (!playlist) {
            return subsonicError(req, res, SubsonicError.NOT_FOUND, "Playlist not found");
        }
        if (playlist.userId !== userId) {
            return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Access denied");
        }
        if (playlist.smartRules !== null && playlist.smartRules !== undefined) {
            return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, SMART_PLAYLIST_READ_ONLY);
        }

        await prisma.$transaction([
            prisma.playlistItem.deleteMany({ where: { playlistId } }),
            ...(songIds.length > 0 ? [
                prisma.playlistItem.createMany({
                    // rank is the playlist order and must be unique per playlist.
                    data: songIds.map((trackId, index) => ({
                        playlistId,
                        trackId,
                        sort: index,
                        rank: rankForPosition(index),
                    })),
                    skipDuplicates: true,
                }),
            ] : []),
        ]);
        resolvedPlaylistId = playlistId;
    } else if (name) {
        const playlist = await prisma.playlist.create({
            data: { userId, name, isPublic: false },
        });

        if (songIds.length > 0) {
            await prisma.playlistItem.createMany({
                data: songIds.map((trackId, index) => ({
                    playlistId: playlist.id,
                    trackId,
                    sort: index,
                    rank: rankForPosition(index),
                })),
                skipDuplicates: true,
            });
        }
        resolvedPlaylistId = playlist.id;
    } else {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "playlistId or name is required");
    }

    // Return the full playlist per OpenSubsonic spec (since 1.14.0)
    const created = await prisma.playlist.findUnique({
        where: { id: resolvedPlaylistId },
        include: {
            user: { select: { username: true } },
            items: {
                orderBy: { rank: "asc" },
                include: { track: { include: { album: { include: { artist: true } } } } },
            },
        },
    });

    if (!created) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Playlist not found after creation");
    }

    let totalDuration = 0;
    const entries = created.items.map((item) => {
        const { track } = item;
        const { album } = track;
        const artistName = overrideOr(album.artist.displayName, album.artist.name);
        const artistId = album.artist.id;
        totalDuration += track.duration ?? 0;
        return mapSong(track, album, artistName, artistId);
    });

    return subsonicOk(req, res, {
        playlist: {
            "@_id": created.id,
            "@_name": created.name,
            "@_songCount": created.items.length,
            "@_duration": Math.round(totalDuration),
            "@_public": created.isPublic,
            "@_owner": created.user.username,
            ...(entries.length > 0 ? { entry: entries } : {}),
        },
    });
}));

playlistRouter.all("/updatePlaylist.view", wrap(async (req, res) => {
    const playlistId = req.query.playlistId as string | undefined;
    if (!playlistId) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "playlistId is required");
    }

    const playlist = await prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Playlist not found");
    }
    if (playlist.userId !== req.user!.id) {
        return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Access denied");
    }
    // A smart playlist's tracks belong to its rules; renaming and visibility stay allowed.
    const editsTracks = req.query.songIdToAdd !== undefined || req.query.songIndexToRemove !== undefined;
    if (editsTracks && playlist.smartRules !== null && playlist.smartRules !== undefined) {
        return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, SMART_PLAYLIST_READ_ONLY);
    }

    const updateData: { name?: string; isPublic?: boolean } = {};

    const name = req.query.name as string | undefined;
    if (name !== undefined) {
        updateData.name = name;
    }

    const publicParam = req.query.public as string | undefined;
    if (publicParam !== undefined) {
        updateData.isPublic = publicParam === "true";
    }

    if (Object.keys(updateData).length > 0) {
        await prisma.playlist.update({ where: { id: playlistId }, data: updateData });
    }

    const rawSongIdsToAdd = req.query.songIdToAdd;
    const songIdsToAdd: string[] = (
        Array.isArray(rawSongIdsToAdd)
            ? rawSongIdsToAdd
            : rawSongIdsToAdd !== undefined
            ? [rawSongIdsToAdd]
            : []
    ).filter(Boolean) as string[];

    const rawIndexesToRemove = req.query.songIndexToRemove;
    const indexesToRemove: number[] = (
        Array.isArray(rawIndexesToRemove)
            ? rawIndexesToRemove
            : rawIndexesToRemove !== undefined
            ? [rawIndexesToRemove]
            : []
    )
        .map((v) => parseInt(v as string, 10))
        .filter((n) => !isNaN(n));

    if (indexesToRemove.length > 0 || songIdsToAdd.length > 0) {
        await prisma.$transaction(async (tx) => {
            await lockPlaylist(tx, playlistId);

            if (indexesToRemove.length > 0) {
                const currentItems = await tx.playlistItem.findMany({
                    where: { playlistId },
                    orderBy: { rank: "asc" },
                    select: { id: true },
                });
                const idsToDelete = indexesToRemove
                    .filter((i) => i >= 0 && i < currentItems.length)
                    .map((i) => currentItems[i].id);
                if (idsToDelete.length > 0) {
                    await tx.playlistItem.deleteMany({ where: { id: { in: idsToDelete } } });
                }
            }

            if (songIdsToAdd.length > 0) {
                const aggregate = await tx.playlistItem.aggregate({
                    where: { playlistId },
                    _max: { sort: true },
                });
                const maxSort = aggregate._max.sort ?? -1;

                const ranks = await allocateAppendRanks(tx, playlistId, songIdsToAdd.length);
                const rows = songIdsToAdd.map((trackId, index) => ({
                    playlistId,
                    trackId,
                    sort: maxSort + 1 + index,
                    rank: ranks[index],
                }));

                await tx.playlistItem.createMany({
                    data: rows,
                    skipDuplicates: true,
                });
            }
        });
    }

    return subsonicOk(req, res);
}));

playlistRouter.all("/deletePlaylist.view", wrap(async (req, res) => {
    const id = req.query.id as string | undefined;
    if (!id) {
        return subsonicError(req, res, SubsonicError.MISSING_PARAM, "id is required");
    }

    const playlist = await prisma.playlist.findUnique({ where: { id } });
    if (!playlist) {
        return subsonicError(req, res, SubsonicError.NOT_FOUND, "Playlist not found");
    }
    if (playlist.userId !== req.user!.id) {
        return subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Access denied");
    }

    await prisma.playlist.delete({ where: { id } });

    return subsonicOk(req, res);
}));
