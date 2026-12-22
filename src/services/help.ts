import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags,
  SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, StringSelectMenuBuilder,
  TextDisplayBuilder, ThumbnailBuilder
} from "discord.js";
import { config } from "../config.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";

type HelpCategory = { value: string; label: string; description: string; body: string };

const categoryIcons: Record<string, string> = { security: "shield_check", moderation: "gavel", logging: "file_text", automod: "shield_alert", greetings: "users", leveling: "trophy", music: "headset", giveaways: "gift", suggestions: "message_square", economy: "coins", ai: "brain_circuit", general: "info", configuration: "cogs", tickets: "ticket", roleplay: "heart" };

const categories: HelpCategory[] = [
  { value: "security", label: "Security", description: "Protect your server with anti-raid and anti-nuke safeguards", body: "## Security\n`/safety-setup` — Open the anti-raid and anti-nuke controls. Use `/safety` to adjust thresholds.\n\nSolara watches member joins and destructive audit-log activity, then applies the configured safeguards." },
  { value: "moderation", label: "Moderation", description: "Kick, ban, timeout, warn and manage members", body: "## Moderation\n- `/warn user [reason]` — Record a member warning.\n- `/warnings user` — Review recorded warnings.\n- `/kick user [reason]` and `/ban user [reason]` — Moderate member access.\n- `/unban user` — Remove a ban.\n- `/timeout user minutes [reason]` — Apply a timeout.\n- `/purge amount` — Bulk-delete recent messages.\n- `/lock`, `/unlock`, `/slowmode seconds` — Manage the current channel.\n- `/voice mute`, `/voice unmute`, `/voice deafen`, `/voice undeafen` — Moderate voice state.\n- `/voice disconnect` and `/voice move` — Move or disconnect members from voice channels.\n\nStaff commands require the corresponding Discord permissions." },
  { value: "logging", label: "Logging", description: "Send moderation and automod events to a dedicated channel", body: "## Logging\n- `/logs-setup` — Choose the moderation and automod log channel.\n\nThe bot records supported moderation and automod events in the configured channel." },
  { value: "automod", label: "Automod", description: "Automatically moderate spam, invites and excessive mentions", body: "## Automod\n- `/automod-setup` — Configure automod filters.\n\nChoose whether automod is enabled, whether Discord invites are blocked, and the mention-spam threshold and timeout." },
  { value: "greetings", label: "Greet & Farewell", description: "Welcome new members with a configured channel", body: "## Greet & Farewell\n- `/welcome-setup` — Set the channel for member welcome messages.\n\nWelcome messages are sent when a member joins the server." },
  { value: "leveling", label: "Leveling", description: "Earn XP, view rank cards and browse the leaderboard", body: "## Leveling\n- `/rank [user]` — View a member's level and XP.\n- `/levels leaderboard` — View the Canvas level leaderboard.\n\nMembers earn XP through normal server activity." },
  { value: "music", label: "Music", description: "Play tracks and control playback in voice channels", body: "## Music\n- `/play query` — Play a track or search with the configured audio source.\n- `/join`, `/leave`, `/stay enabled` — Manage the voice connection.\n- `/nowplaying`, `/queue`, `/lyrics`, `/album` — Track information.\n- `/pause`, `/resume`, `/skip`, `/previous`, `/stop` — Playback controls.\n- `/volume percent`, `/seek seconds` — Adjust playback.\n- `/loop mode`, `/shuffle`, `/autoplay enabled` — Queue behavior.\n- `/remove position`, `/clearqueue` — Manage upcoming tracks.\n\nUse the slash commands above for playback control." },
  { value: "giveaways", label: "Giveaways", description: "Create giveaways and manage winners", body: "## Giveaways\n- `/giveaway prize minutes [winners] [channel]` — Start a giveaway.\n\nMembers enter through the giveaway message. Staff can create giveaways with the required server permissions." },
  { value: "suggestions", label: "Suggestions", description: "Let members submit ideas for the community", body: "## Suggestions\n- `/suggest content` — Submit a suggestion.\n- `/suggestions-setup` — Set the suggestions channel.\n\nMembers can submit ideas for the server through the suggestion workflow." },
  { value: "tickets", label: "Tickets", description: "Publish a support panel and manage private support tickets", body: "## Tickets\n- `/ticket-panel channel` — Publish a persistent ticket panel.\n- `/ticket [subject]` — Open a ticket directly.\n- **Claim** — Assign an open ticket to yourself (staff only).\n- **Close**, **Reopen**, **Delete ticket** — Manage the ticket lifecycle.\n- `/ticket-add user`, `/ticket-remove user` — Manage ticket participants.\n- `/ticket-transcript` — Generate a transcript file.\n- `/ticket-info` — View ticket metadata.\n\nOpen `/ticket-setup-panel` to choose the ticket category and support staff role. Solara needs Manage Channels, View Channel, Send Messages, Read Message History, and Attach Files permissions." },
  { value: "roleplay", label: "Roleplay", description: "Send anime GIF interactions with other members", body: "## Roleplay GIFs\n- `/kiss user`, `/hug user`, `/pat user`, `/cuddle user`\n- `/slap user`, `/lick user`, `/poke user`, `/tickle user`\n- `/deathstare user`, `/kill user`, `/blush user`, `/bored user`\n- `/cry user`, `/dance user`, `/facepalm user`, `/eat user`\n- `/happy user`, `/highfive user`, `/laugh user`, `/pout user`\n- `/smug user`, `/think user`, `/thumbsup user`, `/wave user`, `/wink user`\n\nThese commands fetch an action GIF and render it in a sunset-accented media panel." },
  { value: "automation", label: "Automation", description: "Schedule recurring posts, bump reminders and temporary voice rooms", body: "## Community Automation\n- `/j2c-setup` — Configure a voice channel that creates temporary rooms when members join. Empty rooms are automatically deleted.\n- `/autopost-setup panel` — Open the recurring-post configuration panel.
- `/autopost-setup add channel content interval` — Schedule a recurring community post.\n- `/autopost-setup list` and `/autopost-setup remove id` — Manage scheduled posts.\n- `/bumpreminder-setup` — Open the bump reminder panel.
- `/bumpreminder-setup channel interval` — Save the reminder destination and interval. Solara does not automate third-party bump commands.\n\nAutomation commands require Manage Server or Manage Channels permissions." },
  { value: "tracking", label: "Invite & Vanity Tracking", description: "Track invite attribution and assign vanity URL roles", body: "## Invite & Vanity Tracking\n- `/invites [user]` — View tracked invite joins for a member.\n- `/vanityrole-setup panel` — Open the vanity role configuration panel.
- `/vanityrole-setup set code role` — Assign a role to members joining through the configured vanity URL.\n- `/vanityrole-setup reset` — Remove the vanity role configuration.\n\nInvite attribution depends on Solara having permission to view server invites. Vanity role assignment also requires Manage Roles and a sufficiently high bot role." },
  { value: "economy", label: "Economy", description: "Earn, transfer and manage server coins", body: "## Economy\n- `/balance [user]` — View wallet and bank balances.\n- `/daily` — Claim the daily reward.\n- `/work` — Earn coins from a shift.\n- `/pay user amount` — Transfer coins.\n- `/deposit amount`, `/withdraw amount` — Move coins between wallet and bank.\n- `/leaderboard` — View the coin leaderboard.\n\nBot-owner controls: `/eco give user amount [destination]`." },
  { value: "ai", label: "AI Assistant", description: "Ask Solara questions about the server and more", body: "## AI Assistant\n- `/ai prompt` — Ask the AI assistant a question.\n\nYou can also mention Solara, reply to one of its messages, or include its name in a message to start a conversation. Server-specific information can be provided through `server-info.txt`." },
  { value: "polaris", label: "Polaris SMP", description: "Polaris SMP status and community AI", body: "## Polaris SMP\n- `/server` — View the live Java server status.\n- `/ai prompt` — Ask the Polaris AI assistant.\n- Mention the bot or reply to it to chat with the server assistant." },
  { value: "general", label: "General", description: "Useful bot and server information", body: "## General\n- `/help` — Open this help panel.\n- `/ping` — Check gateway and command latency.\n- `/server` — View Minecraft Java server status." },
  { value: "configuration", label: "Server Configuration", description: "Configure Solara features for your server", body: "## Server Configuration\n- `/logs-setup` — Set the log channel.\n- `/welcome-setup` — Set the welcome channel.\n- `/suggestions-setup` — Set the suggestions channel.\n- `/ticket-setup-panel` — Configure ticket category and staff access.\n- `/ai-setup [system_prompt]` — Open the AI assistant panel and optionally save a custom prompt.\n- `/automod-setup` — Open automatic moderation controls and thresholds.\n- `/safety-setup` — Open anti-raid and anti-nuke controls; use `/safety` for thresholds.\n- `/features list` and `/features set` — Enable or disable feature groups for this server.\n\nConfiguration commands require the relevant server permissions." }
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
  const container = new ContainerBuilder().setAccentColor(0xff8a4c);
  if (!category) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
          `## ${getAppEmoji("circle_help")} Solara Help Panel\nSelect a category from the dropdown menu below to explore commands.`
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
    "Use /help to open this guide, or run a command directly to see its options."
  ));
  container.addActionRowComponents(inviteRow());
  return container;
}

export const HELP_COMPONENT_FLAGS = MessageFlags.IsComponentsV2;
