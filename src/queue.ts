import { Queue } from 'bullmq';
import { config } from './config.js';

const redisConnection = {
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password || undefined,
};

export const whitelistQueue = new Queue('whitelistQueue', {
    connection: redisConnection
});

export const adminQueue = new Queue('adminQueue', {
    connection: redisConnection
});
