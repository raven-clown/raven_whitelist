import {
    Client,
    GatewayIntentBits,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    InteractionType,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    EmbedBuilder,
    TextChannel,
} from 'discord.js';

import { config, Gender } from './config.js';
import {
    initDatabase,
    getApprovedRequest,
    getRequestByDiscordId,
    isAutoWhitelistEnabled,
    updateStatusIfCurrent,
    getContactAdmin,
} from './database.js';
import { validateWhitelistForm } from './validation.js';
import { registerCommands, handleAdminCommand } from './commands.js';
import { triggerFiveMAction, buildCharacterPayload } from './fivem.js';
import { getActiveCards } from './cards.js';
import { hasActiveRedCard } from './cards.js';
import { whitelistQueue } from './queue.js';
import { setGenderCache, getGenderCache, deleteGenderCache, tryAcquireLock, releaseLock } from './cache.js';
import { t } from './i18n.js';

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
    ],
});

async function hasAdminRole(guildId: string, userId: string): Promise<boolean> {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return false;
    const member = await guild.members.fetch(userId).catch(() => null);
    return member?.roles.cache.has(config.discord.adminRoleId) ?? false;
}

client.once('ready', async () => {
    console.log(`🤖 Bot Ready: ${client.user?.tag}`);
    await initDatabase();
    await registerCommands(client);
});

client.on('messageCreate', async (message) => {
    if (message.content === '!setup-whitelist') {
        if (!message.member?.permissions.has('Administrator')) return;

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
                .setCustomId('start_whitelist')
                .setLabel(config.setupMessage.buttonLabel)
                .setStyle(ButtonStyle.Primary)
        );

        const embed = new EmbedBuilder()
            .setTitle(config.setupMessage.title)
            .setDescription(config.setupMessage.description)
            .setColor(config.setupMessage.color as any);

        if (config.setupMessage.thumbnailUrl) {
            embed.setThumbnail(config.setupMessage.thumbnailUrl);
        }
        
        if (config.setupMessage.imageUrl) {
            embed.setImage(config.setupMessage.imageUrl);
        }

        await message.channel.send({
            embeds: [embed],
            components: [row],
        });
        
        await message.delete().catch(() => {});
    }
});

client.on('interactionCreate', async (interaction) => {
    try {
        const locale = interaction.locale;

        if (interaction.isChatInputCommand()) {
            await handleAdminCommand(interaction);
            return;
        }

        if (interaction.isButton() && interaction.customId === 'start_whitelist') {
            const locked = await tryAcquireLock(`spam_apply:${interaction.user.id}`, 5);
            if (!locked) {
                await interaction.reply({ content: t('spamApply', locale), ephemeral: true });
                return;
            }

            await interaction.deferReply({ ephemeral: true });

            const request = await getRequestByDiscordId(interaction.user.id);

            if (request) {
                if (request.status === 'approved') {
                    const member = await interaction.guild?.members.fetch(interaction.user.id).catch(() => null);

                    if (member) {
                        if (member.roles.cache.has(config.discord.whitelistRoleId)) {
                            await interaction.editReply(t('alreadyWhitelisted', locale));
                            return;
                        }
                        await member.roles.add(config.discord.whitelistRoleId);
                        await interaction.editReply(t('restoredWhitelist', locale));
                        return;
                    }
                } else if (request.status === 'pending') {
                    await interaction.editReply(t('pendingRequest', locale));
                    return;
                } else if (request.status === 'rejected') {
                    await interaction.editReply(t('rejectedRequest', locale));
                    return;
                }
            }

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId('select_gender')
                .setPlaceholder(t('selectGenderPlaceholder', locale))
                .addOptions([
                    new StringSelectMenuOptionBuilder().setLabel(t('selectMale', locale)).setValue('M').setEmoji('👦'),
                    new StringSelectMenuOptionBuilder().setLabel(t('selectFemale', locale)).setValue('F').setEmoji('👧'),
                ]);

            const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu);
            await interaction.editReply({ content: t('selectGenderFirst', locale), components: [row] });
            return;
        }

        if (interaction.isStringSelectMenu() && interaction.customId === 'select_gender') {
            const gender = interaction.values[0] as Gender;
            await setGenderCache(interaction.user.id, gender);

            const modal = new ModalBuilder().setCustomId('whitelist_modal').setTitle(t('modalTitle', locale));

            const nameInput = new TextInputBuilder()
                .setCustomId('firstname')
                .setLabel(t('modalFirstname', locale))
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(config.validation.nameMaxLength);

            const surnameInput = new TextInputBuilder()
                .setCustomId('lastname')
                .setLabel(t('modalLastname', locale))
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(config.validation.nameMaxLength);

            const dobInput = new TextInputBuilder()
                .setCustomId('dob')
                .setLabel(t('modalDob', locale))
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setPlaceholder(t('modalDobPlaceholder', locale))
                .setMaxLength(10);

            const heightInput = new TextInputBuilder()
                .setCustomId('height')
                .setLabel(t('modalHeight', locale, { min: config.validation.height.min, max: config.validation.height.max }))
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(3);

            modal.addComponents(
                new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
                new ActionRowBuilder<TextInputBuilder>().addComponents(surnameInput),
                new ActionRowBuilder<TextInputBuilder>().addComponents(dobInput),
                new ActionRowBuilder<TextInputBuilder>().addComponents(heightInput)
            );

            await interaction.showModal(modal);
            return;
        }

        if (interaction.type === InteractionType.ModalSubmit && interaction.customId === 'whitelist_modal') {
            const locked = await tryAcquireLock(`spam_submit:${interaction.user.id}`, 10);
            if (!locked) {
                await interaction.reply({ content: t('spamApply', locale), ephemeral: true });
                return;
            }

            await interaction.deferReply({ ephemeral: true });

            const discordId = interaction.user.id;
            const gender = (await getGenderCache(discordId)) as Gender | null;

            if (!gender) {
                await interaction.editReply(t('sessionExpired', locale));
                return;
            }

            const validation = validateWhitelistForm({
                firstname: interaction.fields.getTextInputValue('firstname'),
                lastname: interaction.fields.getTextInputValue('lastname'),
                dob: interaction.fields.getTextInputValue('dob'),
                height: interaction.fields.getTextInputValue('height'),
            }, locale);

            if (!validation.ok) {
                await interaction.editReply(validation.error);
                return;
            }

            const { firstname, lastname, age, dob, height } = validation.data;

            const autoWhitelist = await isAutoWhitelistEnabled();

            if (autoWhitelist) {
                await interaction.editReply(t('submittingQueue', locale));

                const avatarUrl = interaction.user.displayAvatarURL();

                await whitelistQueue.add('auto_approve', {
                    discordId,
                    firstname,
                    lastname,
                    gender,
                    age,
                    dob,
                    height,
                    avatarUrl,
                    interactionToken: interaction.token,
                    applicationId: interaction.client.application?.id,
                    locale
                });
                
            } else {
                await interaction.editReply(t('submittingPendingQueue', locale));

                const avatarUrl = interaction.user.displayAvatarURL();
                
                await whitelistQueue.add('submit_pending', {
                    discordId,
                    firstname,
                    lastname,
                    gender,
                    age,
                    dob,
                    height,
                    avatarUrl,
                    interactionToken: interaction.token,
                    applicationId: interaction.client.application?.id,
                    locale
                });
            }
            await deleteGenderCache(discordId);
            return;
        }

        if (interaction.isButton() && (interaction.customId.startsWith('approve_') || interaction.customId.startsWith('reject_'))) {
            if (!interaction.guildId) return;
            await interaction.deferUpdate();

            const isAdmin = await hasAdminRole(interaction.guildId, interaction.user.id);
            if (!isAdmin) {
                await interaction.followUp({ content: t('noPermissionButton', locale), ephemeral: true });
                return;
            }

            const separatorIdx = interaction.customId.indexOf('_');
            const action = interaction.customId.slice(0, separatorIdx);
            const targetDiscordId = interaction.customId.slice(separatorIdx + 1);
            
            const locked = await tryAcquireLock(`spam_manual_action:${targetDiscordId}`, 5);
            if (!locked) {
                await interaction.followUp({ content: t('actionInProgress', locale), ephemeral: true });
                return;
            }

            await interaction.editReply({ components: [] });
            await interaction.followUp({ content: t('queueingAction', locale, { action }), ephemeral: true });

            await whitelistQueue.add('manual_action', {
                action,
                targetDiscordId,
                adminTag: interaction.user.tag,
                adminId: interaction.user.id,
                messageId: interaction.message.id,
                channelId: interaction.message.channelId,
                guildId: interaction.guildId,
                locale
            });

            return;
        }

        if (interaction.isButton() && interaction.customId.startsWith('cancel_')) {
            if (!interaction.guildId) return;
            await interaction.deferUpdate();

            const isAdmin = await hasAdminRole(interaction.guildId, interaction.user.id);
            if (!isAdmin) {
                await interaction.followUp({ content: t('noPermissionButton', locale), ephemeral: true });
                return;
            }

            const targetDiscordId = interaction.customId.split('_')[1];

            const locked = await tryAcquireLock(`spam_manual_action:${targetDiscordId}`, 5);
            if (!locked) {
                await interaction.followUp({ content: t('actionInProgress', locale), ephemeral: true });
                return;
            }

            const updated = await updateStatusIfCurrent(targetDiscordId, ['approved'], 'cancelled');
            if (!updated) {
                await interaction.followUp({ content: t('cancelNotApproved', locale), ephemeral: true });
                return;
            }

            const targetMember = await interaction.guild?.members.fetch(targetDiscordId).catch(() => null);
            if (targetMember && targetMember.roles.cache.has(config.discord.whitelistRoleId)) {
                await targetMember.roles.remove(config.discord.whitelistRoleId);
            }

            const oldEmbed = interaction.message.embeds[0];
            const updatedEmbed = EmbedBuilder.from(oldEmbed)
                .setColor('#2b2d31')
                .setTitle(t('cancelWhitelistTitle', locale))
                .setDescription(t('cancelWhitelistDesc', locale))
                .setFooter({ text: t('adminBy', locale, { adminTag: interaction.user.tag }) });

            await interaction.editReply({ embeds: [updatedEmbed], components: [] });

            await triggerFiveMAction('kick_player', {
                discord_id: targetDiscordId,
                reason: 'Whitelist revoked by admin',
            });
            return;
        }
    } catch (err) {
        console.error('Unhandled interaction error:', err);
        try {
            if (interaction.isRepliable()) {
                const locale = interaction.locale;
                if (interaction.deferred || interaction.replied) {
                    await interaction.followUp({ content: t('systemError', locale), ephemeral: true });
                } else {
                    await interaction.reply({ content: t('systemError', locale), ephemeral: true });
                }
            }
        } catch {}
    }
});

client.on('guildMemberAdd', async (member) => {
    try {
        const [request, redCard, contactFlag] = await Promise.all([
            getApprovedRequest(member.id),
            hasActiveRedCard(member.id),
            getContactAdmin(member.id),
        ]);

        if (request && !redCard && !contactFlag) {
            await member.roles.add(config.discord.whitelistRoleId).catch(console.error);
        }

        if (contactFlag && config.discord.contactAdminRoleId) {
            await member.roles.add(config.discord.contactAdminRoleId).catch(console.error);
        }

        const activeCards = await getActiveCards(member.id);
        for (const card of activeCards) {
            if (card.card_type === 'yellow') {
                await member.roles.add(config.discord.yellowRoleId).catch(console.error);
            } else if (card.card_type === 'orange') {
                await member.roles.add(config.discord.orangeRoleId).catch(console.error);
            } else if (card.card_type === 'red') {
                await member.roles.add(config.discord.redRoleId).catch(console.error);
            }
        }
    } catch (err) {
        console.error('Error on guildMemberAdd:', err);
    }
});

process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Rejection:', reason);
});

client.login(config.discord.token);