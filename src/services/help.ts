import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags,
  SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, StringSelectMenuBuilder,
  TextDisplayBuilder, ThumbnailBuilder
} from "discord.js";
import { config } from "../config.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";

type HelpCategory = { value: string; label: string; description: string; body: string };

const categoryIcons: Record<string, string> = { security: "shield_check", moderation: "gavel", logging: "file_text", automod: "shield_alert", greetings: "users", leveling: "trophy", music: "headset", giveaways: "gift", suggestions: "message_square", economy: "coins", ai: "brain_circuit", general: "info", prefix: "terminal", configuration: "cogs" };

const categories: HelpCategory[] = [
  { value: "security", label: "Security", description: "Protect your server with anti-raid and anti-nuke safeguards", body: "## Security\n`/safety enabled raid_threshold nuke_threshold` — Configure anti-raid and anti-nuke protection.\n\nContinue watches member joins and destructive audit-log activity, then applies the configured safeguards." },
  { value: "moderation", label: "Moderation", description: "Kick, ban, timeout, warn and manage members", body: "## Moderation\n- `/warn user [reason]` — Record a member warning.\n- `/warnings user` — Review recorded warnings.\n- `/kick user [reason]` and `/ban user [reason]` — Moderate member access.\n- `/unban user` — Remove a ban.\n- `/timeout user minutes [reason]` — Apply a timeout.\n- `/purge amount` — Bulk-delete recent messages.\n- `/lock`, `/unlock`, `/slowmode seconds` — Manage the current channel.\n\nStaff commands require the corresponding Discord permissions." },
  { value: "logging", label: "Logging", description: "Send moderation and automod events to a dedicated channel", body: "## Logging\n- `/setlogs channel` — Choose the moderation and automod log channel.\n\nThe bot records supported moderation and automod events in the configured channel." },
  { value: "automod", label: "Automod", description: "Automatically moderate spam, invites and excessive mentions", body: "## Automod\n- `/automod enabled block_invites mention_limit timeout_seconds` — Configure automod filters.\n\nChoose whether automod is enabled, whether Discord invites are blocked, and the mention-spam threshold and timeout." },
  { value: "greetings", label: "Greet & Farewell", description: "Welcome new members with a configured channel", body: "## Greet & Farewell\n- `/setwelcome channel` — Set the channel for member welcome messages.\n\nWelcome messages are sent when a member joins the server." },
  { value: "leveling", label: "Leveling", description: "Earn XP, view rank cards and browse the leaderboard", body: "## Leveling\n- `/rank [user]` — View a member's level and XP.\n- `/levels leaderboard` — View the Canvas level leaderboard.\n\nMembers earn XP through normal server activity." },
  { value: "music", label: "Music", description: "Play tracks and control playback in voice channels", body: "## Music\n- `/play query` — Play a track or search with the configured audio source.\n- `/join`, `/leave`, `/stay enabled` — Manage the voice connection.\n- `/nowplaying`, `/queue`, `/lyrics`, `/album` — Track information.\n- `/pause`, `/resume`, `/skip`, `/previous`, `/stop` — Playback controls.\n- `/volume percent`, `/seek seconds` — Adjust playback.\n- `/loop mode`, `/shuffle`, `/autoplay enabled` — Queue behavior.\n- `/remove position`, `/clearqueue` — Manage upcoming tracks.\n\nPrefix equivalents are available, for example `$play`, `$skip`, `$lyrics` and `$queue`." },
  { value: "giveaways", label: "Giveaways", description: "Create giveaways and manage winners", body: "## Giveaways\n- `/giveaway prize minutes [winners] [channel]` — Start a giveaway.\n\nMembers enter through the giveaway message. Staff can create giveaways with the required server permissions." },
  { value: "suggestions", label: "Suggestions", description: "Let members submit ideas for the community", body: "## Suggestions\n- `/suggest content` — Submit a suggestion.\n- `/setsuggestions channel` — Set the suggestions channel.\n\nMembers can submit ideas for the server through the suggestion workflow." },
  { value: "economy", label: "Economy", description: "Earn, transfer and manage server coins", body: "## Economy\n- `/balance [user]` — View wallet and bank balances.\n- `/daily` — Claim the daily reward.\n- `/work` — Earn coins from a shift.\n- `/pay user amount` — Transfer coins.\n- `/deposit amount`, `/withdraw amount` — Move coins between wallet and bank.\n- `/leaderboard` — View the coin leaderboard.\n\nBot-owner controls: `/eco give user amount [destination]`." },
  { value: "ai", label: "AI Assistant", description: "Ask Continue questions about the server and more", body: "## AI Assistant\n- `/ai prompt` — Ask the AI assistant a question.\n\nYou can also mention Continue, reply to one of its messages, or include its name in a message to start a conversation. Server-specific information can be provided through `server-info.txt`." },
  { value: "polaris", label: "Polaris SMP", description: "Polaris SMP status and community AI", body: "## Polaris SMP\n- `/server` — View the live Java server status.\n- `/ai prompt` — Ask the Polaris AI assistant.\n- Mention the bot or reply to it to chat with the server assistant." },
  { value: "general", label: "General", description: "Useful bot and server information", body: "## General\n- /help / " + config.PREFIX + "help — Open this help panel.\n- /ping / " + config.PREFIX + "ping — Check gateway and command latency.\n- /server / " + config.PREFIX + "server — View Minecraft Java server status." },
  { value: "prefix", label: "Prefix Commands", description: "Run commands with your configured message prefix", body: "## Prefix Commands\nConfigured prefix: " + config.PREFIX + "\n\n**General:** help, ping, avatar, userinfo, serverinfo, membercount, botinfo, invite, channelinfo, roleinfo, roles, emoji, timestamp, servericon, banner, botstats, rolecount.\n\n**Utilities & fun:** poll, choose, coinflip, roll, calc, reverse, upper, lower, say, remind, afk, randomcolor, hex, binary, decodebinary, quote.\n\n**Moderation:** purge, slowmode, lock, unlock, announce, nick, kick, ban, timeout, untimeout, topic, warn, warnings, unban.\n\n**Economy & leveling:** balance, daily, work, pay, deposit, withdraw, leaderboard, rank, levels, eco.\n\n**Community & setup:** ticket, suggest, giveaway, reactionrole, setlogs, setwelcome, setsuggestions, setticketcategory, setticketstaffrole, aisettings, automod, safety.\n\n**Owner:** restart, owner restart.\n\n**Music:** play, join, leave, stay, nowplaying, queue, lyrics, album, pause, resume, skip, previous, stop, volume, seek, loop, shuffle, autoplay, remove, clearqueue.\n\nExample: " + config.PREFIX + "balance or " + config.PREFIX + "play lo-fi.\n\n**New shared commands:** memberlookup, memberjoined, accountage, memberroles, memberpermissions, serverstats, serverboosts, serverage, serverowner, channelstats, rolelist, roleinfox, roleusers, emojiinfo, emojilist, guildicon, guildbanner, botlatency, uptime, botinvite, randommember, randomrole, randomchannel, randomemoji, randomquote, quoteadd, quotelist, quoteget, textstats, wordcount, charcount, readability, pollcreate, pollend, pollresults, reminderlist, remindercancel, afkset, afkclear, timestampconvert, serverfeatures, snowflakeinfo.\n\n**Additional prefix commands:** titlecase, swapcase, trim, dedupe, sortlines, reversewords, linecount, vowelcount, consonantcount, palindrome, anagram, isprime, factorial, gcd, lcm, percent, average, median, minimum, maximum, sum, randomnumber, dice, eightball, rps, password, uuid, sha256, md5, base64encode, base64decode, urlencode, urldecode, rot13, morse, unmorse, ascii, binarytohex, hextobinary, jsonpretty, jsonminify, slugify, regexescape, codepoints, bytecount, wordfrequency, initials, acronym, emojify, onlinecount, botcount, humancount, channelcount, textchannels, voicechannels, categorycount, stickerlist, stickerinfo, customemojis, boosters, boosttop, serververification, serverfeatureslist, servercreated, serverownerid, servericonurl, serverbannerurl, serverroles, serverchannels, servermembers, serverbots, serverhumans, serverboostsinfo, serverinvite, joinedat, createdat, useravatar, userbannerurl, usernickname, usercolor, userhighestrole, userrolecount, userpermissions, userboosting, userjoinedposition, userinfojson, userid, membercountbots, purgebots, purgefiles, purgeimages, purgeembeds, purgeuser, purgecontains, purgeall, clearwarns, warncount, modstats, softban, lockdown, unlockdown, hidechannel, showchannel, clonechannel, renamechannel, settopic, setnick, slowmodeoff, roleadd, roleremove, createrole, deleterole, rolecolor, rolehoist, rolementionable." },
  { value: "configuration", label: "Server Configuration", description: "Configure Continue features for your server", body: "## Server Configuration\n- `/setlogs channel` — Set the log channel.\n- `/setwelcome channel` — Set the welcome channel.\n- `/setsuggestions channel` — Set the suggestions channel.\n- `/setticketcategory category`, `/setticketstaffrole role` — Configure support tickets.\n- `/aisettings enabled [system_prompt]` — Configure the AI assistant.\n- `/automod` — Configure automatic moderation.\n- `/safety` — Configure server protection.\n- `/features list` and `/features set` — Enable or disable feature groups for this server.\n\nConfiguration commands require the relevant server permissions." }
];

function categoryMenu(guildId?: string): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId("help:category")
    .setPlaceholder("Select a category...")
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(categories.filter(category => !["polaris", "ai"].includes(category.value) || guildId === "1412296761355014156").map(category => {
      const emojiId = getApplicationEmojiId(categoryIcons[category.value] ?? "circle_help");
      return {
        label: category.label,
        description: category.description.slice(0, 100),
        value: category.value,
        ...(emojiId ? { emoji: { id: emojiId } } : {})
      };
    }));
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

function inviteRow(): ActionRowBuilder<ButtonBuilder> {
  const invite = new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setLabel("Invite")
    .setURL("https://discord.com/oauth2/authorize?client_id=" + config.DISCORD_CLIENT_ID + "&scope=bot%20applications.commands");
  return new ActionRowBuilder<ButtonBuilder>().addComponents(invite);
}

export function buildHelpPanel(avatarUrl: string, selected?: string, guildId?: string): ContainerBuilder {
  const visibleCategories = categories.filter(item => !["polaris", "ai"].includes(item.value) || guildId === "1412296761355014156");
  const category = visibleCategories.find(item => item.value === selected);
  const container = new ContainerBuilder().setAccentColor(0xe53945);
  if (!category) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
          `## ${getAppEmoji("circle_help")} Continue Help Panel\nSelect a category from the dropdown menu below to explore commands.`
        ))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarUrl))
    );
  } else {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${category.body.replace(/^(#{1,6}\s+)/, `$1${getAppEmoji(categoryIcons[category.value] ?? "circle_help")} `)}`))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarUrl))
    );
  }
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addActionRowComponents(categoryMenu(guildId));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
    "Use /help or " + config.PREFIX + "help to open this guide, or run a command directly to see its options."
  ));
  container.addActionRowComponents(inviteRow());
  return container;
}

export const HELP_COMPONENT_FLAGS = MessageFlags.IsComponentsV2;
