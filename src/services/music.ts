import { Shoukaku, type Player } from "shoukaku";
import { PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import { config } from "../config.js";

const queues = new Map<string, Array<{ encoded: string; title: string; author: string; uri: string }>>();

export function createMusic(client: import("discord.js").Client): Shoukaku | null {
  if (!config.LAVALINK_HOST || !config.LAVALINK_PASSWORD) return null;
  const protocol = config.LAVALINK_SECURE === "true" ? "https" : "http";
  const url = `${config.LAVALINK_HOST}:${config.LAVALINK_PORT}`;
  const shoukaku = new Shoukaku(
    new (requireConnector())(client),
    [{ name: config.LAVALINK_NAME, url, auth: config.LAVALINK_PASSWORD, secure: protocol === "https" }]
  );
  shoukaku.on("error", (name, error) => console.error(`Lavalink node ${name}:`, error));
  return shoukaku;
}

// Kept as a small indirection so the Discord.js connector remains explicit.
function requireConnector(): typeof import("shoukaku").Connectors.DiscordJS {
  return (require("shoukaku") as typeof import("shoukaku")).Connectors.DiscordJS;
}

export async function handleMusic(interaction: ChatInputCommandInteraction, shoukaku: Shoukaku | null): Promise<void> {
  if (!interaction.guild || !interaction.guildId) {
    await interaction.reply({ content: "Music commands are only available in a server.", ephemeral: true });
    return;
  }
  if (!shoukaku) {
    await interaction.reply({ content: "Lavalink is not configured. Check the Lavalink environment variables.", ephemeral: true });
    return;
  }
  const guildId = interaction.guildId;
  const player = shoukaku.players.get(guildId) as Player | undefined;
  const command = interaction.commandName;

  if (command === "play") {
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const voice = member.voice.channel;
    if (!voice) { await interaction.reply({ content: "Join a voice channel first.", ephemeral: true }); return; }
    const query = interaction.options.getString("query", true).trim();
    if (/^(https?:\/\/)/i.test(query) && !/^https?:\/\/(?:soundcloud\.com|on\.soundcloud\.com)\//i.test(query)) {
      await interaction.reply({ content: "For safety and source compatibility, use a SoundCloud URL or search phrase.", ephemeral: true });
      return;
    }
    await interaction.deferReply();
    const active = player ?? await shoukaku.joinVoiceChannel({
      guildId, channelId: voice.id, shardId: interaction.guild.shardId, deaf: true
    });
    const node = active.node;
    const result = await node.rest.resolve(query.startsWith("http") ? query : `scsearch:${query}`);
    const first = result?.data?.[0];
    if (!first || !("encoded" in first)) {
      await interaction.editReply("No playable SoundCloud result was found.");
      return;
    }
    const track = first as { encoded: string; info: { title: string; author: string; uri?: string } };
    const queue = queues.get(guildId) ?? [];
    if (active.track) {
      queue.push({ encoded: track.encoded, title: track.info.title, author: track.info.author, uri: track.info.uri || "" });
      queues.set(guildId, queue);
      await interaction.editReply(`Added to queue: **${track.info.title}** — ${track.info.author}`);
    } else {
      await active.playTrack({ track: { encoded: track.encoded } });
      await interaction.editReply(`Now playing: **${track.info.title}** — ${track.info.author}`);
    }
    return;
  }

  if (!player) { await interaction.reply({ content: "Nothing is playing in this server.", ephemeral: true }); return; }
  if (command === "skip") {
    await player.stopTrack();
    await interaction.reply("Skipped the current track.");
  } else if (command === "stop") {
    queues.delete(guildId);
    await shoukaku.leaveVoiceChannel(guildId);
    await interaction.reply("Playback stopped and the bot left the voice channel.");
  } else if (command === "pause") {
    await player.setPaused(true);
    await interaction.reply("Playback paused.");
  } else if (command === "resume") {
    await player.setPaused(false);
    await interaction.reply("Playback resumed.");
  } else if (command === "volume") {
    const volume = interaction.options.getInteger("percent", true);
    await player.setGlobalVolume(volume);
    await interaction.reply(`Volume set to ${volume}%.`);
  }
}

export async function advanceQueue(guildId: string, shoukaku: Shoukaku): Promise<void> {
  const queue = queues.get(guildId);
  const next = queue?.shift();
  if (!next) { queues.delete(guildId); return; }
  const player = shoukaku.players.get(guildId);
  if (!player) { queues.delete(guildId); return; }
  if (queue?.length) queues.set(guildId, queue);
  else queues.delete(guildId);
  await player.playTrack({ track: { encoded: next.encoded } });
}
