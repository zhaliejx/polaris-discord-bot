// © Shun - Polaris Dev All rights reserve
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits,
  type ChatInputCommandInteraction, type Message, type PartialMessageReaction, type MessageReaction,
  type User, type GuildMember, type GuildAuditLogsEntry, type TextChannel, AuditLogEvent
} from "discord.js";
import { prisma } from "../database/client.js";
import { logger } from "./logger.js";
import { createPolarisCard } from "./cards.js";
import { polarisPanel } from "./components.js";
import { createLevelsLeaderboardCard, createRankCard } from "./cards.js";
import { config } from "../config.js";
import { getAppEmoji } from "./emojis.js";
import { isFeatureEnabled } from "./guild-features.js";

const money = (n: bigint) => n.toLocaleString("en-US");
async function account(guildId: string, userId: string) {
  return prisma.economyAccount.upsert({ where: { guildId_userId: { guildId, userId } }, create: { guildId, userId }, update: {} });
}
const xpFor = (level: number) => 100 + level * 50;

export async function handleFeatureCommand(i: ChatInputCommandInteraction): Promise<boolean> {
  if (!i.guildId || !i.guild) return false;
  const cmd = i.commandName;
  if (["balance","daily","work","pay","deposit","withdraw","leaderboard"].includes(cmd)) {
    if (cmd === "balance") {
      const target = i.options.getUser("user") ?? i.user;
      const a = await account(i.guildId, target.id);
      await i.reply({ content: `**${target.username}'s server wallet**\nWallet: **${money(a.wallet)}** coins\nBank: **${money(a.bank)}** coins`, ephemeral: true });
    } else if (cmd === "daily") {
      const a = await account(i.guildId, i.user.id);
      if (a.lastDaily && Date.now() - a.lastDaily.getTime() < 86_400_000) {
        const left = 86_400_000 - (Date.now() - a.lastDaily.getTime());
        await i.reply({ content: `Your next daily reward is available <t:${Math.ceil((Date.now()+left)/1000)}:R>.`, ephemeral: true }); return true;
      }
      await prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { increment: 500n }, lastDaily: new Date() } });
      await i.reply({ content: "Daily reward claimed: **500 coins**." });
    } else if (cmd === "work") {
      const a = await account(i.guildId, i.user.id);
      const amount = BigInt(100 + Math.floor(Math.random() * 201));
      await prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { increment: amount } } });
      await i.reply({ content: `You completed a shift and earned **${money(amount)} coins**.` });
    } else if (cmd === "pay") {
      const target = i.options.getUser("user", true);
      const amount = BigInt(i.options.getInteger("amount", true));
      if (target.bot || target.id === i.user.id) { await i.reply({ content: "Choose another human member.", ephemeral: true }); return true; }
      const sender = await account(i.guildId, i.user.id);
      if (sender.wallet < amount) { await i.reply({ content: "Insufficient wallet balance.", ephemeral: true }); return true; }
      await prisma.$transaction([
        prisma.economyAccount.update({ where: { id: sender.id }, data: { wallet: { decrement: amount } } }),
        prisma.economyAccount.upsert({ where: { guildId_userId: { guildId: i.guildId, userId: target.id } }, create: { guildId: i.guildId, userId: target.id, wallet: amount }, update: { wallet: { increment: amount } } })
      ]);
      await i.reply({ content: `Transferred **${money(amount)} coins** to <@${target.id}>.` });
    } else if (cmd === "deposit" || cmd === "withdraw") {
      const amount = BigInt(i.options.getInteger("amount", true));
      const a = await account(i.guildId, i.user.id);
      const source = cmd === "deposit" ? a.wallet : a.bank;
      if (source < amount) { await i.reply({ content: "Insufficient funds.", ephemeral: true }); return true; }
      await prisma.economyAccount.update({ where: { id: a.id }, data: cmd === "deposit"
        ? { wallet: { decrement: amount }, bank: { increment: amount } }
        : { bank: { decrement: amount }, wallet: { increment: amount } } });
      await i.reply({ content: `${cmd === "deposit" ? "Deposited" : "Withdrew"} **${money(amount)} coins**.` });
    } else {
      const rows = await prisma.economyAccount.findMany({ where: { guildId: i.guildId }, orderBy: { wallet: "desc" }, take: 10 });
      await i.reply({ content: rows.length ? rows.map((a, n) => `**${n+1}.** <@${a.userId}> — ${money(a.wallet)} coins`).join("\n") : "No economy accounts yet." });
    }
    return true;
  }
  if (cmd === "eco") {
    if (i.user.id !== config.OWNER_ID) { await i.reply({ content: "This command is restricted to the bot owner.", ephemeral: true }); return true; }
    const target = i.options.getUser("user", true);
    const amount = BigInt(i.options.getInteger("amount", true));
    const destination = i.options.getString("destination") ?? "wallet";
    const a = await account(i.guildId, target.id);
    await prisma.economyAccount.update({ where: { id: a.id }, data: destination === "bank" ? { bank: { increment: amount } } : { wallet: { increment: amount } } });
    await i.reply({ content: `Added **${money(amount)} coins** to <@${target.id}>'s ${destination}.`, ephemeral: true });
    return true;
  }
  if (cmd === "rank") {
    const target = i.options.getUser("user") ?? i.user;
    const p = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: i.guildId, userId: target.id } } });
    const level = p?.level ?? 0;
    const xp = p?.xp ?? 0;
    const nextLevelXp = xpFor(level);
    const ahead = await prisma.levelProfile.count({
      where: { guildId: i.guildId, OR: [{ level: { gt: level } }, { level, xp: { gt: xp } }] }
    });
    const card = await createRankCard({
      username: target.globalName ?? target.username,
      avatarUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
      level, xp, nextLevelXp, rank: ahead + 1
    });
    await i.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
    return true;
  }
  if (cmd === "levels") {
    const action = i.options.getSubcommand();
    if (action === "leaderboard") {
      await i.deferReply();
      const rows = await prisma.levelProfile.findMany({ where: { guildId: i.guildId }, orderBy: [{ level: "desc" }, { xp: "desc" }], take: 10 });
      const card = await createLevelsLeaderboardCard(await Promise.all(rows.map(async (row) => {
        const user = await i.client.users.fetch(row.userId).catch(() => null);
        return { userId: row.userId, username: user?.globalName ?? user?.username ?? "Unknown member", level: row.level, xp: row.xp };
      })));
      await i.editReply({ components: [card.container], files: [card.attachment], flags: card.flags });
      return true;
    }
    if (i.user.id !== config.OWNER_ID) { await i.reply({ content: "This levels management command is restricted to the bot owner.", ephemeral: true }); return true; }
    const target = i.options.getUser("user", true);
    if (action === "reset") {
      await prisma.levelProfile.upsert({
        where: { guildId_userId: { guildId: i.guildId, userId: target.id } },
        create: { guildId: i.guildId, userId: target.id, level: 0, xp: 0 },
        update: { level: 0, xp: 0, lastMessageAt: null }
      });
      await i.reply({ content: `Reset <@${target.id}>'s level and XP to zero.`, ephemeral: true });
      return true;
    }
    if (action === "set") {
      const level = i.options.getInteger("level", true);
      const xp = i.options.getInteger("xp") ?? 0;
      await prisma.levelProfile.upsert({
        where: { guildId_userId: { guildId: i.guildId, userId: target.id } },
        create: { guildId: i.guildId, userId: target.id, level, xp },
        update: { level, xp }
      });
      await i.reply({ content: `Set <@${target.id}>'s level to **${level}** with **${xp} XP**.`, ephemeral: true });
      return true;
    }
    if (action === "give") {
      const amount = i.options.getInteger("amount", true);
      const current = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: i.guildId, userId: target.id } } });
      let level = current?.level ?? 0;
      let xp = (current?.xp ?? 0) + amount;
      let gainedLevels = 0;
      while (xp >= xpFor(level) && gainedLevels < 1000) { xp -= xpFor(level); level++; gainedLevels++; }
      await prisma.levelProfile.upsert({
        where: { guildId_userId: { guildId: i.guildId, userId: target.id } },
        create: { guildId: i.guildId, userId: target.id, level, xp },
        update: { level, xp }
      });
      await i.reply({ content: `Granted **${amount} XP** to <@${target.id}>. Current level: **${level}** (${xp} XP)${gainedLevels ? ` · ${gainedLevels} level(s) gained` : ""}.`, ephemeral: true });
      return true;
    }
    return true;
  }
  if (cmd === "giveaway") {
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await i.reply({ content: "Manage Server permission required.", ephemeral: true }); return true; }
    const prize = i.options.getString("prize", true);
    const minutes = i.options.getInteger("minutes", true);
    const winners = i.options.getInteger("winners") ?? 1;
    const channelOption = i.options.getChannel("channel");
    const channel = await i.guild.channels.fetch(channelOption?.id ?? i.channelId).catch(()=>null);
    if (!channel || channel.type !== ChannelType.GuildText) { await i.reply({ content: "Choose a server text channel.", ephemeral: true }); return true; }
    const textChannel = channel as TextChannel;
    const g = await prisma.giveaway.create({ data: { guildId: i.guildId, channelId: textChannel.id, prize, winners, endsAt: new Date(Date.now()+minutes*60_000), createdBy: i.user.id } });
    const msg = await textChannel.send({ components: [polarisPanel(`## Giveaway\n**Prize:** ${prize}\n**Winners:** ${winners}\n**Ends:** <t:${Math.floor(g.endsAt.getTime()/1000)}:R>\nReact with ${getAppEmoji("gift")} to enter.\n-# Giveaway ID: ${g.id}`)], flags: 1 << 15 });
    await msg.react("🎉");
    await prisma.giveaway.update({ where: { id: g.id }, data: { messageId: msg.id } });
    await i.reply({ content: `Giveaway posted in <#${textChannel.id}>.` });
    return true;
  }
  if (cmd === "reactionrole") {
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) { await i.reply({ content: "Manage Roles permission required.", ephemeral: true }); return true; }
    const channel = i.options.getChannel("channel", true);
    const messageId = i.options.getString("message_id", true);
    const emoji = i.options.getString("emoji", true);
    const role = i.options.getRole("role", true);
    const target = await i.guild.channels.fetch(channel.id).catch(()=>null);
    if (!target || target.type !== ChannelType.GuildText) { await i.reply({ content: "Invalid text channel.", ephemeral: true }); return true; }
    const message = await (target as TextChannel).messages.fetch(messageId).catch(()=>null);
    if (!message) { await i.reply({ content: "Message not found.", ephemeral: true }); return true; }
    await prisma.reactionRole.upsert({ where: { messageId_emoji: { messageId, emoji } }, create: { guildId: i.guildId, channelId: channel.id, messageId, emoji, roleId: role.id }, update: { roleId: role.id } });
    await message.react(emoji);
    await i.reply({ content: `Reaction role saved: ${emoji} → <@&${role.id}>.` });
    return true;
  }
  if (cmd === "safety") {
    if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) { await i.reply({ content: "Administrator permission required.", ephemeral: true }); return true; }
    const enabled = i.options.getBoolean("enabled", true);
    const raidThreshold = i.options.getInteger("raid_threshold") ?? 8;
    const nukeThreshold = i.options.getInteger("nuke_threshold") ?? 3;
    await prisma.guildConfig.upsert({ where: { id: i.guildId }, create: { id: i.guildId, raidProtectionEnabled: enabled, antiNukeEnabled: enabled, raidJoinThreshold: raidThreshold, antiNukeThreshold: nukeThreshold }, update: { raidProtectionEnabled: enabled, antiNukeEnabled: enabled, raidJoinThreshold: raidThreshold, antiNukeThreshold: nukeThreshold } });
    await i.reply({ content: `Raid protection and anti-nuke ${enabled ? "enabled" : "disabled"}. Raid threshold: ${raidThreshold} joins/15s; anti-nuke threshold: ${nukeThreshold} destructive actions/10s.`, ephemeral: true });
    return true;
  }
  return false;
}

export async function awardMessageXp(message: Message): Promise<void> {
  if (!message.guildId || message.author.bot || message.content.length < 3) return;
  if (!await isFeatureEnabled(message.guildId, "leveling")) return;
  const previous = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } } });
  if (previous?.lastMessageAt && Date.now()-previous.lastMessageAt.getTime()<60_000) return;
  const gain = 15 + Math.floor(Math.random()*16);
  const xp = (previous?.xp ?? 0) + gain;
  const level = previous?.level ?? 0;
  const nextLevel = xp >= xpFor(level) ? level+1 : level;
  await prisma.levelProfile.upsert({
    where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
    create: { guildId: message.guildId, userId: message.author.id, xp, level: nextLevel, lastMessageAt: new Date() },
    update: { xp: nextLevel>level ? xp-xpFor(level) : xp, level: nextLevel, lastMessageAt: new Date() }
  });
  if (nextLevel > level && await isFeatureEnabled(message.guildId, "levelup") && message.channel.isTextBased() && "send" in message.channel) {
    const card = await createPolarisCard({
      kind: "LEVEL_UP",
      title: `Level ${nextLevel} reached`,
      subtitle: `${message.author.globalName ?? message.author.username} just leveled up.`,
      detail: `+ ${gain} XP · Keep chatting to reach the next level.`,
      avatarUrl: message.author.displayAvatarURL({ extension: "png", size: 256 })
    });
    await (message.channel as TextChannel).send({
      components: [card.container],
      files: [card.attachment],
      flags: card.flags,
      allowedMentions: { users: [message.author.id] }
    }).catch(() => undefined);
  }
}

export async function handleReactionRole(reaction: MessageReaction | PartialMessageReaction, user: User, add: boolean): Promise<void> {
  if (user.bot) return;
  const r = reaction.partial ? await reaction.fetch().catch(()=>null) : reaction;
  if (!r?.message.guildId || !await isFeatureEnabled(r.message.guildId, "community")) return;
  const emoji = r.emoji.id ? `<:${r.emoji.name}:${r.emoji.id}>` : r.emoji.name;
  if (!emoji) return;
  const mapping = await prisma.reactionRole.findUnique({ where: { messageId_emoji: { messageId: r.message.id, emoji } } });
  if (!mapping) return;
  const guild = r.message.guild ?? await r.message.client.guilds.fetch(mapping.guildId);
  const member = await guild.members.fetch(user.id).catch(()=>null);
  if (!member) return;
  if (add) await member.roles.add(mapping.roleId, "Reaction role").catch(()=>undefined);
  else await member.roles.remove(mapping.roleId, "Polaris reaction role").catch(()=>undefined);
}

const RAID_COOLDOWN_MS = 5 * 60_000;
const NUKE_COOLDOWN_MS = 10 * 60_000;
const DESTRUCTIVE_AUDIT_ACTIONS = new Set<AuditLogEvent>([
  AuditLogEvent.ChannelDelete, AuditLogEvent.RoleDelete,
  AuditLogEvent.WebhookCreate, AuditLogEvent.WebhookDelete, AuditLogEvent.WebhookUpdate,
  AuditLogEvent.BotAdd, AuditLogEvent.MemberBanAdd, AuditLogEvent.MemberKick,
  AuditLogEvent.MemberRoleUpdate, AuditLogEvent.RoleUpdate, AuditLogEvent.ChannelUpdate,
  AuditLogEvent.GuildUpdate, AuditLogEvent.EmojiDelete, AuditLogEvent.StickerDelete,
  AuditLogEvent.IntegrationDelete, AuditLogEvent.MessageBulkDelete, AuditLogEvent.MemberPrune
]);
const DANGEROUS_PERMISSIONS = [
  PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers, PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageThreads, PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.ManageEvents, PermissionFlagsBits.ManageNicknames
];

async function sendSecurityAlert(guild: import("discord.js").Guild, channelId: string | null, content: string): Promise<void> {
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel?.isTextBased() && "send" in channel) {
    await channel.send({ components: [polarisPanel(content, 0xe0a14b)], flags: 1 << 15, allowedMentions: { parse: [] } }).catch(() => undefined);
  }
}

export async function guardMemberJoin(member: GuildMember): Promise<void> {
  if (!await isFeatureEnabled(member.guild.id, "security")) return;
  const cfg = await prisma.guildConfig.findUnique({ where: { id: member.guild.id } });
  if (!cfg?.raidProtectionEnabled) return;

  const now = new Date();
  const windowStart = new Date(now.getTime() - cfg.raidWindowSeconds * 1000);
  await prisma.auditGuardEvent.create({ data: { guildId: member.guild.id, actorId: member.id, action: "JOIN" } });
  await prisma.auditGuardEvent.deleteMany({ where: { guildId: member.guild.id, createdAt: { lt: new Date(now.getTime() - 10 * 60_000) } } });
  const joins = await prisma.auditGuardEvent.count({
    where: { guildId: member.guild.id, action: "JOIN", createdAt: { gte: windowStart } }
  });
  if (joins < cfg.raidJoinThreshold) return;

  // Database-backed cooldown prevents parallel gateway handlers or multiple bot replicas
  // from repeatedly changing verification settings during the same raid.
  const claimed = await prisma.guildConfig.updateMany({
    where: { id: member.guild.id, OR: [{ raidLastTriggeredAt: null }, { raidLastTriggeredAt: { lt: new Date(now.getTime() - RAID_COOLDOWN_MS) } }] },
    data: { raidLastTriggeredAt: now }
  });
  if (claimed.count !== 1) return;

  let locked = false;
  const botMember = member.guild.members.me;
  if (botMember?.permissions.has(PermissionFlagsBits.ManageGuild)) {
    try {
      await member.guild.edit({ verificationLevel: 4, reason: `Polaris anti-raid: ${joins} joins in ${cfg.raidWindowSeconds}s` });
      locked = true;
    } catch (error) {
      logger.warn({ guildId: member.guild.id, error }, "Anti-raid verification lockdown failed");
    }
  }
  await sendSecurityAlert(
    member.guild, cfg.logChannelId,
    `**Anti-raid alert:** ${joins} members joined within ${cfg.raidWindowSeconds} seconds. ${locked ? "Server verification was raised to Very High." : "Automatic verification lockdown failed; check the bot's Manage Server permission."} This protection will not automatically restore the previous verification level.`
  );
  logger.warn({ guildId: member.guild.id, joins, locked }, "Raid threshold reached");
}

export async function guardAuditAction(entry: GuildAuditLogsEntry, guild: import("discord.js").Guild): Promise<void> {
  if (!await isFeatureEnabled(guild.id, "security")) return;
  const cfg = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
  if (!cfg?.antiNukeEnabled || !entry.executorId || entry.executorId === guild.client.user.id) return;
  if (!DESTRUCTIVE_AUDIT_ACTIONS.has(entry.action)) return;
  if (entry.executorId === guild.ownerId) {
    logger.warn({ guildId: guild.id, auditEntryId: entry.id, action: entry.action }, "Anti-nuke event by server owner; owner cannot be quarantined");
    return;
  }

  // Unique auditEntryId makes delivery idempotent if the gateway event is retried.
  const inserted = await prisma.auditGuardEvent.createMany({
    data: [{ guildId: guild.id, actorId: entry.executorId, action: String(entry.action), auditEntryId: entry.id }],
    skipDuplicates: true
  });
  if (inserted.count === 0) return;

  const now = new Date();
  const windowStart = new Date(now.getTime() - cfg.antiNukeWindowSeconds * 1000);
  const recent = await prisma.auditGuardEvent.count({
    where: { guildId: guild.id, actorId: entry.executorId, action: { not: "JOIN" }, createdAt: { gte: windowStart } }
  });
  if (recent < cfg.antiNukeThreshold) return;

  const claimed = await prisma.guildConfig.updateMany({
    where: { id: guild.id, OR: [{ antiNukeLastTriggeredAt: null }, { antiNukeLastTriggeredAt: { lt: new Date(now.getTime() - NUKE_COOLDOWN_MS) } }] },
    data: { antiNukeLastTriggeredAt: now }
  });
  if (claimed.count !== 1) return;

  const actor = await guild.members.fetch(entry.executorId).catch(() => null);
  let rolesRemoved = 0;
  let timedOut = false;
  let quarantineNote = "Actor could not be fetched; manual review required.";

  if (actor) {
    const botMember = guild.members.me;
    if (botMember && botMember.roles.highest.comparePositionTo(actor.roles.highest) > 0) {
      const dangerousRoles = actor.roles.cache.filter(role =>
        role.id !== guild.id && role.editable && DANGEROUS_PERMISSIONS.some(permission => role.permissions.has(permission))
      );
      if (dangerousRoles.size > 0 && botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        try {
          await actor.roles.remove([...dangerousRoles.keys()], "Polaris anti-nuke: destructive audit action threshold exceeded");
          rolesRemoved = dangerousRoles.size;
        } catch (error) {
          logger.error({ guildId: guild.id, actorId: actor.id, error }, "Anti-nuke role quarantine failed");
        }
      }
      const refreshedActor = await guild.members.fetch(actor.id).catch(() => actor);
      if (refreshedActor.moderatable && botMember.permissions.has(PermissionFlagsBits.ModerateMembers)) {
        timedOut = await refreshedActor.timeout(60 * 60 * 1000, "Polaris anti-nuke: destructive action threshold exceeded")
          .then(() => true).catch(() => false);
      }
      quarantineNote = rolesRemoved || timedOut
        ? `Quarantine attempted: ${rolesRemoved} dangerous role(s) removed; timeout ${timedOut ? "applied" : "not applied"}.`
        : "No automated quarantine action succeeded. Check bot role hierarchy and permissions immediately.";
    } else {
      quarantineNote = "Bot role is not above the actor or the bot member is unavailable; no quarantine action was possible.";
    }
  }

  await sendSecurityAlert(
    guild, cfg.logChannelId,
    `**ANTI-NUKE ALERT** — <@${entry.executorId}> triggered ${recent} destructive audit-log events in ${cfg.antiNukeWindowSeconds}s (latest: ${String(entry.action)}). ${quarantineNote} Review the audit log and restore any deleted resources manually.`
  );
  logger.warn({ guildId: guild.id, actorId: entry.executorId, action: entry.action, recent, rolesRemoved, timedOut }, "Anti-nuke threshold reached");
}

export async function finishGiveaways(client: import("discord.js").Client): Promise<void> {
  const due = await prisma.giveaway.findMany({ where: { status: "ACTIVE", endsAt: { lte: new Date() } } });
  for (const g of due) {
    try {
      const channel = await client.channels.fetch(g.channelId);
      if (!channel?.isTextBased() || !("messages" in channel) || !g.messageId) throw new Error("Giveaway message unavailable");
      const message = await channel.messages.fetch(g.messageId);
      const reaction = message.reactions.cache.get("🎉");
      const users = reaction ? await reaction.users.fetch() : null;
      const eligible = [...(users?.values() ?? [])].filter(u=>!u.bot);
      const winners: User[]=[];
      while (eligible.length && winners.length<g.winners) { const winner = eligible.splice(Math.floor(Math.random()*eligible.length),1)[0]; if (winner) winners.push(winner); }
      await message.reply({ components: [polarisPanel(winners.length ? `## Giveaway results\nCongratulations ${winners.map(w=>`<@${w.id}>`).join(", ")}! You won **${g.prize}**.` : `## Giveaway ended\nNo valid entries for **${g.prize}**.`)], flags: 1 << 15, allowedMentions: { users: winners.map(w=>w.id) } });
      await prisma.giveaway.update({ where: { id: g.id }, data: { status: "ENDED", endedAt: new Date() } });
    } catch (error) {
      logger.warn({ giveawayId: g.id, error }, "Giveaway finalization failed");
      await prisma.giveaway.update({ where: { id: g.id }, data: { status: "FAILED", endedAt: new Date() } }).catch(()=>undefined);
    }
  }
}
