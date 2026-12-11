import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, type ButtonInteraction, type ChatInputCommandInteraction
} from "discord.js";
import { Connectors, Shoukaku, type Player } from "shoukaku";
import { createPolarisCard } from "./cards.js";
import { polarisPanel } from "./components.js";
import { config } from "../config.js";
import { logger } from "./logger.js";

type TrackInfo = { encoded: string; title: string; author: string };
const queues = new Map<string, TrackInfo[]>();
const currentTracks = new Map<string, TrackInfo>();
const loopEnabled = new Set<string>();
const paused = new Set<string>();
const volumes = new Map<string, number>();

function controls(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("music:toggle").setLabel("Pause / Resume").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:skip").setLabel("Skip").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:vol_down").setLabel("Volume −").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:vol_up").setLabel("Volume +").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:stop").setLabel("Stop").setStyle(ButtonStyle.Danger)
  );
}
async function sendTrackCard(interaction: ChatInputCommandInteraction, track: TrackInfo, queued = false): Promise<void> {
  const card = await createPolarisCard({
    kind: "NOW_PLAYING",
    title: queued ? "Added to queue" : "Now playing",
    subtitle: track.title,
    detail: track.author
  });
  card.container.addActionRowComponents(controls());
  await interaction.editReply({ components: [card.container], files: [card.attachment], flags: card.flags });
}
export function createMusic(client: import("discord.js").Client): Shoukaku | null {
  if (!config.LAVALINK_HOST || !config.LAVALINK_PASSWORD || config.LAVALINK_PASSWORD === "change-me") return null;
  const shoukaku = new Shoukaku(new Connectors.DiscordJS(client), [{
    name: config.LAVALINK_NAME,
    url: config.LAVALINK_HOST + ":" + config.LAVALINK_PORT,
    auth: config.LAVALINK_PASSWORD,
    secure: config.LAVALINK_SECURE === "true"
  }]);
  shoukaku.on("error", (name, error) => logger.error({ node: name, error }, "Lavalink node error"));
  shoukaku.on("ready", (name) => logger.info({ node: name }, "Lavalink node ready"));
  return shoukaku;
}
async function connect(interaction: ChatInputCommandInteraction, shoukaku: Shoukaku): Promise<Player | null> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  const voice = member.voice.channel;
  if (!voice) {
    await interaction.reply({ content: "Join a voice channel first.", ephemeral: true });
    return null;
  }
  let player = shoukaku.players.get(interaction.guildId!) as Player | undefined;
  if (!player) {
    player = await shoukaku.joinVoiceChannel({
      guildId: interaction.guildId!, channelId: voice.id, shardId: interaction.guild!.shardId, deaf: true
    });
    player.on("end", () => {
      void (async () => {
        const active = currentTracks.get(interaction.guildId!);
        if (loopEnabled.has(interaction.guildId!) && active) {
          await player!.playTrack({ track: { encoded: active.encoded } });
          return;
        }
        await advanceQueue(interaction.guildId!, shoukaku);
      })().catch(error => logger.error({ error, guildId: interaction.guildId }, "Music queue advance failed"));
    });
    volumes.set(interaction.guildId!, 70);
    await player.setGlobalVolume(70);
  }
  return player;
}
export async function handleMusic(interaction: ChatInputCommandInteraction, shoukaku: Shoukaku | null): Promise<void> {
  if (!interaction.guild || !interaction.guildId) {
    await interaction.reply({ content: "Music commands are only available in a server.", ephemeral: true }); return;
  }
  if (!shoukaku) {
    await interaction.reply({ content: "Lavalink is not configured. Set LAVALINK_HOST, LAVALINK_PORT and LAVALINK_PASSWORD.", ephemeral: true }); return;
  }
  const guildId = interaction.guildId;
  const command = interaction.commandName;
  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (command === "play") {
    const active = await connect(interaction, shoukaku);
    if (!active) return;
    const query = interaction.options.getString("query", true).trim();
    if (/^https?:\/\//i.test(query) && !/^https?:\/\/(?:soundcloud\.com|on\.soundcloud\.com)\//i.test(query)) {
      await interaction.reply({ content: "Use a SoundCloud URL or search phrase. This Lavalink configuration currently uses SoundCloud search.", ephemeral: true }); return;
    }
    await interaction.deferReply();
    const resolved = await active.node.rest.resolve(query.startsWith("http") ? query : "scsearch:" + query);
    const result = resolved as unknown as { data?: Array<{ encoded?: string; info?: { title?: string; author?: string } }> } | undefined;
    const track = result?.data?.[0];
    if (!track?.encoded) { await interaction.editReply("No playable SoundCloud result was found."); return; }
    const item: TrackInfo = { encoded: track.encoded, title: track.info?.title || "Unknown title", author: track.info?.author || "Unknown artist" };
    const queue = queues.get(guildId) ?? [];
    if (active.track) {
      queue.push(item); queues.set(guildId, queue);
      await sendTrackCard(interaction, item, true);
    } else {
      currentTracks.set(guildId, item);
      await active.playTrack({ track: { encoded: item.encoded } });
      await sendTrackCard(interaction, item);
    }
    return;
  }
  if (command === "queue") {
    const queue = queues.get(guildId) ?? [];
    const current = currentTracks.get(guildId);
    const lines = ["## Music queue", current ? "**Now playing:** " + current.title + " — " + current.author : "Nothing is currently playing."];
    lines.push(...queue.slice(0, 15).map((t, i) => (i + 1) + ". " + t.title + " — " + t.author));
    if (queue.length > 15) lines.push("…and " + (queue.length - 15) + " more tracks.");
    await interaction.reply({ components: [polarisPanel(lines.join("\n"))], flags: 1 << 15, ephemeral: true }); return;
  }
  if (command === "nowplaying") {
    const current = currentTracks.get(guildId);
    if (!current) { await interaction.reply({ content: "Nothing is currently playing.", ephemeral: true }); return; }
    const card = await createPolarisCard({ kind: "NOW_PLAYING", title: "Now playing", subtitle: current.title, detail: current.author });
    card.container.addActionRowComponents(controls());
    await interaction.reply({ components: [card.container], files: [card.attachment], flags: card.flags, ephemeral: true }); return;
  }
  if (command === "shuffle") {
    const queue = queues.get(guildId) ?? [];
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j]!, queue[i]!]; }
    queues.set(guildId, queue);
    await interaction.reply({ content: "Shuffled " + queue.length + " queued tracks.", ephemeral: true }); return;
  }
  if (command === "loop") {
    if (loopEnabled.has(guildId)) loopEnabled.delete(guildId); else loopEnabled.add(guildId);
    await interaction.reply({ content: "Track loop " + (loopEnabled.has(guildId) ? "enabled." : "disabled."), ephemeral: true }); return;
  }
  if (command === "clearqueue") {
    const removed = (queues.get(guildId) ?? []).length; queues.delete(guildId);
    await interaction.reply({ content: "Cleared " + removed + " queued tracks.", ephemeral: true }); return;
  }
  if (command === "remove") {
    const position = interaction.options.getInteger("position", true);
    const queue = queues.get(guildId) ?? [];
    if (position < 1 || position > queue.length) { await interaction.reply({ content: "That queue position does not exist.", ephemeral: true }); return; }
    const [removed] = queue.splice(position - 1, 1); queues.set(guildId, queue);
    await interaction.reply({ content: "Removed " + removed!.title + " from the queue.", ephemeral: true }); return;
  }
  if (!player) { await interaction.reply({ content: "Nothing is playing in this server.", ephemeral: true }); return; }
  if (command === "skip") {
    await player.stopTrack(); await interaction.reply({ content: "Skipped the current track.", ephemeral: true });
  } else if (command === "stop") {
    queues.delete(guildId); currentTracks.delete(guildId); loopEnabled.delete(guildId); paused.delete(guildId);
    await shoukaku.leaveVoiceChannel(guildId);
    await interaction.reply({ content: "Playback stopped and Continue left the voice channel.", ephemeral: true });
  } else if (command === "pause") {
    await player.setPaused(true); paused.add(guildId); await interaction.reply({ content: "Playback paused.", ephemeral: true });
  } else if (command === "resume") {
    await player.setPaused(false); paused.delete(guildId); await interaction.reply({ content: "Playback resumed.", ephemeral: true });
  } else if (command === "volume") {
    const volume = interaction.options.getInteger("percent", true);
    await player.setGlobalVolume(volume); volumes.set(guildId, volume);
    await interaction.reply({ content: "Volume set to " + volume + "%.", ephemeral: true });
  }
}
export async function handleMusicButton(interaction: ButtonInteraction, shoukaku: Shoukaku | null): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId || !shoukaku) { await interaction.reply({ content: "Music controls are unavailable.", ephemeral: true }); return; }
  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (!player) { await interaction.reply({ content: "No active music session.", ephemeral: true }); return; }
  const id = interaction.customId;
  if (id === "music:toggle") {
    if (paused.has(guildId)) { await player.setPaused(false); paused.delete(guildId); await interaction.reply({ content: "Playback resumed.", ephemeral: true }); }
    else { await player.setPaused(true); paused.add(guildId); await interaction.reply({ content: "Playback paused.", ephemeral: true }); }
  } else if (id === "music:skip") {
    await player.stopTrack(); await interaction.reply({ content: "Skipped.", ephemeral: true });
  } else if (id === "music:stop") {
    queues.delete(guildId); currentTracks.delete(guildId); loopEnabled.delete(guildId); paused.delete(guildId);
    await shoukaku.leaveVoiceChannel(guildId); await interaction.reply({ content: "Playback stopped.", ephemeral: true });
  } else if (id === "music:vol_down" || id === "music:vol_up") {
    const volume = Math.max(0, Math.min(100, (volumes.get(guildId) ?? 70) + (id.endsWith("up") ? 10 : -10)));
    await player.setGlobalVolume(volume); volumes.set(guildId, volume);
    await interaction.reply({ content: "Volume: " + volume + "%.", ephemeral: true });
  }
}
export async function advanceQueue(guildId: string, shoukaku: Shoukaku): Promise<void> {
  const queue = queues.get(guildId);
  const next = queue?.shift();
  if (!next) { queues.delete(guildId); currentTracks.delete(guildId); return; }
  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (!player) { queues.delete(guildId); currentTracks.delete(guildId); return; }
  if (queue?.length) queues.set(guildId, queue); else queues.delete(guildId);
  currentTracks.set(guildId, next);
  await player.playTrack({ track: { encoded: next.encoded } });
}
