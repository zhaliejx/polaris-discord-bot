import { ChannelType, PermissionFlagsBits, type ChatInputCommandInteraction, type Client, type GuildMember, type VoiceState } from "discord.js";
import { prisma } from "../database/client.js";
import { logger } from "./logger.js";

const inviteCache = new Map<string, Map<string, number>>();
const vanityCache = new Map<string, number>();

export async function configureTempVoice(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "Manage Channels permission is required.", ephemeral: true }); return; }
  const channel = interaction.options.getChannel("channel", true);
  if (channel.type !== ChannelType.GuildVoice) { await interaction.reply({ content: "Select a standard voice channel as the join-to-create trigger.", ephemeral: true }); return; }
  const category = interaction.options.getChannel("category");
  if (category && category.type !== ChannelType.GuildCategory) { await interaction.reply({ content: "The destination must be a category.", ephemeral: true }); return; }
  await prisma.tempVoiceConfig.upsert({ where: { guildId: interaction.guild.id }, create: { guildId: interaction.guild.id, channelId: channel.id, categoryId: category?.id ?? null }, update: { channelId: channel.id, categoryId: category?.id ?? null } });
  await interaction.reply({ content: "Join-to-create is enabled. Joining <#" + channel.id + "> will create a temporary voice room." });
}

export async function handleTempVoiceState(oldState: VoiceState, newState: VoiceState): Promise<void> {
  if (oldState.channelId) {
    const room = await prisma.tempVoiceRoom.findUnique({ where: { channelId: oldState.channelId } });
    if (room && oldState.channel?.members.size === 0) {
      await oldState.channel.delete("Solara temporary voice room became empty").catch(() => undefined);
      await prisma.tempVoiceRoom.delete({ where: { channelId: room.channelId } }).catch(() => undefined);
    }
  }
  if (!newState.channelId || newState.member?.user.bot) return;
  const settings = await prisma.tempVoiceConfig.findUnique({ where: { guildId: newState.guild.id } });
  if (!settings || newState.channelId !== settings.channelId || !newState.member) return;
  const member = newState.member;
  const channel = await newState.guild.channels.create({ name: (member.displayName + "'s room").slice(0, 100), type: ChannelType.GuildVoice, ...(settings.categoryId ? { parent: settings.categoryId } : {}), permissionOverwrites: [{ id: newState.guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] }, { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] }], reason: "Solara join-to-create room" });
  await prisma.tempVoiceRoom.create({ data: { channelId: channel.id, guildId: newState.guild.id, ownerId: member.id } });
  await member.voice.setChannel(channel, "Solara created a temporary voice room");
}

export async function configureAutoPost(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return; }
  const action = interaction.options.getSubcommand();
  if (action === "add") {
    const channel = interaction.options.getChannel("channel", true), content = interaction.options.getString("content", true), interval = interaction.options.getInteger("interval", true);
    const post = await prisma.scheduledPost.create({ data: { guildId: interaction.guildId, channelId: channel.id, content, intervalMinutes: interval, nextRunAt: new Date(Date.now() + interval * 60000), createdBy: interaction.user.id } });
    await interaction.reply({ content: "Scheduled post created (" + post.id + "). First post is due in " + interval + " minutes." });
  } else if (action === "remove") {
    const deleted = await prisma.scheduledPost.deleteMany({ where: { id: interaction.options.getString("id", true), guildId: interaction.guildId } });
    await interaction.reply({ content: deleted.count ? "Scheduled post removed." : "No scheduled post found with that ID.", ephemeral: true });
  } else {
    const posts = await prisma.scheduledPost.findMany({ where: { guildId: interaction.guildId }, orderBy: { createdAt: "desc" }, take: 20 });
    await interaction.reply({ content: posts.length ? "## Scheduled posts\n" + posts.map(p => p.id + " — <#" + p.channelId + "> every " + p.intervalMinutes + "m; next <t:" + Math.floor(p.nextRunAt.getTime()/1000) + ":R>").join("\n") : "No scheduled posts configured.", ephemeral: true });
  }
}

export async function configureBumpReminder(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return; }
  const channel = interaction.options.getChannel("channel"), interval = interaction.options.getInteger("interval");
  if (!channel && interval === null) { await interaction.reply({ content: "Open the bump reminder panel with /bumpreminder-setup, then provide both a channel and interval here to save changes.", ephemeral: true }); return; }
  if (!channel || interval === null) { await interaction.reply({ content: "Choose both a reminder channel and an interval.", ephemeral: true }); return; }
  await prisma.bumpReminder.upsert({ where: { guildId: interaction.guildId }, create: { guildId: interaction.guildId, channelId: channel.id, intervalMinutes: interval, nextReminderAt: new Date(Date.now() + interval*60000), enabled: true }, update: { channelId: channel.id, intervalMinutes: interval, nextReminderAt: new Date(Date.now() + interval*60000), enabled: true } });
  await interaction.reply({ content: "Bump reminders enabled in <#" + channel.id + "> every " + interval + " minutes. Solara sends reminders only; it does not automate third-party bump commands." });
}

export async function configureVanityRole(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return; }
  if (interaction.options.getSubcommand() === "reset") { await prisma.vanityRoleConfig.deleteMany({ where: { guildId: interaction.guild.id } }); await interaction.reply({ content: "Vanity role configuration removed.", ephemeral: true }); return; }
  const code = interaction.options.getString("code", true).replace(/^https?:\/\/(www\.)?discord\.gg\//, "").replace(/^discord\.gg\//, "").trim();
  const role = interaction.options.getRole("role", true);
  await prisma.vanityRoleConfig.upsert({ where: { guildId: interaction.guild.id }, create: { guildId: interaction.guild.id, code, roleId: role.id }, update: { code, roleId: role.id } });
  await interaction.reply({ content: "Vanity role configured for discord.gg/" + code + " → <@&" + role.id + ">." });
}

export async function cacheGuildInvites(client: Client): Promise<void> {
  for (const guild of client.guilds.cache.values()) {
    const invites = await guild.invites.fetch().catch(() => null);
    if (invites) inviteCache.set(guild.id, new Map(invites.map(invite => [invite.code, invite.uses ?? 0])));
    const vanity = await guild.fetchVanityData().catch(() => null);
    if (vanity) vanityCache.set(guild.id, vanity.uses);
  }
}

export async function trackInviteJoin(member: GuildMember): Promise<void> {
  const guild = member.guild, previous = inviteCache.get(member.guild.id) ?? new Map<string, number>();
  const current = await guild.invites.fetch().catch(() => null);
  let inviterId: string | null = null, inviteCode: string | null = null;
  if (current) { const used = current.find(invite => (invite.uses ?? 0) > (previous.get(invite.code) ?? 0)); if (used) { inviterId = used.inviter?.id ?? null; inviteCode = used.code; } inviteCache.set(guild.id, new Map(current.map(invite => [invite.code, invite.uses ?? 0]))); }
  const vanity = await guild.fetchVanityData().catch(() => null), previousVanity = vanityCache.get(guild.id) ?? 0;
  if (vanity) {
    if (vanity.uses > previousVanity) { const cfg = await prisma.vanityRoleConfig.findUnique({ where: { guildId: guild.id } }); if (cfg && cfg.code === guild.vanityURLCode) await member.roles.add(cfg.roleId, "Joined through configured vanity URL").catch(error => logger.warn({ error, guildId: guild.id }, "Vanity role assignment failed")); }
    vanityCache.set(guild.id, vanity.uses);
  }
  if (inviterId) await prisma.inviteAttribution.upsert({ where: { guildId_userId: { guildId: guild.id, userId: member.id } }, create: { guildId: guild.id, userId: member.id, inviterId, inviteCode }, update: { inviterId, inviteCode } }).catch(error => logger.warn({ error, guildId: guild.id }, "Invite attribution save failed"));
}

export async function showInviteStats(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId) { await interaction.reply({ content: "Use this command inside a server.", ephemeral: true }); return; }
  const target = interaction.options.getUser("user") ?? interaction.user;
  const count = await prisma.inviteAttribution.count({ where: { guildId: interaction.guildId, inviterId: target.id } });
  const recent = await prisma.inviteAttribution.findMany({ where: { guildId: interaction.guildId, inviterId: target.id }, orderBy: { createdAt: "desc" }, take: 5 });
  await interaction.reply({ content: "## Invite statistics\n" + target.username + " has " + count + " tracked joins." + (recent.length ? "\nRecent joins: " + recent.map(row => "<@" + row.userId + ">").join(", ") : ""), ephemeral: true });
}

export async function runAutomationSchedulers(client: Client): Promise<void> {
  const now = new Date();
  const posts = await prisma.scheduledPost.findMany({ where: { enabled: true, nextRunAt: { lte: now } }, take: 50 });
  for (const post of posts) {
    const claimed = await prisma.scheduledPost.updateMany({ where: { id: post.id, enabled: true, nextRunAt: post.nextRunAt }, data: { nextRunAt: new Date(now.getTime() + post.intervalMinutes*60000) } });
    if (!claimed.count) continue;
    const channel = await client.channels.fetch(post.channelId).catch(() => null);
    if (channel?.isTextBased() && "send" in channel) await channel.send({ content: post.content, allowedMentions: { parse: [] } }).catch(error => logger.warn({ error, postId: post.id }, "Scheduled post delivery failed"));
  }
  const reminders = await prisma.bumpReminder.findMany({ where: { enabled: true, nextReminderAt: { lte: now } } });
  for (const reminder of reminders) {
    const claimed = await prisma.bumpReminder.updateMany({ where: { guildId: reminder.guildId, enabled: true, nextReminderAt: reminder.nextReminderAt }, data: { nextReminderAt: new Date(now.getTime() + reminder.intervalMinutes*60000) } });
    if (!claimed.count) continue;
    const channel = await client.channels.fetch(reminder.channelId).catch(() => null);
    if (channel?.isTextBased() && "send" in channel) await channel.send({ content: "## Server bump reminder\nIt may be time to bump the server listing. Use the relevant listing bot command manually when eligible.", allowedMentions: { parse: [] } }).catch(error => logger.warn({ error, guildId: reminder.guildId }, "Bump reminder delivery failed"));
  }
}
