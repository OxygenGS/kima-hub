import { randomBytes } from 'crypto';
import { redisClient } from './redis';

const RELEASE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

const RENEW_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("pexpire", KEYS[1], ARGV[2])
  else
    return 0
  end
`;

/**
 * Redis locks. Every acquisition holds its own random token, so a holder whose
 * lock expired can never release or renew the lock a later holder took, even
 * one in this same process.
 */
class DistributedLock {
  /** The token of the lock this process took through `acquire`, per key. */
  private held = new Map<string, string>();

  constructor(private redis: typeof redisClient) {}

  private newToken(): string {
    return randomBytes(16).toString('hex');
  }

  /** Take the lock; its token on success (pass it to `releaseToken`), null when held elsewhere or on a Redis error. */
  private async acquireToken(key: string, ttlMs: number): Promise<string | null> {
    const token = this.newToken();
    try {
      const result = await this.redis.set(`lock:${key}`, token, "PX", ttlMs, "NX");
      return result === 'OK' ? token : null;
    } catch {
      // Return null on Redis errors (lock acquisition failed)
      return null;
    }
  }

  /** Delete the lock only while it still holds this token. */
  private async releaseToken(key: string, token: string): Promise<boolean> {
    try {
      const result = await this.redis.eval(RELEASE_SCRIPT, 1, `lock:${key}`, token);
      return result === 1;
    } catch {
      // Return false on Redis errors (lock release failed)
      return false;
    }
  }

  async acquire(key: string, ttlMs: number): Promise<boolean> {
    const token = await this.acquireToken(key, ttlMs);
    if (!token) return false;
    this.held.set(key, token);
    return true;
  }

  /** Release the lock taken by `acquire`. A lock another holder took since is left alone. */
  async release(key: string): Promise<boolean> {
    const token = this.held.get(key);
    if (!token) return false;
    this.held.delete(key);
    return this.releaseToken(key, token);
  }

  /**
   * Keep a held lock alive by renewing its expiry every third of `ttlMs` until the returned
   * stop is called. A process that dies stops renewing, so its lock frees within `ttlMs`.
   * Only the lock taken by this process's `acquire` is renewed, never another holder's.
   */
  keepAlive(key: string, ttlMs: number): () => void {
    const lockKey = `lock:${key}`;
    // Read once: a later acquisition of the same key holds its own token.
    const token = this.held.get(key) ?? this.newToken();
    let timer: NodeJS.Timeout | null = null;
    const schedule = () => {
      timer = setTimeout(async () => {
        try {
          await this.redis.eval(RENEW_SCRIPT, 1, lockKey, token, String(ttlMs));
        } catch {
          // A missed renewal is retried on the next tick; the lock lasts ttlMs.
        }
        if (timer) schedule();
      }, Math.max(1, Math.floor(ttlMs / 3)));
      timer.unref();
    };
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
  }

  async withLock<T>(
    key: string,
    ttlMs: number,
    callback: () => Promise<T>
  ): Promise<T> {
    const token = await this.acquireToken(key, ttlMs);
    if (!token) {
      throw new Error(`Failed to acquire lock: ${key}`);
    }

    try {
      return await callback();
    } finally {
      await this.releaseToken(key, token);
    }
  }
}

// Singleton instance
export const distributedLock = new DistributedLock(redisClient);
