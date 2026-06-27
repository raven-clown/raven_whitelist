import { 
    SlashCommandBuilder, 
    Client, 
    ChatInputCommandInteraction,
    EmbedBuilder,
    TextChannel,
    WebhookClient,
    User
} from 'discord.js';
import { config } from './config.js';
import { triggerFiveMAction } from './fivem.js';
import { issueCard, blockPlayer, removeCard, getActiveCards, CardType, hasActiveRedCard } from './cards.js';
import { setAutoWhitelist, getRequestByDiscordId, WhitelistRequest, setContactAdmin, removeContactAdmin, getContactAdmin } from './database.js';
import { t } from './i18n.js';

async function sendPenaltyWebhook(targetUser: User, request: WhitelistRequest | null, color: string, reason: string, adminTag: string, expireStr: string, locale?: string) {
    if (!config.discord.penaltyWebhookUrl) return;

    try {
        const webhook = new WebhookClient({ url: config.discord.penaltyWebhookUrl });
        const embedColor = color === 'yellow' ? '#f1c40f'
            : color === 'orange' ? '#e67e22'
            : color === 'contact' ? '#8e44ad'
            : '#e74c3c';
        
        const colorName = color === 'yellow' ? t('penaltyYellow', locale)
            : color === 'orange' ? t('penaltyOrange', locale)
            : color === 'contact' ? t('penaltyContact', locale)
            : t('penaltyRed', locale);
        
        const embed = new EmbedBuilder()
            .setTitle(t('penaltyTitle', locale, { colorName }))
            .setColor(embedColor)
            .setThumbnail(targetUser.displayAvatarURL())
            .addFields(
                { name: t('discord', locale), value: `<@${targetUser.id}> (${targetUser.tag})`, inline: false },
                { name: t('icName', locale), value: request ? `${request.firstname} ${request.lastname}` : t('notFound', locale), inline: true },
                { name: t('steamHex', locale), value: t('noDbData', locale), inline: true },
                { name: t('reason', locale), value: reason, inline: false },
                { name: t('expireTime', locale), value: expireStr, inline: false }
            )
            .setFooter({ text: t('adminBy', locale, { adminTag }) })
            .setTimestamp();

        await webhook.send({
            username: config.discord.penaltyWebhookName,
            avatarURL: config.discord.penaltyWebhookAvatar,
            embeds: [embed]
        });
    } catch (err) {
        console.error('Error sending webhook:', err);
    }
}

export async function registerCommands(client: Client) {
    if (!client.application) return;

    const adminCommand = new SlashCommandBuilder()
        .setName('admin')
        .setDescription('Admin commands')
        .setDefaultMemberPermissions(0)
        .addSubcommand(sub => sub
            .setName('tp')
            .setDescription('Teleport to player or bring player to you')
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
            .addUserOption(opt => opt.setName('to').setDescription('Teleport to whom (if not specified, brings target to you)').setRequired(false))
        )
        .addSubcommand(sub => sub
            .setName('givemoney')
            .setDescription('Give money to player')
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
            .addNumberOption(opt => opt.setName('amount').setDescription('Amount of money').setRequired(true))
        )
        .addSubcommand(sub => sub
            .setName('giveitem')
            .setDescription('Give item to player')
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
            .addStringOption(opt => opt.setName('item').setDescription('Item name (spawn name)').setRequired(true))
            .addNumberOption(opt => opt.setName('amount').setDescription('Amount').setRequired(true))
        )
        .addSubcommand(sub => sub
            .setName('block')
            .setDescription('Ban player (permanent red card & revoke whitelist)')
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
            .addStringOption(opt => opt.setName('reason').setDescription('Reason').setRequired(true))
        )
        .addSubcommand(sub => sub
            .setName('autowhitelist')
            .setDescription('Enable/Disable auto whitelist approval')
            .addBooleanOption(opt => opt.setName('enabled').setDescription('Select True (Enable) or False (Disable)').setRequired(true))
        )
        .addSubcommand(sub => sub
            .setName('check')
            .setDescription('Check player info (Whitelist status and warnings)')
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
        )
        .addSubcommandGroup(group => group
            .setName('card')
            .setDescription('Manage warning cards')
            .addSubcommand(sub => sub
                .setName('issue')
                .setDescription('Issue a warning card to a player')
                .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
                .addStringOption(opt => opt.setName('color').setDescription('Card color').setRequired(true).addChoices(
                    { name: 'Yellow Card', value: 'yellow' },
                    { name: 'Orange Card', value: 'orange' },
                    { name: 'Red Card', value: 'red' }
                ))
                .addStringOption(opt => opt.setName('reason').setDescription('Reason').setRequired(true))
            )
            .addSubcommand(sub => sub
                .setName('remove')
                .setDescription('Remove a warning card from a player')
                .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
                .addStringOption(opt => opt.setName('color').setDescription('Card color to remove').setRequired(true).addChoices(
                    { name: 'Yellow Card', value: 'yellow' },
                    { name: 'Orange Card', value: 'orange' },
                    { name: 'Red Card', value: 'red' }
                ))
            )
        )
        .addSubcommandGroup(group => group
            .setName('contact')
            .setDescription('Manage Contact Admin status')
            .addSubcommand(sub => sub
                .setName('issue')
                .setDescription('Apply "Contact Admin" status (temporarily revoke whitelist)')
                .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
                .addStringOption(opt => opt.setName('reason').setDescription('Reason').setRequired(true))
            )
            .addSubcommand(sub => sub
                .setName('remove')
                .setDescription('Remove "Contact Admin" status (restore whitelist if no red card)')
                .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true))
            )
        );

    const commandsToRegister: any[] = [adminCommand];

    for (const cmd of config.customAdminCommands) {
        const customCmd = new SlashCommandBuilder()
            .setName(cmd.name)
            .setDescription(cmd.description)
            .setDefaultMemberPermissions(0)
            .addUserOption(opt => opt.setName('target').setDescription('Target player').setRequired(true));

        for (const param of cmd.params) {
            if (param.type === 'string') {
                customCmd.addStringOption(opt => opt.setName(param.name).setDescription(param.description).setRequired(param.required));
            } else if (param.type === 'number') {
                customCmd.addNumberOption(opt => opt.setName(param.name).setDescription(param.description).setRequired(param.required));
            }
        }
        commandsToRegister.push(customCmd);
    }

    await client.application.commands.set(commandsToRegister);
    console.log('✅ Slash Commands Registered');
}

export async function handleAdminCommand(interaction: ChatInputCommandInteraction) {
    const locale = interaction.locale;
    const guild = interaction.guild;
    const freshMember = guild ? await guild.members.fetch(interaction.user.id).catch(() => null) : null;
    const isAdmin = freshMember?.roles.cache.has(config.discord.adminRoleId) ?? false;
    
    if (!isAdmin) {
        await interaction.reply({ content: t('noPermission', locale), ephemeral: true });
        return;
    }

    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('target');
    const commandName = interaction.commandName;
    const subCmd = interaction.options.getSubcommand(false);

    if (commandName === 'admin' && subCmd !== 'autowhitelist' && !targetUser) {
        await interaction.editReply(t('noTarget', locale));
        return;
    }

    try {
        let logMessage = '';

        if (commandName === 'admin') {
            const group = interaction.options.getSubcommandGroup();
            const subCmd = interaction.options.getSubcommand();

            if (group === 'card' && targetUser) {
                if (subCmd === 'issue') {
                    const color = interaction.options.getString('color') as CardType;
                    const reason = interaction.options.getString('reason')!;
                    const result = await issueCard(targetUser.id, color, reason, interaction.user.tag, locale);
                    
                    logMessage = t('issueCardResult', locale, { color, target: targetUser.id, reason, result: result.result });
                    
                    const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
                    if (member) {
                        if (result.shouldClearPrevious) {
                            await member.roles.remove([config.discord.yellowRoleId, config.discord.orangeRoleId]).catch(console.error);
                        }
                        const roleId = result.finalCard === 'yellow' ? config.discord.yellowRoleId :
                                       result.finalCard === 'orange' ? config.discord.orangeRoleId :
                                       config.discord.redRoleId;
                        await member.roles.add(roleId).catch(console.error);
                        if (result.isRed) {
                            await member.roles.remove(config.discord.whitelistRoleId).catch(console.error);
                        }
                    }

                    const request = await getRequestByDiscordId(targetUser.id);
                    const expireStr = result.isRed ? t('permanentRed', locale) : `${result.finalCard === 'yellow' ? config.cards.yellowDurationDays : config.cards.orangeDurationDays} Days`;
                    await sendPenaltyWebhook(targetUser, request, result.finalCard, reason, interaction.user.tag, expireStr, locale);

                    await interaction.editReply(result.result);
                } else if (subCmd === 'remove') {
                    const color = interaction.options.getString('color') as CardType;
                    const success = await removeCard(targetUser.id, color);
                    
                    if (success) {
                        const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
                        if (member) {
                            const roleId = color === 'yellow' ? config.discord.yellowRoleId
                                         : color === 'orange' ? config.discord.orangeRoleId
                                         : config.discord.redRoleId;
                            await member.roles.remove(roleId).catch(console.error);

                            if (color === 'red') {
                                const contactFlag = await getContactAdmin(targetUser.id);
                                const request = await getRequestByDiscordId(targetUser.id);
                                if (!contactFlag && request?.status === 'approved') {
                                    await member.roles.add(config.discord.whitelistRoleId).catch(console.error);
                                }
                            }
                        }
                    }

                    logMessage = success ? t('removeCardSuccess', locale, { color }) : t('removeCardNotFound', locale, { color });
                    await interaction.editReply(logMessage);
                }
            } else if (subCmd === 'tp' && targetUser) {
                const toUser = interaction.options.getUser('to');
                const actionData = { 
                    discord_id: interaction.user.id, 
                    target_discord_id: targetUser.id,
                    to_discord_id: toUser ? toUser.id : interaction.user.id 
                };
                const success = await triggerFiveMAction('teleport', actionData);
                logMessage = `TP: <@${targetUser.id}>`;
                await interaction.editReply(success ? t('tpSent', locale) : t('commandFailed', locale));
            } else if (subCmd === 'givemoney' && targetUser) {
                const amount = interaction.options.getNumber('amount')!;
                const success = await triggerFiveMAction('give_money', { discord_id: targetUser.id, amount });
                logMessage = t('giveMoneySent', locale, { amount });
                await interaction.editReply(success ? logMessage : t('commandFailed', locale));
            } else if (subCmd === 'giveitem' && targetUser) {
                const item = interaction.options.getString('item')!;
                const amount = interaction.options.getNumber('amount')!;
                const success = await triggerFiveMAction('give_item', { discord_id: targetUser.id, item, amount });
                logMessage = t('giveItemSent', locale, { item, amount });
                await interaction.editReply(success ? logMessage : t('commandFailed', locale));
            } else if (subCmd === 'block' && targetUser) {
                const reason = interaction.options.getString('reason')!;
                const resultMsg = await blockPlayer(targetUser.id, reason, interaction.user.tag, locale);
                logMessage = `Block <@${targetUser.id}>: ${reason}`;

                const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
                if (member) {
                    await member.roles.remove([config.discord.yellowRoleId, config.discord.orangeRoleId, config.discord.whitelistRoleId]).catch(console.error);
                    await member.roles.add(config.discord.redRoleId).catch(console.error);
                }

                const request = await getRequestByDiscordId(targetUser.id);
                await sendPenaltyWebhook(targetUser, request, 'red', reason, interaction.user.tag, t('permanentRed', locale), locale);

                await interaction.editReply(resultMsg);
            } else if (subCmd === 'autowhitelist') {
                const enabled = interaction.options.getBoolean('enabled')!;
                await setAutoWhitelist(enabled);
                logMessage = enabled ? t('autoWhitelistOn', locale) : t('autoWhitelistOff', locale);
                await interaction.editReply(logMessage);
            } else if (group === 'contact' && targetUser) {
                if (subCmd === 'issue') {
                    const reason = interaction.options.getString('reason')!;
                    await setContactAdmin(targetUser.id, reason, interaction.user.tag);
                    logMessage = t('contactAdminIssueSuccess', locale, { target: targetUser.id });

                    const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
                    if (member) {
                        await member.roles.remove(config.discord.whitelistRoleId).catch(console.error);
                        if (config.discord.contactAdminRoleId) {
                            await member.roles.add(config.discord.contactAdminRoleId).catch(console.error);
                        }
                    }

                    const request = await getRequestByDiscordId(targetUser.id);
                    await sendPenaltyWebhook(targetUser, request, 'contact', reason, interaction.user.tag, t('contactAdminPermanent', locale), locale);

                    await interaction.editReply(logMessage);

                } else if (subCmd === 'remove') {
                    const success = await removeContactAdmin(targetUser.id);
                    
                    if (success) {
                        const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);
                        if (member) {
                            if (config.discord.contactAdminRoleId) {
                                await member.roles.remove(config.discord.contactAdminRoleId).catch(console.error);
                            }
                            const redActive = await hasActiveRedCard(targetUser.id);
                            const request = await getRequestByDiscordId(targetUser.id);
                            if (!redActive && request?.status === 'approved') {
                                await member.roles.add(config.discord.whitelistRoleId).catch(console.error);
                            }
                        }
                        logMessage = t('contactAdminRemoveSuccess', locale, { target: targetUser.id });
                    } else {
                        logMessage = t('contactAdminRemoveNotFound', locale);
                    }
                    await interaction.editReply(logMessage);
                }
            } else if (subCmd === 'check' && targetUser) {
                const request = await getRequestByDiscordId(targetUser.id);
                const activeCards = await getActiveCards(targetUser.id);
                const contactFlag = await getContactAdmin(targetUser.id);

                const embed = new EmbedBuilder()
                    .setTitle(t('playerInfoTitle', locale))
                    .setColor('#3498db')
                    .setThumbnail(targetUser.displayAvatarURL())
                    .addFields({ name: t('discord', locale), value: `<@${targetUser.id}> (${targetUser.tag})`, inline: false });

                if (request) {
                    embed.addFields(
                        { name: t('icName', locale), value: `${request.firstname} ${request.lastname}`, inline: true },
                        { name: t('gender', locale), value: request.gender === 'M' ? t('genderMale', locale) : t('genderFemale', locale), inline: true },
                        { name: t('ageHeight', locale), value: `${request.age} / ${request.height} cm`, inline: true },
                        { name: t('whitelistStatus', locale), value: request.status.toUpperCase(), inline: true }
                    );
                } else {
                    embed.addFields({ name: t('whitelistStatus', locale), value: t('neverRegistered', locale), inline: false });
                }

                if (contactFlag) {
                    embed.addFields({
                        name: t('contactAdminStatus', locale),
                        value: t('contactAdminActive', locale, {
                            reason: contactFlag.reason,
                            admin: contactFlag.issued_by,
                            date: new Date(contactFlag.issued_at).toLocaleDateString()
                        }),
                        inline: false,
                    });
                }

                if (activeCards.length > 0) {
                    const cardsText = activeCards.map((c: any) => {
                        const colorStr = c.card_type === 'yellow' ? `🟨 ${t('penaltyYellow', locale)}` 
                                       : c.card_type === 'orange' ? `🟧 ${t('penaltyOrange', locale)}` 
                                       : `🟥 ${t('penaltyRed', locale)}`;
                        const expireStr = c.expires_at ? new Date(c.expires_at).toLocaleDateString() : t('permanentRed', locale);
                        return `${colorStr} | Reason: ${c.reason} (Expires: ${expireStr})`;
                    }).join('\n');
                    embed.addFields({ name: t('activeCardsWarning', locale), value: cardsText, inline: false });
                } else {
                    embed.addFields({ name: t('activeCardsWarning', locale), value: t('noBadHistory', locale), inline: false });
                }

                await interaction.editReply({ embeds: [embed] });
                return;
            }
        } else if (targetUser) {
            const customCmdConfig = config.customAdminCommands.find((c: any) => c.name === commandName);
            if (customCmdConfig) {
                const payload: any = { discord_id: targetUser.id };
                for (const param of customCmdConfig.params) {
                    if (param.type === 'string') {
                        payload[param.name] = interaction.options.getString(param.name);
                    } else if (param.type === 'number') {
                        payload[param.name] = interaction.options.getNumber(param.name);
                    }
                }
                const success = await triggerFiveMAction(customCmdConfig.action, payload);
                logMessage = t('commandSuccess', locale, { command: commandName });
                await interaction.editReply(success ? logMessage : t('commandFailed', locale));
            }
        }

        if (logMessage) {
            const adminLogChannel = interaction.client.channels.cache.get(config.discord.adminLogChannelId) as TextChannel;
            if (adminLogChannel) {
                const embed = new EmbedBuilder()
                    .setTitle('🛡️ Admin Action Log')
                    .setColor('#9b59b6')
                    .setDescription(logMessage)
                    .setFooter({ text: t('adminBy', locale, { adminTag: interaction.user.tag }) })
                    .setTimestamp();
                await adminLogChannel.send({ embeds: [embed] });
            }
        }

    } catch (err) {
        console.error('Error handling admin command:', err);
        await interaction.editReply(t('errorCommand', locale));
    }
}
