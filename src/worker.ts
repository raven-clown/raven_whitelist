import { Worker, Job } from 'bullmq';
import { Client, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, TextChannel, WebhookClient } from 'discord.js';
import { config } from './config.js';
import { whitelistQueue } from './queue.js';
import { upsertWhitelistRequest, updateStatusIfCurrent, getRequestByDiscordId, createESXCharacter } from './database.js';
import { triggerFiveMAction } from './fivem.js';
import { t } from './i18n.js';

const redisConnection = {
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password || undefined,
};

const client = new Client({ intents: [] });

async function editInteractionReply(appId: string, token: string, content: any) {
    try {
        const webhook = new WebhookClient({ id: appId, token });
        await webhook.editMessage('@original', content);
    } catch (err) {
        console.error('Failed to edit interaction:', err);
    }
}

const whitelistWorker = new Worker('whitelistQueue', async (job: Job) => {
    console.log(`[Worker] Processing whitelist job: ${job.name} (ID: ${job.id})`);
    
    if (job.name === 'auto_approve') {
        const { discordId, firstname, lastname, gender, age, dob, height, avatarUrl, interactionToken, applicationId, locale } = job.data;
        
        await upsertWhitelistRequest({
            discord_id: discordId,
            firstname,
            lastname,
            gender,
            age,
            dob,
            height,
            status: 'approved',
        });

        const synced = await createESXCharacter({
            discordId,
            gender,
            firstname,
            lastname,
            age,
            dob,
            height,
            avatarUrl
        });

        try {
            const guild = await client.guilds.fetch(config.discord.guildId || '').catch(() => null);
            if (guild) {
                const member = await guild.members.fetch(discordId).catch(() => null);
                if (member) {
                    await member.roles.add(config.discord.whitelistRoleId);
                    await member.setNickname(`${firstname} ${lastname}`).catch(console.error);
                }
            }
        } catch (e) { console.error('Role add error:', e); }

        const replyContent = synced
            ? t('workerAutoApproveSuccess', locale, { gender: gender === 'M' ? t('selectMale', locale) : t('selectFemale', locale) })
            : t('workerAutoApproveDelay', locale);

        await editInteractionReply(applicationId, interactionToken, { content: replyContent });

        const logChannel = await client.channels.fetch(config.discord.logChannelId).catch(() => null) as TextChannel | null;
        if (logChannel) {
            const embed = new EmbedBuilder()
                .setTitle(t('workerAutoApproveTitle', locale))
                .setDescription(t('workerAutoApproveDesc', locale))
                .setColor('#2ecc71')
                .setThumbnail(avatarUrl || null)
                .addFields(
                    { name: t('workerApplicant', locale), value: `<@${discordId}>`, inline: false },
                    { name: t('icName', locale), value: `${firstname} ${lastname}`, inline: true },
                    { name: t('gender', locale), value: gender === 'M' ? t('genderMale', locale) : t('genderFemale', locale), inline: true },
                    { name: t('workerAgeField', locale), value: `${age}`, inline: true },
                    { name: t('workerHeightField', locale), value: `${height} cm`, inline: true }
                )
                .setTimestamp();
            
            const cancelRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder().setCustomId(`cancel_${discordId}`).setLabel(t('workerCancelButton', locale)).setStyle(ButtonStyle.Danger)
            );

            await logChannel.send({ embeds: [embed], components: [cancelRow] });
        }
    } else if (job.name === 'submit_pending') {
        const { discordId, firstname, lastname, gender, age, dob, height, avatarUrl, interactionToken, applicationId, locale } = job.data;
        
        await upsertWhitelistRequest({
            discord_id: discordId,
            firstname,
            lastname,
            gender,
            age,
            dob,
            height,
            status: 'pending',
        });

        const logChannel = await client.channels.fetch(config.discord.logChannelId).catch(() => null) as TextChannel | null;
        if (logChannel) {
            const embed = new EmbedBuilder()
                .setTitle(t('workerNewRequestTitle', locale))
                .setDescription(t('workerNewRequestDesc', locale))
                .setColor('#f1c40f')
                .setThumbnail(avatarUrl || null)
                .addFields(
                    { name: t('workerApplicant', locale), value: `<@${discordId}>`, inline: false },
                    { name: t('icName', locale), value: `${firstname} ${lastname}`, inline: true },
                    { name: t('gender', locale), value: gender === 'M' ? t('genderMale', locale) : t('genderFemale', locale), inline: true },
                    { name: t('workerAgeField', locale), value: `${age}`, inline: true },
                    { name: t('workerHeightField', locale), value: `${height} cm`, inline: true }
                )
                .setTimestamp();

            const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder().setCustomId(`approve_${discordId}`).setLabel(t('workerApproveButton', locale)).setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`reject_${discordId}`).setLabel(t('workerRejectButton', locale)).setStyle(ButtonStyle.Danger)
            );
            await logChannel.send({ embeds: [embed], components: [row] });
        }

        await editInteractionReply(applicationId, interactionToken, { content: t('workerWaitAdmin', locale) });
    } else if (job.name === 'manual_action') {
        const { action, targetDiscordId, adminTag, adminId, messageId, channelId, guildId, locale } = job.data;
        
        if (action === 'approve') {
            const request = await getRequestByDiscordId(targetDiscordId);
            if (!request) return;

            const updated = await updateStatusIfCurrent(targetDiscordId, ['pending'], 'approved');
            if (!updated) return;

            try {
                const guild = await client.guilds.fetch(guildId).catch(() => null);
                if (guild) {
                    const member = await guild.members.fetch(targetDiscordId).catch(() => null);
                    if (member) {
                        await member.roles.add(config.discord.whitelistRoleId);
                        await member.setNickname(`${request.firstname} ${request.lastname}`).catch(console.error);
                    }
                }
            } catch (e) {}

            const synced = await createESXCharacter({
                discordId: targetDiscordId,
                gender: request.gender as any,
                firstname: request.firstname,
                lastname: request.lastname,
                age: request.age,
                dob: request.dob,
                height: request.height,
            });

            const channel = await client.channels.fetch(channelId).catch(() => null) as TextChannel | null;
            if (channel) {
                const msg = await channel.messages.fetch(messageId).catch(() => null);
                if (msg && msg.embeds.length > 0) {
                    const oldEmbed = msg.embeds[0];
                    const updatedEmbed = EmbedBuilder.from(oldEmbed)
                        .setColor('#2ecc71')
                        .setTitle(t('workerManualApproveTitle', locale))
                        .setDescription(t('workerManualApproveDesc', locale))
                        .setFooter({ text: t('adminBy', locale, { adminTag }) });

                    const cancelRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
                        new ButtonBuilder().setCustomId(`cancel_${targetDiscordId}`).setLabel(t('workerCancelButton', locale)).setStyle(ButtonStyle.Danger)
                    );
                    await msg.edit({ embeds: [updatedEmbed], components: [cancelRow] });
                }
            }
        } else if (action === 'reject') {
            await updateStatusIfCurrent(targetDiscordId, ['pending'], 'rejected');
            
            const channel = await client.channels.fetch(channelId).catch(() => null) as TextChannel | null;
            if (channel) {
                const msg = await channel.messages.fetch(messageId).catch(() => null);
                if (msg && msg.embeds.length > 0) {
                    const updatedEmbed = EmbedBuilder.from(msg.embeds[0])
                        .setColor('#e74c3c')
                        .setTitle(t('workerManualRejectTitle', locale))
                        .setDescription(t('workerManualRejectDesc', locale))
                        .setFooter({ text: t('adminBy', locale, { adminTag }) });
                    await msg.edit({ embeds: [updatedEmbed], components: [] });
                }
            }
        } else if (action === 'cancel') {
            await updateStatusIfCurrent(targetDiscordId, ['approved'], 'cancelled');
            try {
                const guild = await client.guilds.fetch(guildId).catch(() => null);
                if (guild) {
                    const member = await guild.members.fetch(targetDiscordId).catch(() => null);
                    if (member) await member.roles.remove(config.discord.whitelistRoleId);
                }
            } catch (e) {}

            await triggerFiveMAction('kick_player', {
                discord_id: targetDiscordId,
                reason: 'Whitelist revoked',
            });

            const channel = await client.channels.fetch(channelId).catch(() => null) as TextChannel | null;
            if (channel) {
                const msg = await channel.messages.fetch(messageId).catch(() => null);
                if (msg && msg.embeds.length > 0) {
                    const updatedEmbed = EmbedBuilder.from(msg.embeds[0])
                        .setColor('#2b2d31')
                        .setTitle(t('workerManualCancelTitle', locale))
                        .setDescription(t('cancelWhitelistDesc', locale))
                        .setFooter({ text: t('adminBy', locale, { adminTag }) });
                    await msg.edit({ embeds: [updatedEmbed], components: [] });
                }
            }
        }
    }
}, { connection: redisConnection });

whitelistWorker.on('failed', (job, err) => {
    console.error(`[Worker] Job failed: ${job?.id}`, err);
});

console.log('[Worker] Connecting to Discord API...');
client.login(config.discord.token).then(() => {
    console.log('[Worker] Connected to Discord successfully. Listening to Queues...');
});
