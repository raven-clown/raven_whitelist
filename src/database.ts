import mysql from 'mysql2/promise';
import { config } from './config.js';
import { setAutoWhitelistCache, getAutoWhitelistCache } from './cache.js';

export const pool = mysql.createPool({
    host: config.database.host,
    user: config.database.user,
    password: config.database.password,
    database: config.database.database,
    waitForConnections: config.database.waitForConnections,
    connectionLimit: config.database.connectionLimit,
    queueLimit: config.database.queueLimit,
});

export async function initDatabase() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS whitelist_requests (
            id INT AUTO_INCREMENT PRIMARY KEY,
            discord_id VARCHAR(255) NOT NULL UNIQUE,
            firstname VARCHAR(100) NOT NULL,
            lastname VARCHAR(100) NOT NULL,
            gender ENUM('M', 'F') NOT NULL,
            age INT NOT NULL,
            dob VARCHAR(10) NOT NULL DEFAULT '',
            height INT NOT NULL,
            status ENUM('pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS player_cards (
            id INT AUTO_INCREMENT PRIMARY KEY,
            discord_id VARCHAR(255) NOT NULL,
            card_type ENUM('yellow', 'orange', 'red') NOT NULL,
            issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            expires_at TIMESTAMP NULL,
            reason TEXT,
            issued_by VARCHAR(255)
        )
    `);
    
    await pool.query(`
        CREATE TABLE IF NOT EXISTS server_config (
            config_key VARCHAR(50) PRIMARY KEY,
            config_value VARCHAR(255) NOT NULL
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS contact_admin_flags (
            id INT AUTO_INCREMENT PRIMARY KEY,
            discord_id VARCHAR(255) NOT NULL UNIQUE,
            reason TEXT NOT NULL,
            issued_by VARCHAR(255) NOT NULL,
            issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    try {
        await pool.query(`ALTER TABLE whitelist_requests ADD COLUMN dob VARCHAR(10) NOT NULL DEFAULT '' AFTER age`);
    } catch (err: any) {
        if (err.code !== 'ER_DUP_FIELDNAME' && !err.message?.includes('Duplicate column')) {
            console.warn('[Database] Could not auto-add dob column:', err.message);
        }
    }

    try {
        await pool.query(`
            ALTER TABLE users
            ADD COLUMN IF NOT EXISTS discord_id VARCHAR(60) NULL DEFAULT NULL
        `);
    } catch (err: any) {
        if (!err.message?.includes('Duplicate column')) {
            console.warn('[Database] Could not auto-add discord_id column:', err.message);
        }
    }
}

export type WhitelistStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface WhitelistRequest {
    discord_id: string;
    firstname: string;
    lastname: string;
    gender: string;
    age: number;
    dob: string;
    height: number;
    status: WhitelistStatus;
}

export async function getApprovedRequest(discordId: string) {
    const [rows]: any = await pool.query(
        'SELECT * FROM whitelist_requests WHERE discord_id = ? AND status = "approved" LIMIT 1',
        [discordId]
    );
    return rows[0] ?? null;
}

export async function getRequestByDiscordId(discordId: string) {
    const [rows]: any = await pool.query(
        'SELECT * FROM whitelist_requests WHERE discord_id = ? LIMIT 1',
        [discordId]
    );
    return rows[0] ?? null;
}

export async function isAutoWhitelistEnabled(): Promise<boolean> {
    const cached = await getAutoWhitelistCache();
    if (cached !== null) return cached;

    const [rows] = await pool.query('SELECT config_value FROM server_config WHERE config_key = ?', ['auto_whitelist']);
    const data = rows as any[];
    const enabled = data.length > 0 && data[0].config_value === 'true';
    
    await setAutoWhitelistCache(enabled);
    return enabled;
}

export async function setAutoWhitelist(enabled: boolean): Promise<void> {
    const value = enabled ? 'true' : 'false';
    await pool.query(
        'INSERT INTO server_config (config_key, config_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE config_value = ?',
        ['auto_whitelist', value, value]
    );
    await setAutoWhitelistCache(enabled);
}

export async function upsertWhitelistRequest(data: WhitelistRequest) {
    await pool.query(
        `INSERT INTO whitelist_requests (discord_id, firstname, lastname, gender, age, dob, height, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           firstname = VALUES(firstname),
           lastname = VALUES(lastname),
           gender = VALUES(gender),
           age = VALUES(age),
           dob = VALUES(dob),
           height = VALUES(height),
           status = VALUES(status)`,
        [data.discord_id, data.firstname, data.lastname, data.gender, data.age, data.dob, data.height, data.status]
    );
}

export async function updateStatusIfCurrent(
    discordId: string,
    expectedCurrentStatus: WhitelistStatus[],
    newStatus: WhitelistStatus
): Promise<boolean> {
    const [result]: any = await pool.query(
        `UPDATE whitelist_requests SET status = ? WHERE discord_id = ? AND status IN (?)`,
        [newStatus, discordId, expectedCurrentStatus]
    );
    return result.affectedRows > 0;
}

export interface ESXCharacterData {
    discordId: string;
    firstname: string;
    lastname: string;
    gender: 'M' | 'F';
    age: number;
    dob: string;
    height: number;
    avatarUrl?: string;
}

function isInTimeBasedWindow(): boolean {
    const cfg = config.timeBasedInventory;
    if (!cfg.enabled) return false;

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    return todayStr >= cfg.startDate && todayStr <= cfg.endDate;
}

export async function createESXCharacter(data: ESXCharacterData) {
    const sex       = data.gender === 'M' ? 'm' : 'f';
    const skinData  = config.defaultSkins[data.gender];
    const statsInfo = config.startingStats[data.gender];

    const inventory = isInTimeBasedWindow()
        ? config.timeBasedInventory.inventory
        : config.timeBasedInventory.defaultInventory;

    const variables: Record<string, string | number> = {
        '{discordId}': data.discordId,
        '{firstname}': data.firstname,
        '{lastname}':  data.lastname,
        '{dob}':       data.dob,
        '{sex}':       sex,
        '{height}':    data.height,
        '{age}':       data.age,
        '{skin}':      skinData,
        '{bank}':      statsInfo.bank,
        '{money}':     statsInfo.money,
        '{inventory}': inventory,
    };

    const queryParams = config.databaseQuery.insertParams.map(paramStr => {
        let result = paramStr;
        for (const [key, value] of Object.entries(variables)) {
            result = result.replace(new RegExp(key.replace(/[{}]/g, '\\$&'), 'g'), String(value));
        }
        return result;
    });

    const identifier = `discord:${data.discordId}`;

    try {
        await pool.query(config.databaseQuery.insertQuery, queryParams);
        console.log(`✅ [Database] Created ESX character for ${identifier} (inventory: ${isInTimeBasedWindow() ? 'time-based special' : 'default'})`);
        return true;
    } catch (err: any) {
        console.error(`❌ [Database] Could not create ESX character for ${identifier}:`, err.message);
        return false;
    }
}

export async function setContactAdmin(discordId: string, reason: string, issuedBy: string): Promise<void> {
    await pool.query(
        `INSERT INTO contact_admin_flags (discord_id, reason, issued_by)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE reason = VALUES(reason), issued_by = VALUES(issued_by), issued_at = CURRENT_TIMESTAMP`,
        [discordId, reason, issuedBy]
    );
}

export async function removeContactAdmin(discordId: string): Promise<boolean> {
    const [result]: any = await pool.query(
        'DELETE FROM contact_admin_flags WHERE discord_id = ?',
        [discordId]
    );
    return result.affectedRows > 0;
}

export async function getContactAdmin(discordId: string): Promise<{ discord_id: string; reason: string; issued_by: string; issued_at: Date } | null> {
    const [rows]: any = await pool.query(
        'SELECT * FROM contact_admin_flags WHERE discord_id = ? LIMIT 1',
        [discordId]
    );
    return rows[0] ?? null;
}
