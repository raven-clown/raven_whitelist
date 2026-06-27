import { Queue } from 'bullmq';
import { spawn, ChildProcess } from 'child_process';
import os from 'os';
import path from 'path';
import { config } from './config.js';

const redisConnection = {
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password || undefined,
};

const cfg = config.autoscale;

const resolvedMax = cfg.maxWorkers === 'max'
    ? os.cpus().length
    : Number(cfg.maxWorkers);

function resolveWorkerCommand(): { cmd: string; args: string[] } {
    const script = cfg.workerScript;
    if (script.endsWith('.exe') || (!script.includes('/') && !script.includes('\\'))) {
        const exePath = path.resolve(process.cwd(), script);
        return { cmd: exePath, args: [] };
    }
    return { cmd: 'bun', args: [path.resolve(process.cwd(), script)] };
}

const pool: ChildProcess[] = [];
let cooldownAccumMs = 0;

function spawnWorker(reason = 'init') {
    if (pool.length >= resolvedMax) return;

    const { cmd, args } = resolveWorkerCommand();
    const proc = spawn(cmd, args, { stdio: 'inherit', cwd: process.cwd(), windowsHide: true });

    proc.on('spawn', () => {
        pool.push(proc);
        console.log(`[Scaler] ▲ Spawned worker PID=${proc.pid} reason=${reason} (pool=${pool.length}/${resolvedMax})`);
    });

    proc.on('exit', (code, signal) => {
        const idx = pool.indexOf(proc);
        if (idx !== -1) pool.splice(idx, 1);
        console.log(`[Scaler] ▼ Worker PID=${proc.pid} exited code=${code} signal=${signal} (pool=${pool.length})`);

        if (pool.length < cfg.minWorkers) {
            console.log(`[Scaler] 🔄 Auto-healing: pool < minWorkers (${cfg.minWorkers}), respawning...`);
            setTimeout(() => spawnWorker('auto-heal'), 2000);
        }
    });

    proc.on('error', (err) => {
        console.error(`[Scaler] ❌ Failed to spawn worker:`, err.message);
    });
}

function killOneWorker() {
    if (pool.length <= cfg.minWorkers) return;
    const proc = pool[pool.length - 1];
    proc.kill('SIGTERM');
    console.log(`[Scaler] ▼ Sent SIGTERM to PID=${proc.pid} (pool will be ${pool.length - 1})`);
}

const queue = new Queue('whitelistQueue', { connection: redisConnection });

async function checkAndScale() {
    let waiting = 0, active = 0;
    try {
        [waiting, active] = await Promise.all([
            queue.getWaitingCount(),
            queue.getActiveCount(),
        ]);
    } catch (err: any) {
        console.error('[Scaler] ⚠️ Could not read queue metrics:', err.message);
        return;
    }

    const currentWorkers = pool.length;

    if (waiting > cfg.scaleUpThreshold && currentWorkers < resolvedMax) {
        const needed = Math.min(
            Math.ceil(waiting / cfg.scaleUpThreshold) - currentWorkers,
            resolvedMax - currentWorkers
        );
        for (let i = 0; i < needed; i++) spawnWorker('scale-up');
        cooldownAccumMs = 0;
        return;
    }

    if (waiting === 0 && active === 0 && currentWorkers > cfg.minWorkers) {
        cooldownAccumMs += cfg.checkIntervalMs;
        if (cooldownAccumMs >= cfg.scaleDownCooldownMs) {
            killOneWorker();
            cooldownAccumMs = 0;
        }
    } else {
        cooldownAccumMs = 0;
    }

    if (waiting > 0 || active > 0 || currentWorkers > cfg.minWorkers) {
        console.log(
            `[Scaler] 📊 queue(waiting=${waiting} active=${active}) | workers=${currentWorkers}/${resolvedMax} | cooldown=${Math.round(cooldownAccumMs / 1000)}s/${Math.round(cfg.scaleDownCooldownMs / 1000)}s`
        );
    }
}

async function shutdown(signal: string) {
    console.log(`\n[Scaler] 🛑 ${signal} received — shutting down ${pool.length} worker(s)...`);
    clearInterval(interval);
    await queue.close();
    const killPromises = pool.map(proc =>
        new Promise<void>(resolve => {
            proc.once('exit', () => resolve());
            proc.kill('SIGTERM');
        })
    );
    await Promise.allSettled(killPromises);
    console.log('[Scaler] ✅ All workers stopped. Bye!');
    process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

console.log(`[Scaler] 🚀 Starting — min=${cfg.minWorkers} max=${resolvedMax} worker=${cfg.workerScript}`);
for (let i = 0; i < cfg.minWorkers; i++) spawnWorker('init');

const interval = setInterval(checkAndScale, cfg.checkIntervalMs);
