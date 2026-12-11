import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, PermissionFlagsBits,
  type ChatInputCommandInteraction, type Message, type PartialMessageReaction, type MessageReaction,
  type User, type GuildMember, type GuildAuditLogsEntry, type TextChannel, AuditLogEvent
} from "discord.js";
import { prisma } from "../index.js";
import { logger } from "../index.js";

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
      await i.reply({ content: `**${target.username}'s Polaris wallet**\nWallet: **${money(a.wallet)}** coins\nBank: **${money(a.bank)}** coins`, ephemeral: true });
    } else if (cmd === "daily") {
      const a = await account(i.guildId, i.user.id);
      if (a.lastDaily && Date.now() - a.lastDaily.getTime() < 86_400_000) {
        const left = 86_400_000 - (Date.now() - a.lastDaily.getTime());
        await i.reply({ content: `Your next daily reward is available <t:${Math.ceil((Date.now()+left)/1000)}:R>.`, ephemeral: true }); return true;
      }
      await prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { increment: 500n }, lastDaily: new Date() } });
      await i.reply({ content: "Daily reward claimed: **500 coins**.", ephemeral: true });
    } else if (cmd === "work") {
      const a = await account(i.guildId, i.user.id);
      const amount = BigInt(100 + Math.floor(Math.random() * 201));
      await prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { increment: amount } } });
      await i.reply({ content: `You completed a shift and earned **${money(amount)} coins**.`, ephemeral: true });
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
      await i.reply({ content: `Transferred **${money(amount)} coins** to <@${target.id}>.`, ephemeral: true });
    } else if (cmd === "deposit" || cmd === "withdraw") {
      const amount = BigInt(i.options.getInteger("amount", true));
      const a = await account(i.guildId, i.user.id);
      const source = cmd === "deposit" ? a.wallet : a.bank;
      if (source < amount) { await i.reply({ content: "Insufficient funds.", ephemeral: true }); return true; }
      await prisma.economyAccount.update({ where: { id: a.id }, data: cmd === "deposit"
        ? { wallet: { decrement: amount }, bank: { increment: amount } }
        : { bank: { decrement: amount }, wallet: { increment: amount } } });
      await i.reply({ content: `${cmd === "deposit" ? "Deposited" : "Withdrew"} **${money(amount)} coins**.`, ephemeral: true });
    } else {
      const rows = await prisma.economyAccount.findMany({ where: { guildId: i.guildId }, orderBy: { wallet: "desc" }, take: 10 });
      await i.reply({ content: rows.length ? rows.map((a, n) => `**${n+1}.** <@${a.userId}> — ${money(a.wallet)} coins`).join("\n") : "No economy accounts yet.", ephemeral: true });
    }
    return true;
  }
  if (cmd === "rank" || cmd === "levels") {
    const target = i.options.getUser("user") ?? i.user;
    const p = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: i.guildId, userId: target.id } } });
    if (cmd === "rank") await i.reply({ content: p ? `**${target.username}** · Level **${p.level}** · ${p.xp}/${xpFor(p.level)} XP` : `${target.username} has not earned XP yet.`, ephemeral: true });
    else {
      const rows = await prisma.levelProfile.findMany({ where: { guildId: i.guildId }, orderBy: [{ level: "desc" }, { xp: "desc" }], take: 10 });
      await i.reply({ content: rows.length ? rows.map((r,n)=>`**${n+1}.** <@${r.userId}> — level ${r.level} (${r.xp} XP)`).join("\n") : "No level data yet.", ephemeral: true });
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
    const msg = await textChannel.send({ embeds: [new EmbedBuilder().setColor(0x8fc9ff).setTitle("Polaris Giveaway").setDescription(`**Prize:** ${prize}\n**Winners:** ${winners}\n**Ends:** <t:${Math.floor(g.endsAt.getTime()/1000)}:R>\nReact with 🎉 to enter.`).setFooter({text:`Giveaway ID: ${g.id}`})] });
    await msg.react("🎉");
    await prisma.giveaway.update({ where: { id: g.id }, data: { messageId: msg.id } });
    await i.reply({ content: `Giveaway posted in <#${textChannel.id}>.`, ephemeral: true });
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
    await i.reply({ content: `Reaction role saved: ${emoji} → <@&${role.id}>.`, ephemeral: true });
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
  if (nextLevel>level && message.channel.isTextBased() && "send" in message.channel) await (message.channel as TextChannel).send(`Congratulations <@${message.author.id}> — you reached **level ${nextLevel}**!`).catch(()=>undefined);
}

export async function handleReactionRole(reaction: MessageReaction | PartialMessageReaction, user: User, add: boolean): Promise<void> {
  if (user.bot) return;
  const r = reaction.partial ? await reaction.fetch().catch(()=>null) : reaction;
  if (!r?.message.guildId) return;
  const emoji = r.emoji.id ? `<:${r.emoji.name}:${r.emoji.id}>` : r.emoji.name;
  if (!emoji) return;
  const mapping = await prisma.reactionRole.findUnique({ where: { messageId_emoji: { messageId: r.message.id, emoji } } });
  if (!mapping) return;
  const guild = r.message.guild ?? await r.message.client.guilds.fetch(mapping.guildId);
  const member = await guild.members.fetch(user.id).catch(()=>null);
  if (!member) return;
  if (add) await member.roles.add(mapping.roleId, "Polaris reaction role").catch(()=>undefined);
  else await member.roles.remove(mapping.roleId, "Polaris reaction role").catch(()=>undefined);
}

const joinWindows = new Map<string, number[]>();
export async function guardMemberJoin(member: GuildMember): Promise<void> {
  const cfg = await prisma.guildConfig.findUnique({ where: { id: member.guild.id } });
  if (!cfg?.raidProtectionEnabled) return;
  const now=Date.now(), arr=(joinWindows.get(member.guild.id)??[]).filter(t=>now-t<cfg.raidWindowSeconds*1000);
  arr.push(now); joinWindows.set(member.guild.id,arr);
  if (arr.length < cfg.raidJoinThreshold) return;
  const botMember = member.guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageGuild)) return;
  await member.guild.edit({ verificationLevel: 4, reason: "Polaris anti-raid automatic lockdown" }).catch(()=>undefined);
  const log = cfg.logChannelId ? await member.guild.channels.fetch(cfg.logChannelId).catch(()=>null) : null;
  if (log?.isTextBased() && "send" in log) await log.send(`Raid protection activated: ${arr.length} members joined within ${cfg.raidWindowSeconds}s. Server verification raised to High.`).catch(()=>undefined);
  joinWindows.set(member.guild.id, []);
}

export async function guardAuditAction(entry: GuildAuditLogsEntry, guild: import("discord.js").Guild): Promise<void> {
  const cfg = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
  if (!cfg?.antiNukeEnabled || !entry.executorId || entry.executorId === guild.client.user.id) return;
  const destructive = [AuditLogEvent.ChannelDelete, AuditLogEvent.RoleDelete, AuditLogEvent.WebhookCreate, AuditLogEvent.WebhookDelete, AuditLogEvent.BotAdd];
  if (!destructive.includes(entry.action)) return;
  const now = new Date();
  await prisma.auditGuardEvent.create({ data: { guildId: guild.id, actorId: entry.executorId, action: String(entry.action) } });
  const recent = await prisma.auditGuardEvent.count({ where: { guildId: guild.id, actorId: entry.executorId, createdAt: { gte: new Date(now.getTime()-10_000) } } });
  if (recent < cfg.antiNukeThreshold) return;
  const member = await guild.members.fetch(entry.executorId).catch(()=>null);
  if (member?.moderatable) await member.timeout(60*60*1000, "Polaris anti-nuke: destructive action threshold exceeded").catch(()=>undefined);
  const log = cfg.logChannelId ? await guild.channels.fetch(cfg.logChannelId).catch(()=>null) : null;
  if (log?.isTextBased() && "send" in log) await log.send(`Anti-nuke alert: <@${entry.executorId}> triggered ${recent} destructive audit events in 10 seconds. Timeout attempted; review server audit logs immediately.`).catch(()=>undefined);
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
      await message.reply(winners.length ? `Congratulations ${winners.map(w=>`<@${w.id}>`).join(", ")}! You won **${g.prize}**.` : `Giveaway ended for **${g.prize}**, but there were no valid entries.`);
      await prisma.giveaway.update({ where: { id: g.id }, data: { status: "ENDED", endedAt: new Date() } });
    } catch (error) {
      logger.warn({ giveawayId: g.id, error }, "Giveaway finalization failed");
      await prisma.giveaway.update({ where: { id: g.id }, data: { status: "FAILED", endedAt: new Date() } }).catch(()=>undefined);
    }
  }
}
