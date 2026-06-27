import { pool, updateStatusIfCurrent } from './database.js';
import { config } from './config.js';
import { triggerFiveMAction } from './fivem.js';
import { t } from './i18n.js';

export type CardType = 'yellow' | 'orange' | 'red';

export async function issueCard(
    discordId: string,
    cardType: CardType,
    reason: string,
    issuedBy: string,
    locale?: string
): Promise<{ result: string; isRed: boolean; finalCard: CardType; shouldClearPrevious: boolean }> {
    const [rows]: any = await pool.query(
        'SELECT * FROM player_cards WHERE discord_id = ? AND (expires_at > NOW() OR expires_at IS NULL)',
        [discordId]
    );
    const activeCards = rows as any[];

    if (activeCards.some((c) => c.card_type === 'red')) {
        return { result: t('cardHasRedError', locale), isRed: true, finalCard: 'red', shouldClearPrevious: false };
    }

    let finalCard: CardType = cardType;
    let shouldClearPrevious = false;

    const hasYellow = activeCards.some((c) => c.card_type === 'yellow');
    const hasOrange = activeCards.some((c) => c.card_type === 'orange');

    if (cardType === 'yellow') {
        if (hasYellow || hasOrange) {
            finalCard = 'red';
            shouldClearPrevious = true;
        }
    } else if (cardType === 'orange') {
        if (hasYellow || hasOrange) {
            finalCard = 'red';
            shouldClearPrevious = true;
        }
    }

    if (shouldClearPrevious) {
        await pool.query(
            'UPDATE player_cards SET expires_at = NOW() WHERE discord_id = ? AND card_type IN ("yellow", "orange")',
            [discordId]
        );
    }

    let durationDays = 0;
    if (finalCard === 'yellow') durationDays = config.cards.yellowDurationDays;
    if (finalCard === 'orange') durationDays = config.cards.orangeDurationDays;
    if (finalCard === 'red') durationDays = config.cards.redDurationDays;

    await pool.query(
        `INSERT INTO player_cards (discord_id, card_type, reason, issued_by, expires_at)
         VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
        [discordId, finalCard, reason, issuedBy, durationDays]
    );

    let resultMsg = t('cardIssueSuccess', locale, { 
        color: finalCard === 'yellow' ? t('penaltyYellow', locale) : finalCard === 'orange' ? t('penaltyOrange', locale) : t('penaltyRed', locale),
        days: durationDays 
    });
    
    if (shouldClearPrevious) {
        resultMsg = t('cardOverlimitToRed', locale, { days: durationDays });
    } else if (finalCard === 'red') {
        resultMsg = t('cardRedSuccess', locale, { days: durationDays });
    }

    if (finalCard === 'red') {
        await triggerFiveMAction('kick_player', { discord_id: discordId, reason: `Received Red Card: ${reason}` });
    }

    return { result: resultMsg, isRed: finalCard === 'red', finalCard, shouldClearPrevious };
}

export async function blockPlayer(discordId: string, reason: string, issuedBy: string, locale?: string): Promise<string> {
    const [rows]: any = await pool.query(
        'SELECT * FROM player_cards WHERE discord_id = ? AND card_type = "red" AND expires_at IS NULL',
        [discordId]
    );
    
    if (rows.length > 0) {
        return t('cardAlreadyPermBanned', locale);
    }

    await pool.query(
        'UPDATE player_cards SET expires_at = NOW() WHERE discord_id = ?',
        [discordId]
    );

    await pool.query(
        `INSERT INTO player_cards (discord_id, card_type, reason, issued_by, expires_at)
         VALUES (?, 'red', ?, ?, NULL)`,
        [discordId, reason, issuedBy]
    );

    await updateStatusIfCurrent(discordId, ['approved', 'pending'], 'cancelled');
    await triggerFiveMAction('kick_player', { discord_id: discordId, reason: `Banned: ${reason}` });

    return t('cardPermBanSuccess', locale);
}

export async function removeCard(discordId: string, cardType: CardType): Promise<boolean> {
    const [result]: any = await pool.query(
        'UPDATE player_cards SET expires_at = NOW() WHERE discord_id = ? AND card_type = ? AND (expires_at > NOW() OR expires_at IS NULL)',
        [discordId, cardType]
    );
    return result.affectedRows > 0;
}

export async function getActiveCards(discordId: string) {
    const [rows]: any = await pool.query(
        'SELECT * FROM player_cards WHERE discord_id = ? AND (expires_at > NOW() OR expires_at IS NULL) ORDER BY issued_at DESC',
        [discordId]
    );
    return rows;
}

export async function hasActiveRedCard(discordId: string): Promise<boolean> {
    const [rows]: any = await pool.query(
        'SELECT id FROM player_cards WHERE discord_id = ? AND card_type = \'red\' AND (expires_at > NOW() OR expires_at IS NULL) LIMIT 1',
        [discordId]
    );
    return (rows as any[]).length > 0;
}
