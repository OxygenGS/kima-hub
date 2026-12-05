/**
 * MusicScannerService's helpers, through a subclass that exposes them, and the
 * artistNormalization utilities it uses.
 */

// All mocks must be before imports
jest.mock('../../utils/db', () => ({
    prisma: {
        artist: { findFirst: jest.fn() },
        downloadJob: { findMany: jest.fn() },
        discoveryAlbum: { findFirst: jest.fn() },
        album: { findFirst: jest.fn() },
        track: { findMany: jest.fn(), deleteMany: jest.fn(), update: jest.fn() },
        playlistItem: { findMany: jest.fn() },
        playlistPendingTrack: { upsert: jest.fn() },
    },
}));

jest.mock('../../utils/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../services/coverArtExtractor', () => ({
    CoverArtExtractor: jest.fn().mockImplementation(() => ({})),
}));

jest.mock('../../services/deezer', () => ({
    deezerService: {},
}));

jest.mock('../../services/artistCountsService', () => ({
    backfillAllArtistCounts: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../services/imageStorage', () => ({
    findLocalArtistImage: jest.fn(),
}));

// AcoustID identification stack (imported by musicScanner). featureDetection
// must be mocked at this boundary: the real one pulls utils/redis -> config,
// whose zod validation requires env vars this unit suite does not provide.
jest.mock('../../services/featureDetection', () => ({
    featureDetection: {
        getFeatures: jest.fn().mockResolvedValue({
            musicCNN: false,
            vibeEmbeddings: false,
            audiobookshelfEnabled: false,
            fpcalc: true,
        }),
    },
}));

jest.mock('../../services/acoustidService', () => ({
    acoustidService: { lookup: jest.fn().mockResolvedValue(null) },
}));

jest.mock('../../services/fpcalc', () => ({
    fpcalcService: {
        isAvailable: jest.fn().mockResolvedValue(false),
        fingerprintFile: jest.fn().mockResolvedValue(null),
    },
}));

// music-metadata is mapped to backend/__mocks__/music-metadata.js in
// jest.config.js. No second (virtual) factory here: it could hand the scanner a
// different module than the mapped one, depending on worker module state.

import { MusicScannerService } from '../musicScanner';
import { normalizeArtistName } from '../artistIdentity';
import {
    canonicalizeVariousArtists,
    sanitizeTagString,
    parseArtistFromPath,
    extractArtistFromRelativePath,
} from '../../utils/artistNormalization';

// Expose private methods for direct testing
class TestableMusicScanner extends MusicScannerService {
    public isDiscovery(relativePath: string): boolean {
        return (this as any).isDiscoveryPath(relativePath);
    }

    public normalize(str: string): string {
        return (this as any).normalizeForMatching(str);
    }

    public checkDiscovery(artist: string, album: string): Promise<boolean> {
        return (this as any).isDiscoveryDownload(artist, album);
    }
}

const scanner = new TestableMusicScanner();

// ---------------------------------------------------------------------------
// isDiscoveryPath
// ---------------------------------------------------------------------------

describe('MusicScannerService.isDiscoveryPath', () => {
    it('returns true for paths starting with "discovery/"', () => {
        expect(scanner.isDiscovery('discovery/Artist/Album/01.flac')).toBe(true);
    });

    it('returns true for paths starting with "discover/"', () => {
        expect(scanner.isDiscovery('discover/Artist/Album/01.mp3')).toBe(true);
    });

    it('returns true for mixed-case "Discovery/" prefix', () => {
        expect(scanner.isDiscovery('Discovery/Radiohead/OK Computer/01.flac')).toBe(true);
    });

    it('returns true for mixed-case "DISCOVER/" prefix', () => {
        expect(scanner.isDiscovery('DISCOVER/Tool/Lateralus/09.flac')).toBe(true);
    });

    it('returns false for standard library paths', () => {
        expect(scanner.isDiscovery('Artist/Album/01.flac')).toBe(false);
    });

    it('returns false for paths containing "discovery" mid-string', () => {
        // "nodiscovery/" does not start with discovery/
        expect(scanner.isDiscovery('music/discovery/Artist/01.flac')).toBe(false);
    });

    it('returns false for Singles/ paths', () => {
        expect(scanner.isDiscovery('Singles/Artist - Track.mp3')).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// normalizeForMatching
// ---------------------------------------------------------------------------

describe('MusicScannerService.normalizeForMatching', () => {
    it('lowercases input', () => {
        expect(scanner.normalize('Radiohead')).toBe('radiohead');
    });

    it('trims leading and trailing whitespace', () => {
        expect(scanner.normalize('  Tool  ')).toBe('tool');
    });

    it('strips diacritics (café -> cafe)', () => {
        expect(scanner.normalize('café')).toBe('cafe');
    });

    it('normalizes various dash forms to hyphen', () => {
        // em dash, en dash -> hyphen
        const result = scanner.normalize('Alt\u2013J');
        expect(result).toBe('alt-j');
    });

    it('strips unicode apostrophe forms not in the keep-set', () => {
        // U+2019 right single quote is not in the character class [''´`], so
        // it falls through to the final strip step and is removed
        expect(scanner.normalize("it\u2019s")).toBe('its');
    });

    it('collapses multiple internal spaces', () => {
        expect(scanner.normalize('Alice  In   Chains')).toBe('alice in chains');
    });

    it('removes characters outside word/space/quote/dash set', () => {
        expect(scanner.normalize('Tool!')).toBe('tool');
        expect(scanner.normalize('Artist (feat. Someone)')).toBe('artist feat someone');
    });
});

describe('MusicScannerService.normalizeForMatching (non-Latin scripts)', () => {
    it('keeps letters of every script instead of folding them to ""', () => {
        expect(scanner.normalize('椎名林檎')).toBe('椎名林檎');
        expect(scanner.normalize('Кино')).toBe('кино');
        expect(scanner.normalize('椎名林檎')).not.toBe(scanner.normalize('宇多田ヒカル'));
    });
});

// ---------------------------------------------------------------------------
// isDiscoveryDownload: a library album must not be taken for a discovery
// ---------------------------------------------------------------------------

describe('MusicScannerService.isDiscoveryDownload', () => {
    const { prisma } = jest.requireMock('../../utils/db');

    beforeEach(() => {
        prisma.downloadJob.findMany.mockReset().mockResolvedValue([]);
        prisma.discoveryAlbum.findFirst.mockReset().mockResolvedValue(null);
        prisma.album.findFirst.mockReset().mockResolvedValue(null);
    });

    it('a job with no artist/album metadata does not match every album', async () => {
        prisma.downloadJob.findMany.mockResolvedValue([{ id: 'j1', metadata: {} }]);
        await expect(scanner.checkDiscovery('Queen', 'A Night at the Opera')).resolves.toBe(false);
    });

    it('two different non-Latin albums do not match each other', async () => {
        prisma.downloadJob.findMany.mockResolvedValue([
            { id: 'j1', metadata: { artistName: '宇多田ヒカル', albumTitle: '初恋' } },
        ]);
        await expect(scanner.checkDiscovery('椎名林檎', '無罪モラトリアム')).resolves.toBe(false);
    });

    it('a generic title alone (album-only pass) is not a discovery match', async () => {
        prisma.downloadJob.findMany.mockResolvedValue([
            { id: 'j1', metadata: { artistName: 'ABBA', albumTitle: 'Greatest Hits' } },
        ]);
        await expect(scanner.checkDiscovery('Queen', 'Greatest Hits')).resolves.toBe(false);
    });

    it('a distinctive title shared with a discovery job still matches (featured artist)', async () => {
        prisma.downloadJob.findMany.mockResolvedValue([
            { id: 'j1', metadata: { artistName: 'Daft Punk', albumTitle: 'Random Access Memories' } },
        ]);
        await expect(scanner.checkDiscovery('Pharrell Williams', 'Random Access Memories')).resolves.toBe(true);
    });

    it('the DiscoveryAlbum title lookup needs the artist for a generic title', async () => {
        await scanner.checkDiscovery('Queen', 'Greatest Hits');
        const titleWhere = prisma.discoveryAlbum.findFirst.mock.calls[0][0].where;
        expect(titleWhere.artistName).toEqual({ equals: 'Queen', mode: 'insensitive' });
    });

    it('a DELETED discovery of the artist does not claim a newly added album', async () => {
        await scanner.checkDiscovery('Broods', 'Evergreen');
        const artistWhere = prisma.discoveryAlbum.findFirst.mock.calls[1][0].where;
        expect(artistWhere.status.in).not.toContain('DELETED');
    });
});

// ---------------------------------------------------------------------------
// normalizeArtistName
// ---------------------------------------------------------------------------

describe('normalizeArtistName', () => {
    it('lowercases and strips diacritics', () => {
        expect(normalizeArtistName('Ólafur Arnalds')).toBe('olafur arnalds');
    });

    it('normalizes & to "and"', () => {
        expect(normalizeArtistName('Of Mice & Men')).toBe('of mice and men');
    });

    it('collapses multiple spaces', () => {
        expect(normalizeArtistName('The  National')).toBe('the national');
    });

    it('handles null-like input gracefully', () => {
        expect(normalizeArtistName(null as any)).toBe('');
    });

    it('handles empty string', () => {
        expect(normalizeArtistName('')).toBe('');
    });
});

// ---------------------------------------------------------------------------
// canonicalizeVariousArtists
// ---------------------------------------------------------------------------

describe('canonicalizeVariousArtists', () => {
    it('canonicalizes "VA" to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('VA')).toBe('Various Artists');
    });

    it('canonicalizes "V.A." to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('V.A.')).toBe('Various Artists');
    });

    it('canonicalizes "V/A" to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('V/A')).toBe('Various Artists');
    });

    it('canonicalizes "Various" to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('Various')).toBe('Various Artists');
    });

    it('canonicalizes "Various Artist" (singular) to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('Various Artist')).toBe('Various Artists');
    });

    it('canonicalizes "<Various Artists>" (angle brackets) to "Various Artists"', () => {
        expect(canonicalizeVariousArtists('<Various Artists>')).toBe('Various Artists');
    });

    it('leaves real artist names unchanged', () => {
        expect(canonicalizeVariousArtists('Radiohead')).toBe('Radiohead');
        expect(canonicalizeVariousArtists('Vampire Weekend')).toBe('Vampire Weekend');
    });
});


// ---------------------------------------------------------------------------
// sanitizeTagString
// ---------------------------------------------------------------------------

describe('sanitizeTagString', () => {
    it('returns empty string for null', () => {
        expect(sanitizeTagString(null)).toBe('');
    });

    it('returns empty string for undefined', () => {
        expect(sanitizeTagString(undefined)).toBe('');
    });

    it('strips null bytes', () => {
        expect(sanitizeTagString('Track\x00Name')).toBe('TrackName');
    });

    it('strips ASCII control characters', () => {
        expect(sanitizeTagString('Track\x08Name')).toBe('TrackName');
    });

    it('preserves normal Unicode (accents, CJK, emoji)', () => {
        expect(sanitizeTagString('Björk')).toBe('Björk');
        expect(sanitizeTagString('音楽')).toBe('音楽');
    });

    it('trims leading and trailing whitespace', () => {
        expect(sanitizeTagString('  Track  ')).toBe('Track');
    });
});


// ---------------------------------------------------------------------------
// parseArtistFromPath
// ---------------------------------------------------------------------------

describe('parseArtistFromPath', () => {
    it('extracts artist from "Artist - Album" pattern', () => {
        expect(parseArtistFromPath('Radiohead - OK Computer')).toBe('Radiohead');
    });

    it('extracts artist from "Artist - Album (Year)" pattern', () => {
        expect(parseArtistFromPath('Tool - Lateralus (2001)')).toBe('Tool');
    });

    it('returns null for empty string', () => {
        expect(parseArtistFromPath('')).toBeNull();
    });

    it('returns null when folder name has no extractable artist', () => {
        // A bare album name with no separator
        expect(parseArtistFromPath('Unknown')).toBeNull();
    });
});

// ---------------------------------------------------------------------------
// extractArtistFromRelativePath
// ---------------------------------------------------------------------------

describe('extractArtistFromRelativePath', () => {
    it('extracts artist from standard Artist/Album/Track.ext layout (grandparent folder)', () => {
        const result = extractArtistFromRelativePath('Radiohead/OK Computer/01 - Airbag.flac');
        expect(result).toBe('Radiohead');
    });

    it('returns null for a bare filename with no folder hierarchy', () => {
        const result = extractArtistFromRelativePath('track.mp3');
        expect(result).toBeNull();
    });
});
