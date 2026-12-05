/**
 * Second-factor edges: a recovery code is consumed once even under concurrent
 * logins, a non-string code is a 400 rather than a crash, 2FA cannot be
 * re-enrolled over an active one, and an admin's delete removes the rows that
 * have no cascade.
 */

jest.mock('../../utils/db', () => ({
    prisma: {
        user: {
            findUnique: jest.fn(),
            update: jest.fn(),
            updateMany: jest.fn(),
        },
        $transaction: jest.fn(),
    },
}));

jest.mock('../../utils/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../utils/encryption', () => ({
    encrypt: jest.fn((v: string) => `enc:${v}`),
    decrypt: jest.fn((v: string) => v.replace('enc:', '')),
}));

import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import authRoutes from '../../routes/auth';
import { generateToken, clearUserCache } from '../../middleware/auth';
import { prisma } from '../../utils/db';

const app = express();
app.use(express.json());
app.use('/auth', authRoutes);

const sha = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

beforeEach(() => {
    jest.clearAllMocks();
    clearUserCache();
});

describe('POST /auth/login with a recovery code', () => {
    async function twoFactorUser(username: string) {
        return {
            id: `id-${username}`,
            username,
            role: 'user',
            tokenVersion: 0,
            passwordHash: await bcrypt.hash('pw', 4),
            twoFactorEnabled: true,
            twoFactorSecret: 'enc:JBSWY3DPEHPK3PXP',
            twoFactorRecoveryCodes: `enc:${sha('ABCD1234')},${sha('FFFF0000')}`,
        };
    }

    it('consumes the code with a compare-and-set on the stored codes', async () => {
        const user = await twoFactorUser('rc-ok');
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);
        (prisma.user.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

        const res = await request(app).post('/auth/login')
            .send({ username: 'rc-ok', password: 'pw', token: 'abcd1234' });

        expect(res.status).toBe(200);
        expect(prisma.user.updateMany).toHaveBeenCalledWith({
            where: { id: user.id, twoFactorRecoveryCodes: user.twoFactorRecoveryCodes },
            data: { twoFactorRecoveryCodes: `enc:${sha('FFFF0000')}` },
        });
    });

    it('refuses the losing login of two that raced on one code', async () => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(await twoFactorUser('rc-race'));
        (prisma.user.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

        const res = await request(app).post('/auth/login')
            .send({ username: 'rc-race', password: 'pw', token: 'ABCD1234' });

        expect(res.status).toBe(401);
        expect(res.body.token).toBeUndefined();
    });

    it('answers a non-string, non-number code with 400', async () => {
        const res = await request(app).post('/auth/login')
            .send({ username: 'rc-bad', password: 'pw', token: { code: 1 } });

        expect(res.status).toBe(400);
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
});

describe('POST /auth/2fa/enable', () => {
    it('refuses to replace an active second factor', async () => {
        const user = { id: 'enable-user', username: 'enable-user', role: 'user', tokenVersion: 0, twoFactorEnabled: true };
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);

        const res = await request(app).post('/auth/2fa/enable')
            .set('Authorization', `Bearer ${generateToken(user)}`)
            .send({ secret: 'JBSWY3DPEHPK3PXP', token: '123456' });

        expect(res.status).toBe(400);
        expect(prisma.user.update).not.toHaveBeenCalled();
    });
});

describe('DELETE /auth/users/:id', () => {
    it('removes the non-cascading rows with the user, in one transaction', async () => {
        const admin = { id: 'admin-1', username: 'admin', role: 'admin', tokenVersion: 0 };
        (prisma.user.findUnique as jest.Mock).mockResolvedValue(admin);
        const tx = {
            userMoodMix: { deleteMany: jest.fn() },
            discoveryBatch: { deleteMany: jest.fn() },
            user: { delete: jest.fn() },
        };
        (prisma.$transaction as jest.Mock).mockImplementation((fn: (t: typeof tx) => unknown) => fn(tx));

        const res = await request(app).delete('/auth/users/victim-1')
            .set('Authorization', `Bearer ${generateToken(admin)}`);

        expect(res.status).toBe(200);
        expect(tx.userMoodMix.deleteMany).toHaveBeenCalledWith({ where: { userId: 'victim-1' } });
        expect(tx.discoveryBatch.deleteMany).toHaveBeenCalledWith({ where: { userId: 'victim-1' } });
        expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'victim-1' } });
    });
});
