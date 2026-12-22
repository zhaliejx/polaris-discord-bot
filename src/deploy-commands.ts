import {
  REST, Routes, SlashCommandBuilder, PermissionFlagsBits, ChannelType
} from "discord.js";
import { config } from "./config.js";
import { extendedSlashCommands } from "./services/extended-commands.js";
import { FEATURE_OPTIONS } from "./services/guild-features.js";

const moderation = (name: string, description: string, permission: bigint) =>
  new SlashCommandBuilder().setName(name).setDescription(description)
    .setDefaultMemberPermissions(permission)
    .addUserOption((option) => option.setName("user").setDescription("Target member").setRequired(true))
    .addStringOption((option) => option.setName("reason").setDescription("Reason for this action").setMaxLength(500));

const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Check bot latency."),
  new SlashCommandBuilder().setName("shop").setDescription("Browse the 100-item Polaris shop and manage your inventory.")
    .addSubcommand(s=>s.setName("browse").setDescription("Browse the shop catalog.")
      .addIntegerOption(o=>o.setName("page").setDescription("Catalog page (1–5)").setMinValue(1).setMaxValue(5)))
    .addSubcommand(s=>s.setName("buy").setDescription("Purchase an item.")
      .addStringOption(o=>o.setName("item").setDescription("Item name or ID from /shop browse").setRequired(true).setMaxLength(100))
      .addIntegerOption(o=>o.setName("quantity").setDescription("Quantity (1–25)").setMinValue(1).setMaxValue(25)))
    .addSubcommand(s=>s.setName("inventory").setDescription("View your purchased items."))
    .addSubcommand(s=>s.setName("use").setDescription("Consume a coin pouch or XP token.")
      .addStringOption(o=>o.setName("item").setDescription("Consumable item name or ID").setRequired(true).setMaxLength(100))),
  new SlashCommandBuilder().setName("notify").setDescription("Manage YouTube, TikTok and Twitch streamer alerts.")
    .addSubcommand(s=>s.setName("add").setDescription("Subscribe to a public streamer profile or channel URL.")
      .addStringOption(o=>o.setName("platform").setDescription("Streaming platform").setRequired(true).addChoices({name:"YouTube",value:"youtube"},{name:"TikTok",value:"tiktok"},{name:"Twitch",value:"twitch"}))
      .addStringOption(o=>o.setName("url").setDescription("Public channel/profile URL").setRequired(true).setMaxLength(500))
      .addChannelOption(o=>o.setName("channel").setDescription("Notification channel (defaults to this channel)").addChannelTypes(ChannelType.GuildText)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove a streamer subscription by ID.")
      .addStringOption(o=>o.setName("id").setDescription("Subscription ID from /notify list").setRequired(true).setMaxLength(100)))
    .addSubcommand(s=>s.setName("list").setDescription("List this server's streamer subscriptions."))
    .addSubcommand(s=>s.setName("channel").setDescription("Set the notification channel for all subscriptions.")
      .addChannelOption(o=>o.setName("channel").setDescription("Notification text channel").addChannelTypes(ChannelType.GuildText).setRequired(true))),

  ...["hug", "slap", "kiss", "kill", "pat", "lick", "poke", "tickle", "deathstare", "blush", "bored", "cry", "cuddle", "dance", "facepalm", "eat", "happy", "highfive", "laugh", "pout", "smug", "think", "thumbsup", "wave", "wink"].map((name) => new SlashCommandBuilder().setName(name).setDescription("Send a playful anime GIF.").addUserOption(o => o.setName("user").setDescription("Who is it for?").setRequired(true))),
  new SlashCommandBuilder().setName("rate").setDescription("Give someone a totally scientific rating.")
    .addUserOption(o => o.setName("user").setDescription("Who should be rated?").setRequired(true))
    .addStringOption(o => o.setName("category").setDescription("What are we rating?").setRequired(true).addChoices({name:"IQ",value:"iq"},{name:"Cuteness",value:"cuteness"},{name:"Handsome",value:"handsome"},{name:"Femboy",value:"femboy"},{name:"Rizz",value:"rizz"},{name:"Friendship",value:"friendship"},{name:"Chaos",value:"chaos"})),
  new SlashCommandBuilder().setName("help").setDescription("Show available Solara bot features."),
  new SlashCommandBuilder().setName("features").setDescription("Enable or disable bot feature groups for this server.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName("list").setDescription("Show feature status for this server."))
    .addSubcommand(s => s.setName("set").setDescription("Enable or disable a feature group.")
      .addStringOption(o => o.setName("feature").setDescription("Feature group").setRequired(true)
        .addChoices(...FEATURE_OPTIONS.map(feature => ({ name: feature.name, value: feature.value }))))
      .addBooleanOption(o => o.setName("enabled").setDescription("Whether the feature should be enabled").setRequired(true))),
  new SlashCommandBuilder().setName("suggest").setDescription("Submit a community suggestion.")
    .addStringOption((o) => o.setName("content").setDescription("Your suggestion").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder().setName("setwelcome").setDescription("Set the member welcome channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Welcome channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("setsuggestions").setDescription("Set the community suggestions channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Suggestion channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("ticket").setDescription("Open a private support ticket.")
    .addStringOption((o) => o.setName("subject").setDescription("Brief ticket subject").setMaxLength(100)),
  new SlashCommandBuilder().setName("ticket-panel").setDescription("Publish a persistent support ticket panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("channel").setDescription("Channel where the panel should be posted").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("ticket-add").setDescription("Add a member to the current support ticket.")
    .addUserOption(o => o.setName("user").setDescription("Member to add").setRequired(true)),
  new SlashCommandBuilder().setName("ticket-remove").setDescription("Remove a member from the current support ticket.")
    .addUserOption(o => o.setName("user").setDescription("Member to remove").setRequired(true)),
  new SlashCommandBuilder().setName("ticket-transcript").setDescription("Generate a transcript of the current support ticket."),
  new SlashCommandBuilder().setName("ticket-info").setDescription("View details about the current support ticket."),
  new SlashCommandBuilder().setName("join2create").setDescription("Configure temporary voice rooms.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption(o=>o.setName("channel").setDescription("Join-to-create trigger voice channel").addChannelTypes(ChannelType.GuildVoice).setRequired(true))
    .addChannelOption(o=>o.setName("category").setDescription("Optional category for created rooms").addChannelTypes(ChannelType.GuildCategory)),
  new SlashCommandBuilder().setName("autopost").setDescription("Schedule recurring community posts.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s=>s.setName("add").setDescription("Create a recurring post.")
      .addChannelOption(o=>o.setName("channel").setDescription("Destination channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o=>o.setName("content").setDescription("Message content").setMaxLength(1800).setRequired(true))
      .addIntegerOption(o=>o.setName("interval").setDescription("Minutes between posts (30–10080)").setMinValue(30).setMaxValue(10080).setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove a scheduled post.")
      .addStringOption(o=>o.setName("id").setDescription("Scheduled post ID").setRequired(true)))
    .addSubcommand(s=>s.setName("list").setDescription("List scheduled posts.")),
  new SlashCommandBuilder().setName("bumpreminder").setDescription("Configure server listing bump reminders.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o=>o.setName("channel").setDescription("Reminder channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addIntegerOption(o=>o.setName("interval").setDescription("Minutes between reminders (60–10080)").setMinValue(60).setMaxValue(10080).setRequired(true)),
  new SlashCommandBuilder().setName("vanityrole").setDescription("Configure a role for vanity URL joins.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s=>s.setName("set").setDescription("Assign a role to vanity URL joins.")
      .addStringOption(o=>o.setName("code").setDescription("Vanity invite code").setRequired(true).setMaxLength(32))
      .addRoleOption(o=>o.setName("role").setDescription("Role to assign").setRequired(true)))
    .addSubcommand(s=>s.setName("reset").setDescription("Remove vanity role configuration.")),
  new SlashCommandBuilder().setName("invites").setDescription("View tracked invite statistics.")
    .addUserOption(o=>o.setName("user").setDescription("Member to inspect")),
  new SlashCommandBuilder().setName("voice").setDescription("Moderate members in voice channels.")
    .addSubcommand(s=>s.setName("mute").setDescription("Server-mute a member.")
      .addUserOption(o=>o.setName("user").setDescription("Member to mute").setRequired(true)))
    .addSubcommand(s=>s.setName("unmute").setDescription("Remove a server mute.")
      .addUserOption(o=>o.setName("user").setDescription("Member to unmute").setRequired(true)))
    .addSubcommand(s=>s.setName("deafen").setDescription("Server-deafen a member.")
      .addUserOption(o=>o.setName("user").setDescription("Member to deafen").setRequired(true)))
    .addSubcommand(s=>s.setName("undeafen").setDescription("Remove a server deafen.")
      .addUserOption(o=>o.setName("user").setDescription("Member to undeafen").setRequired(true)))
    .addSubcommand(s=>s.setName("disconnect").setDescription("Disconnect a member from voice.")
      .addUserOption(o=>o.setName("user").setDescription("Member to disconnect").setRequired(true)))
    .addSubcommand(s=>s.setName("move").setDescription("Move a member to another voice channel.")
      .addUserOption(o=>o.setName("user").setDescription("Member to move").setRequired(true))
      .addChannelOption(o=>o.setName("channel").setDescription("Destination voice channel").addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice).setRequired(true))),
  moderation("warn", "Record a warning for a member.", PermissionFlagsBits.ModerateMembers),
  moderation("kick", "Kick a member.", PermissionFlagsBits.KickMembers),
  moderation("ban", "Ban a user.", PermissionFlagsBits.BanMembers),
  moderation("unban", "Unban a user by selecting their account.", PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout a member.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Target member").setRequired(true))
    .addIntegerOption((o) => o.setName("minutes").setDescription("Timeout duration (1–40320 minutes)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setMaxLength(500)),
  new SlashCommandBuilder().setName("setlogs").setDescription("Set the moderation and automod log channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Text channel for logs").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("setticketstaffrole").setDescription("Set the role that can view support tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addRoleOption((o) => o.setName("role").setDescription("Support staff role").setRequired(true)),
  new SlashCommandBuilder().setName("setticketcategory").setDescription("Set the category used for new tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("category").setDescription("Ticket category").addChannelTypes(ChannelType.GuildCategory).setRequired(true)),
  new SlashCommandBuilder().setName("aisettings").setDescription("Configure the Solara AI assistant.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable AI").setRequired(true))
    .addStringOption((o) => o.setName("system_prompt").setDescription("Custom system prompt").setMaxLength(3000)),
  new SlashCommandBuilder().setName("automod").setDescription("Configure the server automod filters.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable automod").setRequired(true))
    .addBooleanOption((o) => o.setName("block_invites").setDescription("Delete Discord invite links"))
    .addIntegerOption((o) => o.setName("mention_limit").setDescription("Mention spam threshold (2–20)").setMinValue(2).setMaxValue(20))
    .addIntegerOption((o) => o.setName("timeout_seconds").setDescription("Automod timeout (10–3600 seconds)").setMinValue(10).setMaxValue(3600)),
  new SlashCommandBuilder().setName("play").setDescription("Play a track or search with the configured audio source.")
    .addStringOption((o) => o.setName("query").setDescription("Track URL or search phrase").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder().setName("skip").setDescription("Skip the current track."),
  new SlashCommandBuilder().setName("warnings").setDescription("View recorded warnings for a member.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to inspect").setRequired(true)),
  new SlashCommandBuilder().setName("purge").setDescription("Delete up to 100 recent messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName("amount").setDescription("Number of messages (2–100)").setMinValue(2).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("lock").setDescription("Lock the current text channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("unlock").setDescription("Unlock the current text channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("slowmode").setDescription("Set channel slowmode.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption((o) => o.setName("seconds").setDescription("Seconds between messages (0–21600)").setMinValue(0).setMaxValue(21600).setRequired(true)),
  new SlashCommandBuilder().setName("stop").setDescription("Stop playback and leave voice."),
  new SlashCommandBuilder().setName("pause").setDescription("Pause playback."),
  new SlashCommandBuilder().setName("resume").setDescription("Resume playback."),
  new SlashCommandBuilder().setName("volume").setDescription("Set playback volume.")
    .addIntegerOption((o) => o.setName("percent").setDescription("Volume from 1 to 100").setMinValue(1).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("queue").setDescription("View the current music queue."),
  new SlashCommandBuilder().setName("nowplaying").setDescription("Show the current track and playback controls."),
  new SlashCommandBuilder().setName("lyrics").setDescription("Find lyrics for the currently playing track."),
  new SlashCommandBuilder().setName("album").setDescription("Show album and track metadata for the current song."),
  new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle the queued tracks."),
  new SlashCommandBuilder().setName("loop").setDescription("Choose how tracks repeat.")
    .addStringOption(o=>o.setName("mode").setDescription("Loop mode").setRequired(true)
      .addChoices({name:"Off",value:"off"},{name:"Current track",value:"track"},{name:"Entire queue",value:"queue"})),
  new SlashCommandBuilder().setName("autoplay").setDescription("Automatically find another track when the queue ends.")
    .addBooleanOption(o=>o.setName("enabled").setDescription("Enable or disable autoplay").setRequired(true)),
  new SlashCommandBuilder().setName("stay").setDescription("Keep Solara connected to your current voice channel 24/7.")
    .addBooleanOption(o=>o.setName("enabled").setDescription("Enable or disable 24/7 mode").setRequired(true)),
  new SlashCommandBuilder().setName("join").setDescription("Join your current voice channel."),
  new SlashCommandBuilder().setName("leave").setDescription("Stop music and leave your voice channel."),
  new SlashCommandBuilder().setName("previous").setDescription("Play the previous track again."),
  new SlashCommandBuilder().setName("seek").setDescription("Seek to a position in the current track.")
    .addIntegerOption(o=>o.setName("seconds").setDescription("Position in seconds").setMinValue(0).setRequired(true)),
  new SlashCommandBuilder().setName("clearqueue").setDescription("Clear all upcoming tracks."),
  new SlashCommandBuilder().setName("remove").setDescription("Remove a track from the queue.")
    .addIntegerOption(o=>o.setName("position").setDescription("Queue position to remove").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("balance").setDescription("View your server coin balance.")
    .addUserOption(o=>o.setName("user").setDescription("Member to inspect")),
  new SlashCommandBuilder().setName("daily").setDescription("Claim your daily coin reward."),
  new SlashCommandBuilder().setName("work").setDescription("Work a shift to earn coins."),
  new SlashCommandBuilder().setName("pay").setDescription("Transfer coins to another member.")
    .addUserOption(o=>o.setName("user").setDescription("Recipient").setRequired(true))
    .addIntegerOption(o=>o.setName("amount").setDescription("Coins to transfer").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("deposit").setDescription("Move coins into your bank.")
    .addIntegerOption(o=>o.setName("amount").setDescription("Coins to deposit").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("withdraw").setDescription("Withdraw coins from your bank.")
    .addIntegerOption(o=>o.setName("amount").setDescription("Coins to withdraw").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("leaderboard").setDescription("View the server coin leaderboard."),
  new SlashCommandBuilder().setName("rank").setDescription("View a member's level and XP.")
    .addUserOption(o=>o.setName("user").setDescription("Member to inspect")),
  new SlashCommandBuilder().setName("eco").setDescription("Owner economy controls.")
    .addSubcommand(s=>s.setName("give").setDescription("Give coins to a member.")
      .addUserOption(o=>o.setName("user").setDescription("Recipient").setRequired(true))
      .addIntegerOption(o=>o.setName("amount").setDescription("Coins to grant").setMinValue(1).setRequired(true))
      .addStringOption(o=>o.setName("destination").setDescription("Wallet or bank").addChoices({name:"Wallet",value:"wallet"},{name:"Bank",value:"bank"}))),
  new SlashCommandBuilder().setName("levels").setDescription("View and manage server levels.")
    .addSubcommand(s=>s.setName("leaderboard").setDescription("Show the level leaderboard as a Canvas image."))
    .addSubcommand(s=>s.setName("set").setDescription("Set a member's level and XP (owner only).")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addIntegerOption(o=>o.setName("level").setDescription("Level to set").setMinValue(0).setMaxValue(100000).setRequired(true))
      .addIntegerOption(o=>o.setName("xp").setDescription("XP within the level").setMinValue(0).setMaxValue(10000000)))
    .addSubcommand(s=>s.setName("give").setDescription("Grant XP to a member (owner only).")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addIntegerOption(o=>o.setName("amount").setDescription("XP to grant").setMinValue(1).setMaxValue(10000000).setRequired(true)))
    .addSubcommand(s=>s.setName("reset").setDescription("Reset a member's level and XP (owner only).")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))),
  new SlashCommandBuilder().setName("restart").setDescription("Restart Solara (bot owner only)."),
  new SlashCommandBuilder().setName("owner").setDescription("Bot owner controls.")
    .addSubcommand(s=>s.setName("restart").setDescription("Restart Solara (owner only).")),
  new SlashCommandBuilder().setName("giveaway").setDescription("Start a giveaway.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o=>o.setName("prize").setDescription("Giveaway prize").setRequired(true).setMaxLength(150))
    .addIntegerOption(o=>o.setName("minutes").setDescription("Duration in minutes").setMinValue(1).setMaxValue(10080).setRequired(true))
    .addIntegerOption(o=>o.setName("winners").setDescription("Number of winners").setMinValue(1).setMaxValue(10))
    .addChannelOption(o=>o.setName("channel").setDescription("Announcement channel").addChannelTypes(ChannelType.GuildText)),
  new SlashCommandBuilder().setName("reactionrole").setDescription("Bind an emoji reaction to a role on an existing message.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addChannelOption(o=>o.setName("channel").setDescription("Message channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o=>o.setName("message_id").setDescription("Target message ID").setRequired(true))
    .addStringOption(o=>o.setName("emoji").setDescription("Unicode or custom emoji").setRequired(true))
    .addRoleOption(o=>o.setName("role").setDescription("Role to grant").setRequired(true)),
  new SlashCommandBuilder().setName("safety").setDescription("Configure anti-raid and anti-nuke safeguards.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addBooleanOption(o=>o.setName("enabled").setDescription("Enable both protections").setRequired(true))
    .addIntegerOption(o=>o.setName("raid_threshold").setDescription("Joins within 15 seconds (3–30)").setMinValue(3).setMaxValue(30))
    .addIntegerOption(o=>o.setName("nuke_threshold").setDescription("Destructive audit events in 10 seconds (2–10)").setMinValue(2).setMaxValue(10)),
  // Random utilities stay prefix-only so they never consume Discord's global slash-command quota.
  ...extendedSlashCommands.filter(command => ![
    "textstats", "wordcount", "charcount", "readability", "snowflakeinfo",
    "memberpermissions", "randommember", "randomrole", "randomchannel",
    "randomemoji", "randomquote", "guildbanner", "serverfeatures"
  ].includes(command.name)),
].map((command) => command.toJSON());

// Keep the global command registry within Discord's 100-command limit.
// These commands remain fully available through the prefix router; this only
// removes their duplicate slash entry points. Random utilities are separately
// prefix-only in the extended command filter above.
const prefixOnlySlashCommands = new Set([
  // Music controls (all have prefix equivalents in services/music.ts).
  "play", "skip", "stop", "pause", "resume", "volume", "queue", "nowplaying",
  "lyrics", "album", "shuffle", "loop", "autoplay", "stay", "join", "leave",
  "previous", "seek", "clearqueue", "remove",
  // Economy and progression shortcuts (handled by prefix parity).
  "balance", "daily", "work", "pay", "deposit", "withdraw", "leaderboard", "rank"
]);
const slashCommandsBeforePrefixFallback = commands.length;
const deployableCommands = commands.filter(command => !prefixOnlySlashCommands.has(command.name));

const registeredNames = deployableCommands.map(command => command.name);
if (deployableCommands.length > 100) throw new Error("Discord allows at most 100 global slash commands; found " + deployableCommands.length + ".");
if (new Set(registeredNames).size !== registeredNames.length) throw new Error("Duplicate slash command names detected.");

const polarisGuildCommands = [
  new SlashCommandBuilder().setName("server").setDescription("Show Polaris SMP Java server status."),
  new SlashCommandBuilder().setName("ai").setDescription("Ask the Polaris AI assistant.")
    .addStringOption(o => o.setName("prompt").setDescription("What would you like to ask?").setRequired(true).setMaxLength(1500))
].map(command => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
const POLARIS_GUILD_ID = "1412296761355014156";

// Keep the shared command set global (maximum 100). Polaris-only commands
// are registered separately in the Polaris guild and never consume the
// shared global command quota.
await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: deployableCommands });
console.log(`Global commands deployed: ${deployableCommands.length}/100 (${slashCommandsBeforePrefixFallback - deployableCommands.length} prefix-only fallbacks).`);

// PUT replaces the guild's existing command set, which also removes any
// stale copies of the shared commands previously deployed to this guild.
await rest.put(Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, POLARIS_GUILD_ID), {
  body: polarisGuildCommands
});
console.log(`Polaris-only commands deployed: ${polarisGuildCommands.length}.`);
