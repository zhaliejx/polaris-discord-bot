// © Shun - Polaris Dev All rights reserve
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder, EmbedBuilder,
  MessageFlags, PermissionFlagsBits, TextDisplayBuilder, type Message, type TextChannel
} from "discord.js";
import { prisma } from "../database/client.js";
import { config } from "../config.js";
import { askPolarisAI } from "./ai.js";
import { createLevelsLeaderboardCard, createRankCard } from "./cards.js";
import { polarisPanel } from "./components.js";
import { getAppEmoji } from "./emojis.js";

const money = (value: bigint | number) => Number(value).toLocaleString("en-US");
const mentionUser = (message: Message, token?: string) =>
  message.mentions.users.first() ?? (token && /^\d{17,20}$/.test(token) ? { id: token } : null);
const has = (message: Message, permission: bigint) => Boolean(message.member?.permissions.has(permission));
const fail = async (message: Message, text: string) => { await message.reply(text); return true; };

export async function handlePrefixParity(message: Message, command: string, args: string[]): Promise<boolean> {
  const guild = message.guild;
  if (!guild) return false;
  const input = args.join(" ");
  const owner = Boolean(config.OWNER_ID && message.author.id === config.OWNER_ID);
  const requirePermission = async (permission: bigint, label: string) => {
    if (has(message, permission)) return true;
    await message.reply(`${label} permission required.`);
    return false;
  };

  try {
    if (["balance", "daily", "work", "pay", "deposit", "withdraw", "leaderboard"].includes(command)) {
      const account = await prisma.economyAccount.upsert({
        where: { guildId_userId: { guildId: guild.id, userId: message.author.id } },
        create: { guildId: guild.id, userId: message.author.id }, update: {}
      });
      if (command === "balance") {
        const target = mentionUser(message, args[0]);
        const userId = target?.id ?? message.author.id;
        const targetAccount = userId === message.author.id ? account : await prisma.economyAccount.upsert({
          where: { guildId_userId: { guildId: guild.id, userId } }, create: { guildId: guild.id, userId }, update: {}
        });
        return fail(message, `**<@${userId}>'s server wallet**\nWallet: **${money(targetAccount.wallet)}** coins\nBank: **${money(targetAccount.bank)}** coins`);
      }
      if (command === "daily") {
        if (account.lastDaily && Date.now() - account.lastDaily.getTime() < 86_400_000) {
          return fail(message, `Your next daily reward is available <t:${Math.ceil((account.lastDaily.getTime() + 86_400_000) / 1000)}:R>.`);
        }
        await prisma.economyAccount.update({ where: { id: account.id }, data: { wallet: { increment: 500n }, lastDaily: new Date() } });
        return fail(message, "Daily reward claimed: **500 coins**.");
      }
      if (command === "work") {
        const amount = BigInt(100 + Math.floor(Math.random() * 201));
        await prisma.economyAccount.update({ where: { id: account.id }, data: { wallet: { increment: amount } } });
        return fail(message, `You completed a shift and earned **${money(amount)} coins**.`);
      }
      if (command === "pay") {
        const recipient = mentionUser(message, args[0]);
        const amount = Number(args[1]);
        if (!recipient || !Number.isSafeInteger(amount) || amount < 1) return fail(message, `Usage: \`${config.PREFIX}pay @user amount\``);
        if (recipient.id === message.author.id || recipient.id === message.client.user?.id) return fail(message, "Choose another member.");
        if (account.wallet < BigInt(amount)) return fail(message, "Insufficient wallet balance.");
        await prisma.$transaction([
          prisma.economyAccount.update({ where: { id: account.id }, data: { wallet: { decrement: BigInt(amount) } } }),
          prisma.economyAccount.upsert({ where: { guildId_userId: { guildId: guild.id, userId: recipient.id } },
            create: { guildId: guild.id, userId: recipient.id, wallet: BigInt(amount) },
            update: { wallet: { increment: BigInt(amount) } } })
        ]);
        return fail(message, `Transferred **${money(amount)} coins** to <@${recipient.id}>.`);
      }
      if (command === "deposit" || command === "withdraw") {
        const amount = Number(args[0]);
        if (!Number.isSafeInteger(amount) || amount < 1) return fail(message, `Usage: \`${config.PREFIX}${command} amount\``);
        const value = BigInt(amount);
        const source = command === "deposit" ? account.wallet : account.bank;
        if (source < value) return fail(message, "Insufficient funds.");
        await prisma.economyAccount.update({ where: { id: account.id }, data: command === "deposit"
          ? { wallet: { decrement: value }, bank: { increment: value } }
          : { bank: { decrement: value }, wallet: { increment: value } } });
        return fail(message, `${command === "deposit" ? "Deposited" : "Withdrew"} **${money(value)} coins**.`);
      }
      const rows = await prisma.economyAccount.findMany({ where: { guildId: guild.id }, orderBy: { wallet: "desc" }, take: 10 });
      return fail(message, rows.length ? rows.map((row, index) => `**${index + 1}.** <@${row.userId}> — ${money(row.wallet)} coins`).join("\n") : "No economy accounts yet.");
    }

    if (command === "rank") {
      const target = message.mentions.users.first() ?? message.author;
      const profile = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: guild.id, userId: target.id } } });
      const level = profile?.level ?? 0, xp = profile?.xp ?? 0, nextLevelXp = 100 + level * 50;
      const ahead = await prisma.levelProfile.count({ where: { guildId: guild.id, OR: [{ level: { gt: level } }, { level, xp: { gt: xp } }] } });
      const card = await createRankCard({ username: target.globalName ?? target.username, avatarUrl: target.displayAvatarURL({ extension: "png", size: 256 }), level, xp, nextLevelXp, rank: ahead + 1 });
      await message.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
      return true;
    }

    if (command === "levels") {
      const action = (args[0] ?? "").toLowerCase();
      if (action === "leaderboard") {
        const rows = await prisma.levelProfile.findMany({ where: { guildId: guild.id }, orderBy: [{ level: "desc" }, { xp: "desc" }], take: 10 });
        const card = await createLevelsLeaderboardCard(await Promise.all(rows.map(async row => {
          const user = await message.client.users.fetch(row.userId).catch(() => null);
          return { userId: row.userId, username: user?.globalName ?? user?.username ?? "Unknown member", level: row.level, xp: row.xp };
        })));
        await message.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
        return true;
      }
      if (!owner) return fail(message, "This levels management command is restricted to the bot owner.");
      const target = mentionUser(message, args[1]);
      if (!target) return fail(message, `Usage: \`${config.PREFIX}levels ${action} @user [amount]\``);
      const key = { guildId_userId: { guildId: guild.id, userId: target.id } };
      if (action === "reset") {
        await prisma.levelProfile.upsert({ where: key, create: { guildId: guild.id, userId: target.id, level: 0, xp: 0 }, update: { level: 0, xp: 0, lastMessageAt: null } });
        return fail(message, `Reset <@${target.id}>'s level and XP.`);
      }
      if (action === "set") {
        const level = Number(args[2]), xp = Number(args[3] ?? 0);
        if (!Number.isInteger(level) || level < 0 || !Number.isInteger(xp) || xp < 0) return fail(message, `Usage: \`${config.PREFIX}levels set @user level [xp]\``);
        await prisma.levelProfile.upsert({ where: key, create: { guildId: guild.id, userId: target.id, level, xp }, update: { level, xp } });
        return fail(message, `Set <@${target.id}>'s level to **${level}** with **${xp} XP**.`);
      }
      if (action === "give") {
        const amount = Number(args[2]);
        if (!Number.isInteger(amount) || amount < 1) return fail(message, `Usage: \`${config.PREFIX}levels give @user amount\``);
        const current = await prisma.levelProfile.findUnique({ where: key });
        let level = current?.level ?? 0, xp = (current?.xp ?? 0) + amount, gained = 0;
        while (xp >= 100 + level * 50 && gained < 1000) { xp -= 100 + level * 50; level++; gained++; }
        await prisma.levelProfile.upsert({ where: key, create: { guildId: guild.id, userId: target.id, level, xp }, update: { level, xp } });
        return fail(message, `Granted **${amount} XP** to <@${target.id}>. Current level: **${level}** (${xp} XP).`);
      }
      return fail(message, `Usage: \`${config.PREFIX}levels leaderboard|set|give|reset\``);
    }

    if (command === "eco") {
      if (!owner) return fail(message, "This command is restricted to the bot owner.");
      if ((args[0] ?? "").toLowerCase() !== "give") return fail(message, `Usage: \`${config.PREFIX}eco give @user amount [wallet|bank]\``);
      const target = mentionUser(message, args[1]), amount = Number(args[2]), destination = args[3] === "bank" ? "bank" : "wallet";
      if (!target || !Number.isSafeInteger(amount) || amount < 1) return fail(message, `Usage: \`${config.PREFIX}eco give @user amount [wallet|bank]\``);
      const account = await prisma.economyAccount.upsert({ where: { guildId_userId: { guildId: guild.id, userId: target.id } }, create: { guildId: guild.id, userId: target.id }, update: {} });
      await prisma.economyAccount.update({ where: { id: account.id }, data: destination === "bank" ? { bank: { increment: BigInt(amount) } } : { wallet: { increment: BigInt(amount) } } });
      return fail(message, `Added **${money(amount)} coins** to <@${target.id}>'s ${destination}.`);
    }

    if (command === "warn" || command === "kick" || command === "ban" || command === "unban") {
      const permission = command === "kick" ? PermissionFlagsBits.KickMembers : command === "ban" || command === "unban" ? PermissionFlagsBits.BanMembers : PermissionFlagsBits.ModerateMembers;
      if (!await requirePermission(permission, command === "warn" ? "Moderate Members" : command === "kick" ? "Kick Members" : "Ban Members")) return true;
      const target = mentionUser(message, args[0]);
      if (!target) return fail(message, `Usage: \`${config.PREFIX}${command} @user [reason]\``);
      const reason = args.slice(1).join(" ") || `Action by ${message.author.tag}`;
      if (command === "warn") {
        await prisma.moderationCase.create({ data: { guildId: guild.id, targetId: target.id, moderatorId: message.author.id, action: "WARN", reason } });
        await message.reply(`Warning recorded for <@${target.id}>. Reason: ${reason}`);
      } else if (command === "unban") {
        await guild.members.unban(target.id, reason);
        await message.reply(`Successfully unbanned <@${target.id}>. Reason: ${reason}`);
      } else {
        const member = await guild.members.fetch(target.id).catch(() => null);
        if (!member) return fail(message, "That member is not in this server.");
        if (command === "kick") {
          if (!member.kickable) return fail(message, "I cannot kick this member. Check role hierarchy and permissions.");
          await member.kick(reason);
        } else {
          if (!member.bannable) return fail(message, "I cannot ban this member. Check role hierarchy and permissions.");
          await member.ban({ reason });
        }
        await prisma.moderationCase.create({ data: { guildId: guild.id, targetId: target.id, moderatorId: message.author.id, action: command.toUpperCase(), reason } });
        await message.reply(`Successfully executed ${command} for <@${target.id}>. Reason: ${reason}`);
      }
      const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
      if (settings?.logChannelId) {
        const log = await guild.channels.fetch(settings.logChannelId).catch(() => null);
        if (log?.isTextBased() && "send" in log) await log.send({ components: [polarisPanel(`## Moderation: ${command.toUpperCase()}\n**Target:** <@${target.id}>\n**Moderator:** <@${message.author.id}>\n**Reason:** ${reason.slice(0, 900)}`)], flags: MessageFlags.IsComponentsV2 }).catch(() => undefined);
      }
      return true;
    }

    if (command === "warnings") {
      if (!await requirePermission(PermissionFlagsBits.ModerateMembers, "Moderate Members")) return true;
      const target = mentionUser(message, args[0]);
      if (!target) return fail(message, `Usage: \`${config.PREFIX}warnings @user\``);
      const rows = await prisma.moderationCase.findMany({ where: { guildId: guild.id, targetId: target.id, action: "WARN" }, orderBy: { createdAt: "desc" }, take: 10 });
      return fail(message, rows.length ? rows.map((row, i) => `**${i + 1}.** ${row.reason || "No reason"} — <t:${Math.floor(row.createdAt.getTime() / 1000)}:R>`).join("\n") : `No recorded warnings for <@${target.id}>.`);
    }

    if (command === "ticket") {
      const existing = await prisma.ticket.findFirst({ where: { guildId: guild.id, openerId: message.author.id, status: "OPEN" } });
      if (existing) return fail(message, `You already have an open ticket: <#${existing.channelId}>`);
      const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
      const overwrites = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: message.author.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
        { id: message.client.user!.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
        ...(settings?.staffRoleId ? [{ id: settings.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : [])
      ];
      const channel = await guild.channels.create({
        name: `ticket-${message.author.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 16) || "member"}`,
        type: ChannelType.GuildText, ...(settings?.ticketCategoryId ? { parent: settings.ticketCategoryId } : {}),
        permissionOverwrites: overwrites
      });
      await prisma.ticket.create({ data: { guildId: guild.id, channelId: channel.id, openerId: message.author.id, subject: input || null } });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("ticket:close").setLabel("Close ticket").setStyle(ButtonStyle.Danger));
      const panel = new ContainerBuilder().setAccentColor(0x8fc9ff).addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `## Support\nHello <@${message.author.id}>. Support will be with you shortly.\n${settings?.staffRoleId ? `**Support team:** <@&${settings.staffRoleId}>\n` : ""}Use the button below when resolved.`
      ));
      await channel.send({ components: [panel, row], flags: MessageFlags.IsComponentsV2 });
      return fail(message, `Your ticket has been created: <#${channel.id}>`);
    }

    if (command === "suggest") {
      const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
      if (!settings?.suggestionChannelId) return fail(message, "Suggestions are not configured. Ask an administrator to run the setsuggestions command.");
      if (!input) return fail(message, `Usage: \`${config.PREFIX}suggest your suggestion\``);
      const channel = await guild.channels.fetch(settings.suggestionChannelId).catch(() => null);
      if (!channel?.isTextBased() || !("send" in channel)) return fail(message, "The configured suggestion channel is unavailable.");
      const record = await prisma.suggestion.create({ data: { guildId: guild.id, channelId: channel.id, messageId: `pending:${Date.now()}`, authorId: message.author.id, content: input } });
      const panel = new ContainerBuilder().setAccentColor(0x8fc9ff).addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `## New community suggestion\n${input}\n\n**Submitted by** <@${message.author.id}> · **Status** Pending review\n-# Suggestion #${record.id.slice(-6)}`
      ));
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`suggestion:approve:${record.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`suggestion:reject:${record.id}`).setLabel("Decline").setStyle(ButtonStyle.Danger)
      );
      const posted = await channel.send({ components: [panel, row], flags: MessageFlags.IsComponentsV2 });
      await prisma.suggestion.update({ where: { id: record.id }, data: { messageId: posted.id } });
      return fail(message, "Your suggestion has been submitted for review.");
    }

    if (command === "ai") {\n      if (guild.id !== "1412296761355014156") return fail(message, "This command is only available in the Polaris SMP community.");
      const answer = await askPolarisAI(input, guild.id, message.author.id);
      const chunks = answer.match(/[\s\S]{1,1900}/g) ?? ["I couldn't generate a response."];
      for (const chunk of chunks) await message.reply({ content: chunk, allowedMentions: { repliedUser: false } });
      return true;
    }

    if (["setlogs", "setwelcome", "setsuggestions", "setticketcategory", "setticketstaffrole", "aisettings", "automod"].includes(command)) {
      if (!await requirePermission(PermissionFlagsBits.ManageGuild, "Manage Server")) return true;
      await prisma.guildConfig.upsert({ where: { id: guild.id }, create: { id: guild.id }, update: {} });
      if (["setlogs", "setwelcome", "setsuggestions"].includes(command)) {
        const channel = message.mentions.channels.first();
        if (!channel || channel.type !== ChannelType.GuildText) return fail(message, `Usage: \`${config.PREFIX}${command} #channel\``);
        if (command === "setlogs") {
          await prisma.guildConfig.update({ where: { id: guild.id }, data: { logChannelId: channel.id } });
        } else if (command === "setwelcome") {
          await prisma.guildConfig.update({ where: { id: guild.id }, data: { welcomeChannelId: channel.id } });
        } else {
          await prisma.guildConfig.update({ where: { id: guild.id }, data: { suggestionChannelId: channel.id } });
        }
        return fail(message, `${command} updated to <#${channel.id}>.`);
      }
      if (command === "setticketcategory") {
        const category = message.mentions.channels.first();
        if (!category || category.type !== ChannelType.GuildCategory) return fail(message, `Usage: \`${config.PREFIX}setticketcategory #category\``);
        await prisma.guildConfig.update({ where: { id: guild.id }, data: { ticketCategoryId: category.id } });
        return fail(message, `Ticket category set to **${category.name}**.`);
      }
      if (command === "setticketstaffrole") {
        const role = message.mentions.roles.first();
        if (!role) return fail(message, `Usage: \`${config.PREFIX}setticketstaffrole @role\``);
        await prisma.guildConfig.update({ where: { id: guild.id }, data: { staffRoleId: role.id } });
        return fail(message, `Ticket staff role set to <@&${role.id}>.`);
      }
      if (command === "aisettings") {
        const enabled = /^(on|true|enable|enabled)$/i.test(args[0] ?? "");
        const prompt = args.slice(1).join(" ");
        await prisma.guildConfig.update({ where: { id: guild.id }, data: { aiEnabled: enabled, ...(prompt ? { aiSystemPrompt: prompt.slice(0, 3000) } : {}) } });
        return fail(message, `AI assistant ${enabled ? "enabled" : "disabled"}.${prompt ? " Custom system prompt saved." : ""}`);
      }
      const enabled = /^(on|true|enable|enabled)$/i.test(args[0] ?? "");
      const blockInvites = args[1] === undefined ? undefined : /^(on|true|yes)$/i.test(args[1]);
      const mentionLimit = args[2] === undefined ? undefined : Number(args[2]);
      const timeoutSeconds = args[3] === undefined ? undefined : Number(args[3]);
      if (mentionLimit !== undefined && (!Number.isInteger(mentionLimit) || mentionLimit < 2 || mentionLimit > 20)) return fail(message, "Mention limit must be between 2 and 20.");
      if (timeoutSeconds !== undefined && (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 10 || timeoutSeconds > 3600)) return fail(message, "Timeout must be between 10 and 3600 seconds.");
      await prisma.guildConfig.update({ where: { id: guild.id }, data: {
        automodEnabled: enabled, ...(blockInvites === undefined ? {} : { automodBlockInvites: blockInvites }),
        ...(mentionLimit === undefined ? {} : { automodMentionLimit: mentionLimit }),
        ...(timeoutSeconds === undefined ? {} : { automodTimeoutSeconds: timeoutSeconds })
      } });
      return fail(message, `Automod ${enabled ? "enabled" : "disabled"}.`);
    }

    if (command === "safety") {
      if (!await requirePermission(PermissionFlagsBits.Administrator, "Administrator")) return true;
      const enabled = /^(on|true|enable|enabled)$/i.test(args[0] ?? "");
      const raid = Number(args[1] ?? 8), nuke = Number(args[2] ?? 3);
      if (!Number.isInteger(raid) || raid < 3 || raid > 30 || !Number.isInteger(nuke) || nuke < 2 || nuke > 10) return fail(message, "Usage: safety on|off [raid_threshold 3-30] [nuke_threshold 2-10]");
      await prisma.guildConfig.upsert({ where: { id: guild.id },
        create: { id: guild.id, raidProtectionEnabled: enabled, antiNukeEnabled: enabled, raidJoinThreshold: raid, antiNukeThreshold: nuke },
        update: { raidProtectionEnabled: enabled, antiNukeEnabled: enabled, raidJoinThreshold: raid, antiNukeThreshold: nuke }
      });
      return fail(message, `Raid protection and anti-nuke ${enabled ? "enabled" : "disabled"}. Raid threshold: ${raid}; anti-nuke threshold: ${nuke}.`);
    }

    if (command === "reactionrole") {
      if (!await requirePermission(PermissionFlagsBits.ManageRoles, "Manage Roles")) return true;
      const channel = message.mentions.channels.first();
      const role = message.mentions.roles.first();
      const messageId = args.find(value => /^\d{17,20}$/.test(value) && value !== channel?.id && value !== role?.id);
      const emoji = args.find(value => !/^\d{17,20}$/.test(value) && !/^<[@#&]/.test(value));
      if (!channel || channel.type !== ChannelType.GuildText || !role || !messageId || !emoji) return fail(message, `Usage: \`${config.PREFIX}reactionrole #channel message_id emoji @role\``);
      const target = await channel.messages.fetch(messageId).catch(() => null);
      if (!target) return fail(message, "Target message was not found.");
      await prisma.reactionRole.upsert({ where: { messageId_emoji: { messageId, emoji } },
        create: { guildId: guild.id, channelId: channel.id, messageId, emoji, roleId: role.id }, update: { roleId: role.id } });
      await target.react(emoji);
      return fail(message, `Reaction role saved: ${emoji} → <@&${role.id}>.`);
    }

    if (command === "giveaway") {
      if (!await requirePermission(PermissionFlagsBits.ManageGuild, "Manage Server")) return true;
      const prize = (args[0] ?? "").replace(/^["\u0027]|["\u0027]$/g, ""), minutes = Number(args[1]), winners = Number(args[2] ?? 1);
      const channel = message.mentions.channels.first() ?? message.channel;
      if (!prize || !Number.isInteger(minutes) || minutes < 1 || minutes > 10080 || !Number.isInteger(winners) || winners < 1 || winners > 10 || channel.type !== ChannelType.GuildText) {
        return fail(message, `Usage: \`${config.PREFIX}giveaway "prize" minutes [winners] [#channel]\``);
      }
      const record = await prisma.giveaway.create({ data: { guildId: guild.id, channelId: channel.id, prize, winners, endsAt: new Date(Date.now() + minutes * 60_000), createdBy: message.author.id } });
      const posted = await (channel as TextChannel).send({ components: [polarisPanel(`## Giveaway\n**Prize:** ${prize}\n**Winners:** ${winners}\n**Ends:** <t:${Math.floor(record.endsAt.getTime() / 1000)}:R>\nReact with ${getAppEmoji("gift")} to enter.\n-# Giveaway ID: ${record.id}`)], flags: MessageFlags.IsComponentsV2 });
      await posted.react("🎉");
      await prisma.giveaway.update({ where: { id: record.id }, data: { messageId: posted.id } });
      return fail(message, `Giveaway posted in <#${channel.id}>.`);
    }

    if (command === "restart" || command === "owner") {
      if (!owner) return fail(message, "This command is restricted to the configured bot owner.");
      if (command === "owner" && args[0] !== "restart") return fail(message, `Usage: \`${config.PREFIX}owner restart\``);
      await message.reply("Restart requested. Continue will restart if the host restart policy is enabled.");
      await prisma.$disconnect();
      process.exit(1);
      return true;
    }
  } catch (error) {
    console.error("[Prefix parity]", command, error);
    await message.reply("That command could not be completed. Check the bot's permissions, role hierarchy, and arguments.").catch(() => undefined);
    return true;
  }
  return false;
}
