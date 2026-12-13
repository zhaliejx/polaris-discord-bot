// © Shun - Polaris Dev All rights reserve
import {
  ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits, type Message, type TextChannel
} from "discord.js";
import { config } from "../config.js";
import { buildHelpPanel, HELP_COMPONENT_FLAGS } from "./help.js";
import { refreshMinecraftStatuses, type MinecraftStatus } from "./minecraft.js";
import { createMinecraftStatusCard } from "./cards.js";
import { handlePrefixMusicCommand } from "./music.js";
import type { Shoukaku } from "shoukaku";
import { handlePrefixParity } from "./prefix-parity.js";
import { handleExtendedPrefixCommand, extendedPrefixCommandNames } from "./extended-commands.js";
import { FEATURE_OPTIONS, featureForCommand, getDisabledFeatures, isFeatureEnabled, setFeatureEnabled } from "./guild-features.js";

const commandNames = [
  "help", "ping", "avatar", "userinfo", "serverinfo", "membercount", "botinfo", "invite",
  "poll", "choose", "coinflip", "roll", "calc", "reverse", "upper", "lower", "say",
  "purge", "slowmode", "lock", "unlock", "announce", "nick", "kick", "ban", "timeout",
  "untimeout", "channelinfo", "roleinfo", "roles", "emoji", "timestamp", "remind", "afk",
  "topic", "servericon", "banner", "botstats", "randomcolor", "hex", "binary",
  "decodebinary", "quote", "server", "rolecount",
  "warn", "unban", "warnings", "ticket", "suggest", "ai", "setlogs", "setwelcome", "setsuggestions",
  "setticketcategory", "setticketstaffrole", "aisettings", "automod", "balance", "daily", "work",
  "pay", "deposit", "withdraw", "leaderboard", "rank", "levels", "eco", "restart", "owner",
  "giveaway", "reactionrole", "safety", "features"
] as const;

function can(message: Message, permission: bigint): boolean {
  return !!message.member?.permissions.has(permission);
}
function usage(message: Message, text: string): Promise<Message> {
  return message.reply(`Usage: \`${config.PREFIX}${text}\``);
}
const prefixStatusMessages = new Map<string, Message>();

export async function updatePrefixStatusCards(status: MinecraftStatus, checkedAt: Date): Promise<void> {
  const card = await createMinecraftStatusCard(status, checkedAt);
  for (const [guildId, message] of prefixStatusMessages) {
    try { await message.edit({ components: [card.container], files: [card.attachment], attachments: [], flags: MessageFlags.IsComponentsV2 }); }
    catch { prefixStatusMessages.delete(guildId); }
  }
}

function safeText(value: string): string {
  return value.replace(/@everyone|@here/g, "@\u200beveryone");
}

export async function handlePrefixCommand(message: Message, music: Shoukaku | null): Promise<boolean> {
  if (!message.guild || message.author.bot || message.webhookId) return false;
  const prefix = config.PREFIX;
  if (!message.content.startsWith(prefix)) return false;
  const body = message.content.slice(prefix.length).trim();
  if (!body) return false;
  const tokens = body.match(/"[^"]*"|\u0027[^\u0027]*\u0027|\S+/g) ?? [];
  const [rawCommand, ...args] = tokens.map(token => token.replace(/^(["\u0027])|(["\u0027])$/g, ""));
  const command = rawCommand!.toLowerCase();
  if (command === "features") {
    if (!can(message, PermissionFlagsBits.ManageGuild)) {
      await message.reply("Manage Server permission is required to configure server features.");
      return true;
    }
    const action = (args[0] ?? "list").toLowerCase();
    if (action === "list") {
      const disabled = new Set(await getDisabledFeatures(message.guild.id));
      const lines = FEATURE_OPTIONS.map(item => `**${item.name}:** ${disabled.has(item.value) ? "Disabled" : "Enabled"}`);
      await message.reply("**Server feature status**\\n" + lines.join("\\n"));
      return true;
    }
    if (action === "set") {
      const requestedFeature = (args[1] ?? "").toLowerCase();
      const state = (args[2] ?? "").toLowerCase();
      const selected = FEATURE_OPTIONS.find(item => item.value === requestedFeature);
      if (!selected || !["on", "off", "enable", "disable", "enabled", "disabled"].includes(state)) {
        await message.reply(`Usage: \`${config.PREFIX}features set <feature> <on|off>\`\\nExample: \`${config.PREFIX}features set leveling off\`\\nFeatures: ${FEATURE_OPTIONS.map(item => item.value).join(", ")}`);
        return true;
      }
      const enabled = ["on", "enable", "enabled"].includes(state);
      await setFeatureEnabled(message.guild.id, selected.value, enabled);
      await message.reply(`**${selected.name}** has been ${enabled ? "enabled" : "disabled"} for this server.`);
      return true;
    }
    await message.reply(`Usage: \`${config.PREFIX}features list\` or \`${config.PREFIX}features set <feature> <on|off>\``);
    return true;
  }
  const feature = featureForCommand(command) ?? (extendedPrefixCommandNames.includes(command as typeof extendedPrefixCommandNames[number]) ? "utility" : null);
  if (feature && !await isFeatureEnabled(message.guild.id, feature)) { await message.reply(`The **${feature}** feature is disabled in this server.`); return true; }
  if (await handlePrefixMusicCommand(message, command, args, music)) return true;
  if (await handleExtendedPrefixCommand(message, command, args)) return true;
  if (await handlePrefixParity(message, command, args)) return true;
  if (!commandNames.includes(command as typeof commandNames[number])) return false;
  const input = args.join(" ");
  const target = message.mentions.members?.first();

  try {
    switch (command) {
      case "help": {
        await message.reply({
          components: [buildHelpPanel(message.client.user?.displayAvatarURL() ?? "")],
          flags: HELP_COMPONENT_FLAGS
        });
        return true;
      }
      case "ping":
        await message.reply(`Pong. Gateway latency: **${message.client.ws.ping} ms** · Message round-trip: **${Date.now() - message.createdTimestamp} ms**`); return true;
      case "avatar": {
        const user = message.mentions.users.first() ?? message.author;
        await message.reply({ content: user.displayAvatarURL({ size: 1024 }), allowedMentions: { parse: [] } }); return true;
      }
      case "userinfo": {
        const member = target ?? message.member!;
        const roles = member.roles.cache.filter(role => role!.id !== message.guild!.id).map(role => role.toString()).slice(0, 12);
        const embed = new EmbedBuilder().setColor(0xe53945).setTitle(member.user.tag)
          .setThumbnail(member.displayAvatarURL({ size: 256 }))
          .addFields(
            { name: "User ID", value: member.id, inline: true },
            { name: "Joined server", value: member.joinedAt ? `<t:${Math.floor(member.joinedAt.getTime() / 1000)}:R>` : "Unknown", inline: true },
            { name: "Account created", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
            { name: "Roles", value: roles.join(" ") || "None" }
          );
        await message.reply({ embeds: [embed] }); return true;
      }
      case "serverinfo": {
        const guild = message.guild;
        const embed = new EmbedBuilder().setColor(0xe53945).setTitle(guild.name).setThumbnail(guild.iconURL({ size: 256 }))
          .addFields(
            { name: "Members", value: String(guild.memberCount), inline: true },
            { name: "Channels", value: String(guild.channels.cache.size), inline: true },
            { name: "Roles", value: String(guild.roles.cache.size), inline: true },
            { name: "Created", value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`, inline: true },
            { name: "Owner", value: `<@${guild.ownerId}>`, inline: true },
            { name: "Server ID", value: guild.id, inline: true }
          );
        await message.reply({ embeds: [embed] }); return true;
      }
      case "membercount":
        await message.reply(`**${message.guild.memberCount.toLocaleString()}** members are in ${message.guild!.name}.`); return true;
      case "botinfo":
      case "botstats": {
        const client = message.client;
        await message.reply(`**Continue**\nServers: ${client.guilds.cache.size}\nUsers (cached): ${client.guilds.cache.reduce((sum, guild) => sum + guild.memberCount, 0)}\nUptime: ${Math.floor((client.uptime ?? 0) / 3600000)}h ${Math.floor(((client.uptime ?? 0) % 3600000) / 60000)}m\nNode: ${process.version}`); return true;
      }
      case "invite":
        await message.reply(`https://discord.com/oauth2/authorize?client_id=${message.client.user!.id}&permissions=8&scope=bot%20applications.commands`); return true;
      case "poll": {
        if (!input.includes("|")) { await usage(message, "poll Question | Option 1 | Option 2"); return true; }
        const [question, ...options] = input.split("|").map(item => item.trim()).filter(Boolean);
        if (!question || options.length < 2 || options.length > 10) { await usage(message, "poll Question | Option 1 | Option 2 (up to 10 options)"); return true; }
        const symbols = ["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣","8️⃣","9️⃣","🔟"];
        const poll = await (message.channel as TextChannel).send({ embeds: [new EmbedBuilder().setColor(0xe53945).setTitle("Poll").setDescription(`**${safeText(question)}**\n\n${options.map((option, i) => `${symbols[i]} ${safeText(option)}`).join("\n")}`).setFooter({ text: `Poll by ${message.author.tag}` })] });
        for (let i = 0; i < options.length; i++) await poll.react(symbols[i]!);
        return true;
      }
      case "choose":
        if (args.length < 2) { await usage(message, "choose option 1 | option 2 | option 3"); return true; }
        await message.reply(`I choose: **${safeText(args.join(" ").split("|").map(x => x.trim()).filter(Boolean)[Math.floor(Math.random() * args.join(" ").split("|").filter(Boolean).length)] ?? "No option")}**`); return true;
      case "coinflip":
        await message.reply(Math.random() < 0.5 ? "Heads." : "Tails."); return true;
      case "roll": {
        const sides = Math.max(2, Math.min(100000, Number(args[0] ?? 6) || 6));
        await message.reply(`You rolled **${Math.floor(Math.random() * sides) + 1}** (1–${sides}).`); return true;
      }
      case "calc": {
        if (!input || !/^[0-9+\-*/().%\s]+$/.test(input)) { await usage(message, "calc 12 * (4 + 2)"); return true; }
        const tokens = input.match(/\d+(?:\.\d+)?|[()+\-*/%.]/g) ?? [];
        if (tokens.join("") !== input.replace(/\s+/g, "")) { await message.reply("Invalid calculation."); return true; }
        const values: number[] = [];
        const ops: string[] = [];
        const precedence = (op: string) => op === "+" || op === "-" ? 1 : op === "*" || op === "/" || op === "%" ? 2 : 0;
        let expectNumber = true;
        for (const token of tokens) {
          if (/^\d/.test(token)) { if (!expectNumber) throw new Error("syntax"); values.push(Number(token)); expectNumber = false; }
          else if (token === "(") { ops.push(token); expectNumber = true; }
          else if (token === ")") {
            while (ops.length && ops.at(-1) !== "(") apply();
            if (ops.pop() !== "(") throw new Error("syntax");
            expectNumber = false;
          } else {
            if (expectNumber && (token === "-" || token === "+")) { values.push(0); }
            else if (expectNumber) throw new Error("syntax");
            while (ops.length && ops.at(-1) !== "(" && precedence(ops.at(-1)!) >= precedence(token)) apply();
            ops.push(token); expectNumber = true;
          }
        }
        while (ops.length) { if (ops.at(-1) === "(") throw new Error("syntax"); apply(); }
        const result = values[0];
        if (values.length !== 1 || !Number.isFinite(result)) throw new Error("syntax");
        await message.reply(`Result: **${result}**`); return true;
        function apply() {
          const op = ops.pop()!;
          const b = values.pop()!;
          const a = values.pop()!;
          values.push(op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "/" ? a / b : a % b);
        }
      }
      case "reverse": await message.reply(input.split("").reverse().join("").slice(0, 1900)); return true;
      case "upper": await message.reply(input.toLocaleUpperCase().slice(0, 1900) || "Provide text."); return true;
      case "lower": await message.reply(input.toLocaleLowerCase().slice(0, 1900) || "Provide text."); return true;
      case "say":
        if (!can(message, PermissionFlagsBits.ManageMessages)) { await message.reply("Manage Messages permission required."); return true; }
        if (!input) { await usage(message, "say message"); return true; }
        await message.delete().catch(() => undefined);
        await (message.channel as TextChannel).send({ content: safeText(input), allowedMentions: { parse: [] } }); return true;
      case "purge": {
        if (!can(message, PermissionFlagsBits.ManageMessages)) { await message.reply("Manage Messages permission required."); return true; }
        if (message.channel.type !== ChannelType.GuildText) { await message.reply("Use this in a server text channel."); return true; }
        const amount = Math.max(1, Math.min(100, Number(args[0]) || 0));
        if (!amount) { await usage(message, "purge 25"); return true; }
        const deleted = await (message.channel as TextChannel).bulkDelete(amount + 1, true);
        await (message.channel as TextChannel).send(`Deleted ${Math.max(0, deleted.size - 1)} messages.`).then(msg => setTimeout(() => msg.delete().catch(() => undefined), 5000)); return true;
      }
      case "slowmode": {
        if (!can(message, PermissionFlagsBits.ManageChannels)) { await message.reply("Manage Channels permission required."); return true; }
        if (message.channel.type !== ChannelType.GuildText) { await message.reply("Use this in a server text channel."); return true; }
        const seconds = Math.max(0, Math.min(21600, Number(args[0]) || 0));
        await (message.channel as TextChannel).setRateLimitPerUser(seconds);
        await message.reply(`Slowmode set to ${seconds}s.`); return true;
      }
      case "lock":
      case "unlock":
        if (!can(message, PermissionFlagsBits.ManageChannels)) { await message.reply("Manage Channels permission required."); return true; }
        if (message.channel.type !== ChannelType.GuildText) { await message.reply("Use this in a server text channel."); return true; }
        await (message.channel as TextChannel).permissionOverwrites.edit(message.guild!.roles.everyone, { SendMessages: command === "lock" ? false : null });
        await message.reply(`Channel ${command}ed.`); return true;
      case "announce":
        if (!can(message, PermissionFlagsBits.ManageGuild)) { await message.reply("Manage Server permission required."); return true; }
        if (!input) { await usage(message, "announce message"); return true; }
        await (message.channel as TextChannel).send({ embeds: [new EmbedBuilder().setColor(0xe53945).setTitle("Announcement").setDescription(safeText(input)).setFooter({ text: message.guild!.name })] }); return true;
      case "nick":
        if (!can(message, PermissionFlagsBits.ManageNicknames)) { await message.reply("Manage Nicknames permission required."); return true; }
        if (!target || !args.slice(1).join(" ")) { await usage(message, "nick @member new nickname"); return true; }
        await target!.setNickname(args.slice(1).join(" ").slice(0, 32));
        await message.reply(`Updated nickname for ${target}.`); return true;
      case "kick":
        if (!can(message, PermissionFlagsBits.KickMembers)) { await message.reply("Kick Members permission required."); return true; }
        if (!target) { await usage(message, "kick @member [reason]"); return true; }
        await target!.kick(args.slice(1).join(" ") || "No reason provided");
        await message.reply(`Kicked ${target!.user.tag}.`); return true;
      case "ban":
        if (!can(message, PermissionFlagsBits.BanMembers)) { await message.reply("Ban Members permission required."); return true; }
        if (!target) { await usage(message, "ban @member [reason]"); return true; }
        await target!.ban({ reason: args.slice(1).join(" ") || "No reason provided" });
        await message.reply(`Banned ${target!.user.tag}.`); return true;
      case "timeout": {
        if (!can(message, PermissionFlagsBits.ModerateMembers)) { await message.reply("Moderate Members permission required."); return true; }
        if (!target) { await usage(message, "timeout @member 10m [reason]"); return true; }
        const duration = args[1] ?? "";
        const match = /^(\d+)(s|m|h|d)$/.exec(duration);
        if (!match) { await usage(message, "timeout @member 10m [reason]"); return true; }
        const ms = Number(match![1]) * ({ s: 1000, m: 60000, h: 3600000, d: 86400000 }[match![2]!] ?? 0);
        if (ms < 1000 || ms > 28 * 86400000) { await message.reply("Timeout must be between 1 second and 28 days."); return true; }
        await target!.timeout(ms, args.slice(2).join(" ") || "No reason provided");
        await message.reply(`Timed out ${target!.user.tag}.`); return true;
      }
      case "untimeout":
        if (!can(message, PermissionFlagsBits.ModerateMembers)) { await message.reply("Moderate Members permission required."); return true; }
        if (!target) { await usage(message, "untimeout @member"); return true; }
        await target.timeout(null);
        await message.reply(`Removed timeout from ${target!.user.tag}.`); return true;
      case "channelinfo": {
        const channel = message.mentions.channels.first() ?? message.channel;
        await message.reply(`**#${"name" in channel ? channel.name : "channel"}**\nID: ${channel.id}\nType: ${channel.type}`); return true;
      }
      case "roleinfo": {
        const role = message.mentions.roles.first();
        if (!role) { await usage(message, "roleinfo @role"); return true; }
        await message.reply(`**${role!.name}**\nID: ${role!.id}\nMembers: ${role!.members.size}\nColor: ${role!.hexColor}\nPosition: ${role!.position}`); return true;
      }
      case "roles":
        await message.reply(message.guild.roles.cache.sort((a, b) => b.position - a.position).map(role => role.name).slice(0, 50).join(" · ").slice(0, 1900) || "No roles found."); return true;
      case "emoji": {
        const emoji = args[0];
        if (!emoji) { await usage(message, "emoji :name:"); return true; }
        await message.reply(`Emoji: ${emoji}`); return true;
      }
      case "timestamp": {
        const date = input ? new Date(input) : new Date();
        if (Number.isNaN(date.getTime())) { await usage(message, 'timestamp "2026-12-25 18:00"'); return true; }
        const unix = Math.floor(date.getTime() / 1000);
        await message.reply(`<t:${unix}:F> · <t:${unix}:R>\n\`<t:${unix}:F>\``); return true;
      }
      case "remind": {
        const match = /^(\d+)(s|m|h)$/.exec(args[0] ?? "");
        if (!match || !args.slice(1).join(" ")) { await usage(message, "remind 10m message"); return true; }
        const ms = Number(match[1]) * ({ s: 1000, m: 60000, h: 3600000 }[match[2]!] ?? 0);
        if (ms > 7 * 86400000) { await message.reply("Reminder must be within 7 days; reminders reset when the bot restarts."); return true; }
        await message.reply(`Reminder set for ${args[0]}.`);
        setTimeout(() => { void message.author.send(`Reminder from ${message.guild!.name}: ${args.slice(1).join(" ")}`).catch(() => undefined); }, ms).unref(); return true;
      }
      case "afk":
        await message.reply(`AFK note: ${safeText(input || "Away")}. This is a one-time notice; persistent AFK tracking is not enabled.`); return true;
      case "topic":
        if (!can(message, PermissionFlagsBits.ManageChannels)) { await message.reply("Manage Channels permission required."); return true; }
        if (message.channel.type !== ChannelType.GuildText) { await message.reply("Use this in a server text channel."); return true; }
        await (message.channel as TextChannel).setTopic(input.slice(0, 1024));
        await message.reply("Channel topic updated."); return true;
      case "servericon":
        await message.reply(message.guild.iconURL({ size: 1024 }) ?? "This server has no icon."); return true;
      case "banner":
        await message.reply(message.guild.bannerURL({ size: 1024 }) ?? "This server has no banner."); return true;
      case "randomcolor": {
        const hex = "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
        await message.reply(`Random color: **${hex}**`); return true;
      }
      case "hex":
        if (!input) { await usage(message, "hex text"); return true; }
        await message.reply(Buffer.from(input, "utf8").toString("hex").slice(0, 1800)); return true;
      case "binary":
        if (!input) { await usage(message, "binary text"); return true; }
        await message.reply(input.split("").map(char => char.charCodeAt(0).toString(2).padStart(8, "0")).join(" ").slice(0, 1800)); return true;
      case "decodebinary": {
        if (!/^[01\s]+$/.test(input) || !input.trim()) { await usage(message, "decodebinary 01001000 01101001"); return true; }
        const decoded = input.trim().split(/\s+/).map(byte => String.fromCharCode(parseInt(byte, 2))).join("");
        await message.reply(decoded.slice(0, 1800)); return true;
      }
      case "quote": {
        const quotes = ["The best way out is always through. — Robert Frost","Great things are done by a series of small things brought together. — Vincent van Gogh","It always seems impossible until it's done. — Nelson Mandela"];
        await message.reply(quotes[Math.floor(Math.random() * quotes.length)]!); return true;
      }
      case "server": {
        if (message.guild.id !== "1412296761355014156") { await message.reply("This command is only available in the Polaris SMP community."); return true; }
        const status = await refreshMinecraftStatuses();
        const card = await createMinecraftStatusCard(status, new Date());
        const statusMessage = await message.reply({ components: [card.container], files: [card.attachment], flags: MessageFlags.IsComponentsV2 });
        prefixStatusMessages.set(message.guild.id, statusMessage);
        return true;
      }
      case "rolecount":
        await message.reply(`This server has **${message.guild.roles.cache.size}** roles.`); return true;
    }
  } catch (error) {
    await message.reply("That command could not be completed. Check the bot's permissions and command arguments.").catch(() => undefined);
    return true;
  }
  return false;
}

export const prefixCommandNames = commandNames;
