import axios from 'axios';
import { config, Gender } from './config.js';

interface SyncWhitelistPayload {
    discord_id: string;
    status: 'approved' | 'rejected' | 'cancelled';
    gender?: Gender;
    firstname?: string;
    lastname?: string;
    age?: number;
    height?: number;
    model?: string;
    defaultOutfit?: string;
    avatarUrl?: string;
}

/**
 * ส่ง action ไปยัง FXServer
 * คืนค่า boolean เพื่อให้ caller รู้ว่า sync สำเร็จหรือไม่ (ไม่ silent fail แบบเดิม)
 */
export async function triggerFiveMAction(
    action: string,
    payload: any
): Promise<boolean> {
    try {
        await axios.post(
            config.fivem.endpoint,
            { action, data: payload },
            {
                headers: { Authorization: `Bearer ${config.fivem.secretToken}` },
                timeout: config.fivem.requestTimeoutMs,
            }
        );
        return true;
    } catch (err: any) {
        console.error(`⚠️ FXServer Connection Error [${action}]:`, err.message);
        return false;
    }
}

/** สร้าง payload สำหรับ sync_whitelist โดยแนบข้อมูลตัวละคร/โมเดลตามเพศไปด้วย เพื่อให้ฝั่ง FiveM สปอนตัวละครถูกเพศได้ทันที */
export function buildCharacterPayload(opts: {
    discordId: string;
    status: 'approved' | 'rejected' | 'cancelled';
    gender: Gender;
    firstname: string;
    lastname: string;
    age: number;
    height: number;
    avatarUrl?: string;
}): SyncWhitelistPayload {
    const modelInfo = config.characterModels[opts.gender];
    return {
        discord_id: opts.discordId,
        status: opts.status,
        gender: opts.gender,
        firstname: opts.firstname,
        lastname: opts.lastname,
        age: opts.age,
        height: opts.height,
        model: modelInfo.model,
        defaultOutfit: modelInfo.defaultOutfit,
        avatarUrl: opts.avatarUrl,
    };
}