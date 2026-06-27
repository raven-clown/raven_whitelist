import Redis from 'ioredis';
import { config } from './config.js';

export const redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password || undefined,
});

redis.on('error', (err) => console.error('🔥 Redis Error:', err));

export async function setGenderCache(discordId: string, gender: string) {
    await redis.set(`gender_cache:${discordId}`, gender, 'EX', 300);
}

export async function getGenderCache(discordId: string): Promise<string | null> {
    return await redis.get(`gender_cache:${discordId}`);
}

export async function deleteGenderCache(discordId: string) {
    await redis.del(`gender_cache:${discordId}`);
}

// Anti-Spam Lock (เซ็ตคูลดาวน์กันรัวคลิกปุ่มส่งใบสมัคร)
export async function tryAcquireLock(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await redis.set(key, 'locked', 'EX', ttlSeconds, 'NX');
    return result === 'OK';
}

export async function releaseLock(key: string) {
    await redis.del(key);
}

// Cache ค่า Auto-Whitelist 
export async function setAutoWhitelistCache(enabled: boolean) {
    await redis.set('auto_whitelist_enabled', enabled ? '1' : '0');
}

export async function getAutoWhitelistCache(): Promise<boolean | null> {
    const val = await redis.get('auto_whitelist_enabled');
    if (val === null) return null;
    return val === '1';
}
