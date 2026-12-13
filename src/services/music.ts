import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, type ButtonInteraction, type ChatInputCommandInteraction,
  type Client, type Message
} from "discord.js";
import { Connectors, Shoukaku, type Player } from "shoukaku";
import { createPolarisCard } from "./cards.js";
import { polarisPanel } from "./components.js";
import { config } from "../config.js";
import { logger } from "./logger.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";

// Resolve dynamically so the uploaded registry is available after startup synchronization.
const icon = {
  get warning() { return getAppEmoji("alert_triangle"); },
  get headphones() { return getAppEmoji("headset"); },
  get success() { return getAppEmoji("check_circle"); },
  get queue() { return getAppEmoji("list_music"); },
  get auto() { return getAppEmoji("infinity"); },
  get loop() { return getAppEmoji("refresh_cw"); },
  get volume() { return getAppEmoji("volume2"); },
  get shuffle() { return getAppEmoji("arrow_down_up"); },
  get stop() { return getAppEmoji("stop_circle"); },
  get skip() { return getAppEmoji("skip_forward"); },
  get previous() { return getAppEmoji("skip_back"); },
  get pause() { return getAppEmoji("circle_pause"); },
  get play() { return getAppEmoji("play"); },
  get track() { return getAppEmoji("music"); }
} as const;

type TrackInfo = { encoded: string; title: string; author: string; uri?: string; duration?: number; album?: string; genre?: string; tags?: string[] };
type LoopMode = "off" | "track" | "queue";
const queues = new Map<string, TrackInfo[]>();
const currentTracks = new Map<string, TrackInfo>();
const previousTracks = new Map<string, TrackInfo>();
const loopModes = new Map<string, LoopMode>();
const autoPlay = new Set<string>();
const stay247 = new Map<string, string>();
const voiceChannels = new Map<string, string>();
const paused = new Set<string>();
const volumes = new Map<string, number>();
const autoplayHistory = new Map<string, string[]>();
const activeMusicCards = new Map<string, Message>();
const trackPositionMs = new Map<string, number>();
const trackStartedAt = new Map<string, number>();
const trackPausedAt = new Map<string, number>();

function playbackPosition(guildId: string): number {
  const base = trackPositionMs.get(guildId) ?? 0;
  const started = trackStartedAt.get(guildId);
  return base + (started && !trackPausedAt.has(guildId) ? Date.now() - started : 0);
}
function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
function pauseClock(guildId: string): void {
  if (trackPausedAt.has(guildId)) return;
  trackPositionMs.set(guildId, playbackPosition(guildId));
  trackStartedAt.delete(guildId);
  trackPausedAt.set(guildId, Date.now());
}
function resumeClock(guildId: string): void {
  if (!trackPausedAt.has(guildId)) return;
  trackPausedAt.delete(guildId);
  trackStartedAt.set(guildId, Date.now());
}
function seekClock(guildId: string, ms: number): void {
  trackPositionMs.set(guildId, ms);
  if (!trackPausedAt.has(guildId)) trackStartedAt.set(guildId, Date.now());
}

function withEmoji(button: ButtonBuilder, name: string): ButtonBuilder {
  const id = getApplicationEmojiId(name);
  if (id) button.setEmoji({ id });
  return button;
}

function controls(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    withEmoji(new ButtonBuilder().setCustomId("music:previous").setLabel("Prev").setStyle(ButtonStyle.Secondary), "skip_back"),
    withEmoji(new ButtonBuilder().setCustomId("music:toggle").setLabel("Pause").setStyle(ButtonStyle.Secondary), "circle_pause"),
    withEmoji(new ButtonBuilder().setCustomId("music:skip").setLabel("Next").setStyle(ButtonStyle.Secondary), "skip_forward"),
    withEmoji(new ButtonBuilder().setCustomId("music:vol_up").setLabel("Vol +").setStyle(ButtonStyle.Secondary), "volume2"),
    withEmoji(new ButtonBuilder().setCustomId("music:stop").setLabel("Stop").setStyle(ButtonStyle.Danger), "stop_circle")
  );
}

function loopMode(guildId: string): LoopMode { return loopModes.get(guildId) ?? "off"; }

async function updateVoiceStatus(guildId: string, status: string | null): Promise<void> {
  const channelId = voiceChannels.get(guildId) ?? stay247.get(guildId);
  if (!channelId) return;
  try {
    await fetch(`https://discord.com/api/v10/channels/${channelId}/voice-status`, {
      method: "PUT",
      headers: { Authorization: `Bot ${config.DISCORD_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    }).then(async response => {
      if (!response.ok) throw new Error(`Discord voice status API returned ${response.status}: ${await response.text()}`);
    });
  } catch (error) {
    logger.warn({ guildId, channelId, error }, "Could not update Discord voice channel status; check Set Voice Channel Status permission");
  }
}
function trackLine(track: TrackInfo, index?: number): string {
  const prefix = index === undefined ? icon.track : `**${index}.**`;
  const duration = track.duration ? ` · ${Math.floor(track.duration / 60000)}:${String(Math.floor(track.duration / 1000) % 60).padStart(2, "0")}` : "";
  return `${prefix} **${track.title}** — ${track.author}${duration}`;
}
async function buildMusicCard(track: TrackInfo | null, title = "Now playing", guildId?: string) {
  const card = await createPolarisCard({
    kind: "NOW_PLAYING",
    title,
    subtitle: track?.title ?? "Nothing is currently playing",
    detail: track ? `${track.author}${track.album ? " · " + track.album : ""}${guildId && track.duration ? " · " + formatTime(playbackPosition(guildId)) + " / " + formatTime(track.duration) : ""}` : "Use /play to start listening",
    ...(track?.duration && guildId ? { progress: playbackPosition(guildId) / track.duration } : {})
  });
  if (track) card.container.addActionRowComponents(controls());
  return card;
}
async function updateMusicCard(guildId: string, track: TrackInfo | null, title = "Now playing"): Promise<void> {
  const message = activeMusicCards.get(guildId);
  if (!message) return;
  try {
    const card = await buildMusicCard(track, title, guildId);
    await message.edit({ components: [card.container], files: [card.attachment], attachments: [] });
  } catch (error) {
    activeMusicCards.delete(guildId);
    logger.warn({ guildId, error }, "Could not update the active music card; it may have been deleted or become inaccessible");
  }
}
async function sendTrackCard(interaction: ChatInputCommandInteraction, track: TrackInfo, queued = false): Promise<void> {
  const card = await buildMusicCard(track, queued ? "Added to queue" : "Now playing", interaction.guildId ?? undefined);
  const message = await interaction.editReply({ components: [card.container], files: [card.attachment], flags: card.flags });
  if (interaction.guildId && !queued) activeMusicCards.set(interaction.guildId, message);
}
function toTrack(raw: any): TrackInfo | null {
  if (!raw?.encoded) return null;
  const info = raw.info ?? {};
  return {
    encoded: raw.encoded,
    title: String(info.title ?? "Unknown title"),
    author: String(info.author ?? "Unknown artist"),
    ...(typeof info.uri === "string" ? { uri: info.uri } : {}),
    ...(typeof info.length === "number" ? { duration: info.length } : {}),
    ...(typeof info.album === "string" && info.album.trim() ? { album: info.album.trim() } : {}),
    ...(typeof raw.pluginInfo?.album === "string" && !info.album ? { album: raw.pluginInfo.album } : {}),
    ...(typeof info.genre === "string" && info.genre.trim() ? { genre: info.genre.trim() } : {}),
    ...(Array.isArray(info.tags) ? { tags: info.tags.filter((tag: unknown): tag is string => typeof tag === "string").slice(0, 5) } : {}),
    ...(typeof raw.pluginInfo?.genre === "string" && !info.genre ? { genre: raw.pluginInfo.genre } : {})
  };
}
async function resolveTracks(player: Player, query: string): Promise<{ tracks: TrackInfo[]; playlist: boolean }> {
  const identifier = /^https?:\/\//i.test(query) ? query : config.MUSIC_SEARCH_PREFIX + ":" + query;
  const resolved = await player.node.rest.resolve(identifier) as any;
  const data = resolved?.data;
  const rawTracks = Array.isArray(data) ? data : Array.isArray(data?.tracks) ? data.tracks : [];
  const tracks = rawTracks.map(toTrack).filter((track: TrackInfo | null): track is TrackInfo => !!track);
  return { tracks, playlist: tracks.length > 1 || String(resolved?.loadType ?? "").toLowerCase().includes("playlist") };
}
async function resolveTrack(player: Player, query: string): Promise<TrackInfo | null> {
  return (await resolveTracks(player, query)).tracks[0] ?? null;
}
export function createMusic(client: Client): Shoukaku | null {
  if (!config.LAVALINK_HOST || !config.LAVALINK_PASSWORD || config.LAVALINK_PASSWORD === "change-me") return null;
  const shoukaku = new Shoukaku(new Connectors.DiscordJS(client), [{
    name: config.LAVALINK_NAME,
    url: config.LAVALINK_HOST + ":" + config.LAVALINK_PORT,
    auth: config.LAVALINK_PASSWORD,
    secure: config.LAVALINK_SECURE === "true"
  }]);
  shoukaku.on("error", (name, error) => logger.error({ node: name, error }, "Lavalink node error"));
  shoukaku.on("ready", (name) => {
    logger.info({ node: name }, "Audio node ready");
    const protocol = config.LAVALINK_SECURE === "true" ? "https" : "http";
    void fetch(`${protocol}://${config.LAVALINK_HOST}:${config.LAVALINK_PORT}/v4/info`, {
      headers: { Authorization: config.LAVALINK_PASSWORD }, signal: AbortSignal.timeout(5000)
    }).then(async response => {
      if (!response.ok) throw new Error(`Audio server info endpoint returned HTTP ${response.status}`);
      const info = await response.json() as { isNodelink?: boolean; version?: { semver?: string } };
      if (info.isNodelink) logger.info({ node: name, version: info.version?.semver ?? "unknown" }, "NodeLink server detected; Lavalink v4 compatibility active");
      else logger.info({ node: name, version: info.version?.semver ?? "unknown" }, "Lavalink-compatible audio server detected");
    }).catch(error => logger.warn({ node: name, error }, "Could not identify audio server type; standard Lavalink protocol remains in use"));
  });

  // 24/7 sessions reconnect if Discord disconnects the bot from its saved voice channel.
  client.on("voiceStateUpdate", (oldState, newState) => {
    if (newState.id !== client.user?.id || newState.channelId || !stay247.has(newState.guild.id)) return;
    const channelId = stay247.get(newState.guild.id)!;
    const guildId = newState.guild.id;
    setTimeout(() => {
      if (!stay247.has(guildId) || shoukaku.players.has(guildId)) return;
      void shoukaku.joinVoiceChannel({
        guildId, channelId, shardId: newState.guild.shardId, deaf: true
      }).then(async player => {
        voiceChannels.set(guildId, channelId);
        if (currentTracks.has(guildId)) await updateVoiceStatus(guildId, `Playing: ${currentTracks.get(guildId)!.title}`);
        else await updateVoiceStatus(guildId, "silently waiting...");
        const volume = volumes.get(guildId) ?? 70;
        return player.setGlobalVolume(volume);
      }).catch(error => logger.warn({ guildId, error }, "24/7 voice reconnect failed"));
    }, 2500).unref();
  });
  const progressTimer = setInterval(() => {
    for (const [guildId, track] of currentTracks) {
      if (!trackPausedAt.has(guildId)) void updateMusicCard(guildId, track).catch(error => logger.warn({ guildId, error }, "Music progress card refresh failed"));
    }
  }, 15_000);
  progressTimer.unref();
  return shoukaku;
}
async function connect(interaction: ChatInputCommandInteraction, shoukaku: Shoukaku): Promise<Player | null> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  const voice = member.voice.channel;
  if (!voice) {
    await interaction.reply({ content: `${icon.warning} Join a voice channel first.`, ephemeral: true });
    return null;
  }
  let player = shoukaku.players.get(interaction.guildId!) as Player | undefined;
  const existingChannel = voiceChannels.get(interaction.guildId!);
  if (player && existingChannel && existingChannel !== voice.id) {
    await interaction.reply({ content: `${icon.warning} Continue is already playing in another voice channel.`, ephemeral: true });
    return null;
  }
  if (!player) {
    player = await shoukaku.joinVoiceChannel({
      guildId: interaction.guildId!, channelId: voice.id, shardId: interaction.guild!.shardId, deaf: true
    });
    voiceChannels.set(interaction.guildId!, voice.id);
    player.on("end", () => {
      void (async () => {
        const ended = currentTracks.get(interaction.guildId!);
        if (!ended) return;
        const mode = loopMode(interaction.guildId!);
        if (mode === "track") {
          await player!.playTrack({ track: { encoded: ended.encoded } });
          return;
        }
        if (mode === "queue") { const repeatQueue = queues.get(interaction.guildId!) ?? []; repeatQueue.push(ended); queues.set(interaction.guildId!, repeatQueue); }
        await advanceQueue(interaction.guildId!, shoukaku, ended);
      })().catch(error => logger.error({ error, guildId: interaction.guildId }, "Music queue advance failed"));
    });
    player.on("closed", () => {
      if (!stay247.has(interaction.guildId!)) voiceChannels.delete(interaction.guildId!);
    });
    const volume = volumes.get(interaction.guildId!) ?? 70;
    volumes.set(interaction.guildId!, volume);
    await player.setGlobalVolume(volume);
  }
  return player;
}
async function startTrack(guildId: string, player: Player, track: TrackInfo): Promise<void> {
  const current = currentTracks.get(guildId);
  if (current) previousTracks.set(guildId, current);
  currentTracks.set(guildId, track);
  if (autoPlay.has(guildId)) void fillAutoplayQueue(guildId, player, track).catch(error => logger.warn({ guildId, error }, "Autoplay prefetch failed"));
  trackPositionMs.set(guildId, 0);
  trackStartedAt.set(guildId, Date.now());
  trackPausedAt.delete(guildId);
  await player.playTrack({ track: { encoded: track.encoded } });
  await updateVoiceStatus(guildId, `Playing: ${track.title}`);
  await updateMusicCard(guildId, track);
}
function normalizeArtist(value: string): string {
  return value.toLocaleLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
}
async function searchAutoplay(player: Player, query: string): Promise<TrackInfo[]> {
  try {
    const resolved = await player.node.rest.resolve(config.MUSIC_SEARCH_PREFIX + ":" + query) as any;
    const data = resolved?.data;
    const rawTracks = (Array.isArray(data) ? data : data?.tracks) ?? [];
    return rawTracks.map(toTrack).filter((track: TrackInfo | null): track is TrackInfo => !!track);
  } catch (error) {
    logger.warn({ query, error }, "Autoplay recommendation search failed");
    return [];
  }
}
const autoplayFillLocks = new Map<string, Promise<number>>();
async function fillAutoplayQueue(guildId: string, player: Player, seed: TrackInfo, target = 20): Promise<number> {
  if (!autoPlay.has(guildId)) return 0;
  const running = autoplayFillLocks.get(guildId);
  if (running) return running;
  const task = (async () => {
    const queue = queues.get(guildId) ?? [];
    const current = currentTracks.get(guildId);
    const excluded = new Set([seed.encoded, ...(current ? [current.encoded] : []), ...queue.map(track => track.encoded), ...(autoplayHistory.get(guildId) ?? [])]);
    const queries = [seed.author ? `${seed.author} songs` : "", `${seed.author} ${seed.title} similar songs`, `${seed.title} ${seed.author} radio`].filter(Boolean);
    const batches = await Promise.all(queries.map(query => searchAutoplay(player, query)));
    const candidates = new Map<string, TrackInfo>();
    for (const batch of batches) for (const track of batch) if (!excluded.has(track.encoded)) candidates.set(track.encoded, track);
    const artistKey = normalizeArtist(seed.author);
    const ranked = [...candidates.values()].sort((a, b) => Number(normalizeArtist(b.author) === artistKey) - Number(normalizeArtist(a.author) === artistKey));
    const additions = ranked.slice(0, Math.max(0, target - queue.length));
    if (additions.length && autoPlay.has(guildId)) {
      queue.push(...additions);
      queues.set(guildId, queue);
      logger.info({ guildId, added: additions.length, seed: seed.title }, "Autoplay recommendation buffer filled");
    }
    return additions.length;
  })().finally(() => autoplayFillLocks.delete(guildId));
  autoplayFillLocks.set(guildId, task);
  return task;
}
async function findAutoplayTrack(guildId: string, player: Player, previous: TrackInfo): Promise<{ track: TrackInfo; reason: string } | null> {
  const history = autoplayHistory.get(guildId) ?? [];
  const excluded = new Set([previous.encoded, ...history]);
  const artistKey = normalizeArtist(previous.author);

  // Priority 1: only accept search results whose artist matches the finished track.
  const artistQueries = [previous.author, `${previous.author} songs`];
  for (const query of artistQueries) {
    const results = await searchAutoplay(player, query);
    const sameArtist = results.find(track =>
      !excluded.has(track.encoded) && normalizeArtist(track.author) === artistKey
    );
    if (sameArtist) return { track: sameArtist, reason: "same artist" };
  }

  // Priority 2: use explicit genre metadata when the Lavalink source provides it.
  const genre = previous.genre ?? previous.tags?.[0];
  if (genre) {
    const genreQueries = [genre, `${genre} music`];
    for (const query of genreQueries) {
      const results = await searchAutoplay(player, query);
      const sameGenre = results.find(track =>
        !excluded.has(track.encoded) &&
        (track.genre ? normalizeArtist(track.genre) === normalizeArtist(genre) :
          track.tags?.some(tag => normalizeArtist(tag) === normalizeArtist(genre)) === true)
      );
      if (sameGenre) return { track: sameGenre, reason: `same genre: ${genre}` };
      // If search metadata does not expose genre labels, use the genre-scoped search result.
      const genreSearchFallback = results.find(track => !excluded.has(track.encoded));
      if (genreSearchFallback) return { track: genreSearchFallback, reason: `genre search: ${genre}` };
    }
  }

  // Last-resort fallback: ask the configured audio source for tracks around the same artist/title context.
  // This keeps autoplay running when the source does not expose genre metadata.
  const fallback = await searchAutoplay(player, `${previous.author} ${previous.title} similar tracks`);
  const candidate = fallback.find(track => !excluded.has(track.encoded));
  return candidate ? { track: candidate, reason: "related search fallback" } : null;
}
async function lookupLyrics(track: TrackInfo): Promise<string | null> {
  const params = new URLSearchParams({ track_name: track.title, artist_name: track.author });
  const response = await fetch(`https://lrclib.net/api/search?${params.toString()}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  const results = await response.json() as Array<{ plainLyrics?: string; syncedLyrics?: string; albumName?: string }>;
  const match = results.find(item => item.plainLyrics || item.syncedLyrics);
  if (!match) return null;
  const lyrics = match.plainLyrics || match.syncedLyrics?.replace(/^\[[^\]]+\]\s*/gm, "");
  return lyrics?.trim().slice(0, 7000) || null;
}

export async function handleMusic(interaction: ChatInputCommandInteraction, shoukaku: Shoukaku | null): Promise<void> {
  if (!interaction.guild || !interaction.guildId) {
    await interaction.reply({ content: `${icon.warning} Music commands are only available in a server.`, ephemeral: true }); return;
  }
  if (!shoukaku) {
    await interaction.reply({ content: `${icon.warning} Lavalink is not configured. Set LAVALINK_HOST, LAVALINK_PORT and LAVALINK_PASSWORD.`, ephemeral: true }); return;
  }
  const guildId = interaction.guildId;
  const command = interaction.commandName;

  if (command === "stay" && !interaction.options.getBoolean("enabled", true)) {
    stay247.delete(guildId);
    await updateVoiceStatus(guildId, null);
    await interaction.reply({ content: `${icon.success} **24/7 mode disabled.** Use /leave whenever you want me to disconnect.` });
    return;
  }
  if (command === "play" || command === "join" || command === "stay") {
    const active = await connect(interaction, shoukaku);
    if (!active) return;
    if (command === "join") { await interaction.reply({ content: `${icon.headphones} Joined your voice channel. Ready when you are!` }); return; }
    if (command === "stay") {
      stay247.set(guildId, voiceChannels.get(guildId)!);
      if (!currentTracks.has(guildId)) await updateVoiceStatus(guildId, "silently waiting...");
      await interaction.reply({ content: `${icon.success} **24/7 mode enabled.** I’ll stay in this voice channel while the bot is online.` });
      return;
    }
    const query = interaction.options.getString("query", true).trim();
    await interaction.deferReply();
    const result = await resolveTracks(active, query);
    if (!result.tracks.length) { await interaction.editReply(`${icon.warning} No playable result was found. Check the configured search prefix and enabled audio sources.`); return; }
    const [first, ...remaining] = result.tracks;
    if (currentTracks.has(guildId)) {
      const queue = queues.get(guildId) ?? [];
      queue.push(...result.tracks); queues.set(guildId, queue);
      await interaction.editReply(`${icon.success} Added **${result.tracks.length}** track${result.tracks.length === 1 ? "" : "s"}${result.playlist ? " from the playlist" : ""} to the queue.`);
    } else {
      await startTrack(guildId, active, first!);
      if (remaining.length) queues.set(guildId, [...remaining, ...(queues.get(guildId) ?? [])]);
      await sendTrackCard(interaction, first!);
      if (remaining.length) await interaction.followUp({ content: `${icon.success} Loaded **${result.tracks.length}** playlist tracks; **${remaining.length}** queued after the current track.` });
    }
    return;
  }

  if (command === "autoplay") {
    const enabled = interaction.options.getBoolean("enabled", true);
    if (enabled) {
      autoPlay.add(guildId);
      const current = currentTracks.get(guildId);
      const player = shoukaku.players.get(guildId) as Player | undefined;
      if (current && player) {
        await interaction.deferReply();
        const added = await fillAutoplayQueue(guildId, player, current);
        await interaction.editReply(`${icon.auto} Autoplay enabled. Prepared **${added}** recommendations; I’ll keep the 20-track buffer topped up.`);
      } else await interaction.reply({ content: `${icon.auto} Autoplay enabled. I’ll prepare 20 related tracks as soon as playback starts.` });
    } else {
      autoPlay.delete(guildId);
      await interaction.reply({ content: `${icon.stop} Autoplay disabled. Existing queued tracks will still play.` });
    }
    return;
  }
  if (command === "queue") {
    const queue = queues.get(guildId) ?? [];
    const current = currentTracks.get(guildId);
    const lines = [`## ${icon.queue} Music queue`, current ? `**Now playing:** ${trackLine(current)}` : "Nothing is currently playing.", ...queue.slice(0, 15).map((track, i) => trackLine(track, i + 1))];
    if (queue.length > 15) lines.push(`…and ${queue.length - 15} more tracks.`);
    lines.push(`\n${icon.auto} Autoplay: **${autoPlay.has(guildId) ? "On" : "Off"}** · ${icon.loop} Loop: **${loopMode(guildId)}** · ${icon.volume} Volume: **${volumes.get(guildId) ?? 70}%**`);
    await interaction.reply({ components: [polarisPanel(lines.join("\n"))], flags: 1 << 15 }); return;
  }
  if (command === "nowplaying") {
    const current = currentTracks.get(guildId);
    if (!current) { await interaction.reply({ content: `${icon.warning} Nothing is currently playing.`, ephemeral: true }); return; }
    const card = await createPolarisCard({ kind: "NOW_PLAYING", title: "Now playing", subtitle: current.title, detail: `${current.author}${current.album ? " · " + current.album : ""} · ${formatTime(playbackPosition(guildId))} / ${formatTime(current.duration ?? 0)}`, ...(current.duration ? { progress: playbackPosition(guildId) / current.duration } : {}) });
    card.container.addActionRowComponents(controls());
    await interaction.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
    const message = await interaction.fetchReply();
    activeMusicCards.set(guildId, message); return;
  }
  if (command === "lyrics") {
    const track = currentTracks.get(guildId);
    if (!track) { await interaction.reply({ content: `${icon.warning} Nothing is currently playing.`, ephemeral: true }); return; }
    await interaction.deferReply();
    try {
      const lyrics = await lookupLyrics(track);
      if (!lyrics) { await interaction.editReply("No lyrics were found for the current track."); return; }
      const chunks = lyrics.match(/[\s\S]{1,1800}/g) ?? [];
      await interaction.editReply(`**Lyrics — ${track.title}**\n${chunks[0]}`);
      for (const chunk of chunks.slice(1)) await interaction.followUp({ content: chunk });
    } catch (error) {
      logger.warn({ error, title: track.title }, "Lyrics lookup failed");
      await interaction.editReply("Lyrics lookup is temporarily unavailable.");
    }
    return;
  }
  if (command === "album") {
    const track = currentTracks.get(guildId);
    if (!track) { await interaction.reply({ content: `${icon.warning} Nothing is currently playing.`, ephemeral: true }); return; }
    await interaction.reply({ content: `**${track.title}**\nArtist: **${track.author}**\nAlbum: **${track.album ?? "Album metadata unavailable from the audio source"}**\nDuration: **${formatTime(track.duration ?? 0)}**` });
    return;
  }

  if (command === "shuffle") {
    const queue = queues.get(guildId) ?? [];
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j]!, queue[i]!]; }
    queues.set(guildId, queue);
    await interaction.reply({ content: `${icon.shuffle} Shuffled **${queue.length}** queued tracks.` }); return;
  }
  if (command === "loop") {
    const mode = interaction.options.getString("mode", true) as LoopMode;
    loopModes.set(guildId, mode);
    await interaction.reply({ content: `${icon.loop} Loop mode set to **${mode}**.` }); return;
  }
  if (command === "clearqueue") {
    const removed = (queues.get(guildId) ?? []).length; queues.delete(guildId);
    await interaction.reply({ content: `${icon.success} Cleared **${removed}** queued tracks.` }); return;
  }
  if (command === "remove") {
    const position = interaction.options.getInteger("position", true);
    const queue = queues.get(guildId) ?? [];
    if (position < 1 || position > queue.length) { await interaction.reply({ content: `${icon.warning} That queue position does not exist.`, ephemeral: true }); return; }
    const [removed] = queue.splice(position - 1, 1); queues.set(guildId, queue);
    await interaction.reply({ content: `${icon.success} Removed **${removed!.title}** from the queue.` }); return;
  }

  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (command === "leave" || command === "stop") {
    queues.delete(guildId); currentTracks.delete(guildId); previousTracks.delete(guildId); autoplayHistory.delete(guildId); trackPositionMs.delete(guildId); trackStartedAt.delete(guildId); trackPausedAt.delete(guildId);
    await updateMusicCard(guildId, null, "Playback stopped"); activeMusicCards.delete(guildId);
    loopModes.delete(guildId); autoPlay.delete(guildId); paused.delete(guildId);
    if (command === "stop" && stay247.has(guildId) && player) {
      await player.stopTrack();
      await updateVoiceStatus(guildId, "silently waiting...");
      await interaction.reply({ content: `${icon.stop} Playback stopped. 24/7 mode keeps Continue connected.` });
      return;
    }
    stay247.delete(guildId);
    await updateVoiceStatus(guildId, null);
    if (player) await shoukaku.leaveVoiceChannel(guildId);
    voiceChannels.delete(guildId);
    await interaction.reply({ content: `${icon.stop} Playback stopped. Continue left the voice channel and cleared the session.` }); return;
  }
  if (!player) { await interaction.reply({ content: `${icon.warning} Nothing is playing. Use the /play command first.`, ephemeral: true }); return; }
  if (command === "skip") {
    await player.stopTrack(); await interaction.reply({ content: `${icon.skip} Skipped the current track.` });
  } else if (command === "previous") {
    const previous = previousTracks.get(guildId);
    if (!previous) { await interaction.reply({ content: `${icon.warning} There is no previous track in this session.`, ephemeral: true }); return; }
    const current = currentTracks.get(guildId);
    if (current) queues.set(guildId, [current, ...(queues.get(guildId) ?? [])]);
    await startTrack(guildId, player, previous);
    await interaction.reply({ content: `${icon.previous} Playing **${previous.title}** again.` });
  } else if (command === "pause") {
    await player.setPaused(true); pauseClock(guildId); paused.add(guildId); await updateMusicCard(guildId, currentTracks.get(guildId) ?? null, "Paused"); await interaction.reply({ content: `${icon.pause} Playback paused.` });
  } else if (command === "resume") {
    await player.setPaused(false); resumeClock(guildId); paused.delete(guildId); await updateMusicCard(guildId, currentTracks.get(guildId) ?? null); await interaction.reply({ content: `${icon.play} Playback resumed.` });
  } else if (command === "volume") {
    const volume = interaction.options.getInteger("percent", true);
    await player.setGlobalVolume(volume); volumes.set(guildId, volume);
    await interaction.reply({ content: `${icon.volume} Volume set to **${volume}%**.` });
  } else if (command === "seek") {
    const seconds = interaction.options.getInteger("seconds", true);
    await player.seekTo(seconds * 1000); seekClock(guildId, seconds * 1000); await updateMusicCard(guildId, currentTracks.get(guildId) ?? null);
    await interaction.reply({ content: `${getAppEmoji("fast_forward")} Seeked to **${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}**.` });
  }
}
export async function handleMusicButton(interaction: ButtonInteraction, shoukaku: Shoukaku | null): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId || !shoukaku) { await interaction.reply({ content: `${icon.warning} Music controls are unavailable.`, ephemeral: true }); return; }
  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (!player) { await interaction.reply({ content: `${icon.warning} No active music session.`, ephemeral: true }); return; }
  const id = interaction.customId;
  if (id === "music:toggle") {
    if (paused.has(guildId)) { await player.setPaused(false); resumeClock(guildId); paused.delete(guildId); await updateMusicCard(guildId, currentTracks.get(guildId) ?? null); await interaction.reply({ content: `${icon.play} Playback resumed.` }); }
    else { await player.setPaused(true); pauseClock(guildId); paused.add(guildId); await updateMusicCard(guildId, currentTracks.get(guildId) ?? null, "Paused"); await interaction.reply({ content: `${icon.pause} Playback paused.` }); }
  } else if (id === "music:skip") {
    await player.stopTrack(); await interaction.reply({ content: `${icon.skip} Skipped.` });
  } else if (id === "music:previous") {
    const previous = previousTracks.get(guildId);
    if (!previous) { await interaction.reply({ content: `${icon.warning} No previous track saved.`, ephemeral: true }); return; }
    await startTrack(guildId, player, previous);
    await interaction.reply({ content: `${icon.previous} Replaying **${previous.title}**.` });
  } else if (id === "music:stop") {
    queues.delete(guildId); currentTracks.delete(guildId); loopModes.delete(guildId); autoPlay.delete(guildId); paused.delete(guildId); trackPositionMs.delete(guildId); trackStartedAt.delete(guildId); trackPausedAt.delete(guildId);
    await updateMusicCard(guildId, null, "Playback stopped"); activeMusicCards.delete(guildId);
    if (stay247.has(guildId)) { await player.stopTrack(); await updateVoiceStatus(guildId, "silently waiting..."); await interaction.reply({ content: `${icon.stop} Playback stopped. 24/7 mode keeps me connected.` }); }
    else { stay247.delete(guildId); await updateVoiceStatus(guildId, null); await shoukaku.leaveVoiceChannel(guildId); voiceChannels.delete(guildId); await interaction.reply({ content: `${icon.stop} Playback stopped and I left voice.` }); }
  } else if (id === "music:vol_down" || id === "music:vol_up") {
    const volume = Math.max(0, Math.min(100, (volumes.get(guildId) ?? 70) + (id.endsWith("up") ? 10 : -10)));
    await player.setGlobalVolume(volume); volumes.set(guildId, volume);
    await interaction.reply({ content: `${icon.volume} Volume: **${volume}%**.` });
  }
}
export async function advanceQueue(guildId: string, shoukaku: Shoukaku, ended?: TrackInfo): Promise<void> {
  const queue = queues.get(guildId);
  const next = queue?.shift();
  const player = shoukaku.players.get(guildId) as Player | undefined;
  if (!player) { queues.delete(guildId); currentTracks.delete(guildId); return; }
  if (queue?.length) queues.set(guildId, queue); else queues.delete(guildId);
  if (next) { await startTrack(guildId, player, next); return; }
  if (autoPlay.has(guildId) && ended) {
    const recommendation = await findAutoplayTrack(guildId, player, ended);
    if (recommendation) {
      const history = autoplayHistory.get(guildId) ?? [];
      history.push(ended.encoded);
      autoplayHistory.set(guildId, history.slice(-20));
      await startTrack(guildId, player, recommendation.track);
      logger.info({ guildId, title: recommendation.track.title, author: recommendation.track.author, reason: recommendation.reason }, "Autoplay selected next track");
      return;
    }
    logger.warn({ guildId }, "Autoplay could not find a related track");
  }
  currentTracks.delete(guildId);
  trackPositionMs.delete(guildId); trackStartedAt.delete(guildId); trackPausedAt.delete(guildId);
  await updateMusicCard(guildId, null, "Queue finished");
  if (stay247.has(guildId)) await updateVoiceStatus(guildId, "silently waiting...");
  else await updateVoiceStatus(guildId, null);
  if (!stay247.has(guildId)) {
    // Keep 24/7 sessions connected; otherwise idle sessions are left connected for a short grace period.
    logger.info({ guildId }, "Music queue finished");
  }
}


export async function handlePrefixMusicCommand(message: Message, command: string, args: string[], shoukaku: Shoukaku | null): Promise<boolean> {
  const guild = message.guild;
  if (!guild) return false;
  const guildId = guild.id;
  if (!["play","join","stay","skip","stop","leave","pause","resume","volume","queue","nowplaying","shuffle","loop","autoplay","previous","seek","clearqueue","remove","lyrics","album"].includes(command)) return false;
  if (!message.member) return true;
  if (!shoukaku) { await message.reply("Music is unavailable: Lavalink is not configured."); return true; }
  const activeShoukaku = shoukaku;
  const playerForGuild = () => activeShoukaku.players.get(guildId) as Player | undefined;

  const connectFromMessage = async (): Promise<Player | null> => {
    const member = await guild.members.fetch(message.author.id);
    const voice = member.voice.channel;
    if (!voice) { await message.reply("Join a voice channel first."); return null; }
    let player = playerForGuild();
    const existingChannel = voiceChannels.get(guildId);
    if (player && existingChannel && existingChannel !== voice.id) {
      await message.reply("Continue is already active in another voice channel."); return null;
    }
    if (!player) {
      const joined = await activeShoukaku.joinVoiceChannel({ guildId, channelId: voice.id, shardId: guild.shardId, deaf: true });
      player = joined;
      voiceChannels.set(guildId, voice.id);
      joined.on("end", () => {
        const ended = currentTracks.get(guildId);
        void advanceQueue(guildId, activeShoukaku, ended).catch(error => logger.error({ guildId, error }, "Prefix music queue advance failed"));
      });
      joined.on("closed", () => { if (!stay247.has(guildId)) voiceChannels.delete(guildId); });
      await joined.setGlobalVolume(volumes.get(guildId) ?? 70);
    }
    return player ?? null;
  };

  if (command === "play" || command === "join" || command === "stay") {
    const player = await connectFromMessage();
    if (!player) return true;
    if (command === "join") { await message.reply("Joined your voice channel."); return true; }
    if (command === "stay") {
      if (args[0]?.toLowerCase() === "off") {
        stay247.delete(guildId);
        await updateVoiceStatus(guildId, null);
        await message.reply("24/7 voice mode disabled.");
        return true;
      }
      const channelId = voiceChannels.get(guildId);
      if (channelId) stay247.set(guildId, channelId);
      await message.reply("24/7 voice mode enabled. Use $stay off to disable it.");
      return true;
    }
    const query = args.join(" ").trim();
    if (!query) { await message.reply(`Usage: ${config.PREFIX}play <audio URL or search>`); return true; }
    const result = await resolveTracks(player, query);
    if (!result.tracks.length) { await message.reply("No playable result was found. Check the configured search prefix and enabled sources."); return true; }
    const [first, ...remaining] = result.tracks;
    if (currentTracks.has(guildId)) {
      const queue = queues.get(guildId) ?? [];
      queue.push(...result.tracks); queues.set(guildId, queue);
      await message.reply(`Added **${result.tracks.length}** track${result.tracks.length === 1 ? "" : "s"}${result.playlist ? " from the playlist" : ""} to the queue.`);
    } else {
      await startTrack(guildId, player, first!);
      if (remaining.length) queues.set(guildId, [...remaining, ...(queues.get(guildId) ?? [])]);
      const card = await buildMusicCard(first!, "Now playing", guildId);
      const sent = await message.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
      activeMusicCards.set(guildId, sent);
      if (remaining.length) await message.reply(`Loaded **${result.tracks.length}** playlist tracks; **${remaining.length}** queued.`);
    }
    return true;
  }

  if (command === "queue") {
    const current = currentTracks.get(guildId);
    const queue = queues.get(guildId) ?? [];
    const lines = [current ? `Now playing: ${trackLine(current)}` : "Nothing is playing.", ...queue.slice(0, 15).map((track, i) => trackLine(track, i + 1))];
    await message.reply(lines.join("\\n").slice(0, 1900) || "The queue is empty.");
    return true;
  }
  if (command === "nowplaying") {
    const current = currentTracks.get(guildId);
    if (!current) { await message.reply("Nothing is currently playing."); return true; }
    const card = await buildMusicCard(current, "Now playing", guildId);
    const sent = await message.reply({ components: [card.container], files: [card.attachment], flags: card.flags });
    activeMusicCards.set(guildId, sent);
    return true;
  }
  if (command === "album" || command === "lyrics") {
    const current = currentTracks.get(guildId);
    if (!current) { await message.reply("Nothing is currently playing."); return true; }
    if (command === "album") {
      await message.reply(`**${current.title}**\\nArtist: ${current.author}\\nAlbum: ${current.album ?? "Album metadata unavailable"}\\nDuration: ${formatTime(current.duration ?? 0)}`);
      return true;
    }
    try {
      const lyrics = await lookupLyrics(current);
      if (!lyrics) { await message.reply("No lyrics were found for this track."); return true; }
      const chunks = lyrics.match(/[\\s\\S]{1,1800}/g) ?? [];
      await message.reply(`**Lyrics — ${current.title}**\\n${chunks[0]}`);
      for (const chunk of chunks.slice(1)) await message.reply(chunk);
    } catch (error) {
      logger.warn({ error, title: current.title }, "Prefix lyrics lookup failed");
      await message.reply("Lyrics lookup is temporarily unavailable.");
    }
    return true;
  }

  const player = playerForGuild();
  if (command === "leave" || command === "stop") {
    queues.delete(guildId); currentTracks.delete(guildId); previousTracks.delete(guildId);
    trackPositionMs.delete(guildId); trackStartedAt.delete(guildId); trackPausedAt.delete(guildId);
    loopModes.delete(guildId); autoPlay.delete(guildId); paused.delete(guildId);
    await updateMusicCard(guildId, null, "Playback stopped"); activeMusicCards.delete(guildId);
    if (command === "stop" && stay247.has(guildId) && player) {
      await player.stopTrack();
      await updateVoiceStatus(guildId, "silently waiting...");
      await message.reply("Playback stopped; 24/7 mode remains connected.");
    } else {
      stay247.delete(guildId); await updateVoiceStatus(guildId, null);
      if (player) await activeShoukaku.leaveVoiceChannel(guildId);
      voiceChannels.delete(guildId);
      await message.reply("Playback stopped and voice session cleared.");
    }
    return true;
  }
  if (command === "autoplay") {
    const enabled = args[0]?.toLowerCase() !== "off";
    if (enabled) {
      autoPlay.add(guildId);
      const current = currentTracks.get(guildId);
      const player = playerForGuild();
      const added = current && player ? await fillAutoplayQueue(guildId, player, current) : 0;
      await message.reply(`Autoplay enabled. ${current ? `Prepared ${added} recommendations; the 20-track buffer will replenish automatically.` : "I’ll prepare 20 related tracks when playback starts."}`);
    } else {
      autoPlay.delete(guildId);
      await message.reply("Autoplay disabled. Existing queued tracks will still play.");
    }
    return true;
  }
  if (command === "loop") {
    const mode = (args[0] ?? "off").toLowerCase();
    if (!["off","track","queue"].includes(mode)) { await message.reply("Usage: $loop off|track|queue"); return true; }
    loopModes.set(guildId, mode as LoopMode);
    await message.reply(`Loop mode: **${mode}**`);
    return true;
  }
  if (command === "shuffle") {
    const queue = queues.get(guildId) ?? [];
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j]!, queue[i]!]; }
    queues.set(guildId, queue);
    await message.reply(`Shuffled ${queue.length} queued tracks.`);
    return true;
  }
  if (command === "clearqueue") {
    const count = (queues.get(guildId) ?? []).length; queues.delete(guildId);
    await message.reply(`Removed ${count} queued tracks.`);
    return true;
  }
  if (command === "remove") {
    const position = Number(args[0]);
    const queue = queues.get(guildId) ?? [];
    if (!Number.isInteger(position) || position < 1 || position > queue.length) { await message.reply("Usage: $remove <queue position>"); return true; }
    const removed = queue.splice(position - 1, 1)[0]!;
    queues.set(guildId, queue);
    await message.reply(`Removed **${removed.title}**.`);
    return true;
  }
  if (command === "skip") {
    if (!player) { await message.reply("Nothing is playing."); return true; }
    await player.stopTrack(); await message.reply("Skipped the current track."); return true;
  }
  if (command === "previous") {
    if (!player) { await message.reply("Nothing is playing."); return true; }
    const previous = previousTracks.get(guildId);
    if (!previous) { await message.reply("No previous track is saved."); return true; }
    const current = currentTracks.get(guildId);
    if (current) queues.set(guildId, [current, ...(queues.get(guildId) ?? [])]);
    await startTrack(guildId, player, previous);
    await message.reply(`Playing **${previous.title}** again.`);
    return true;
  }
  if (!player) { await message.reply("Nothing is playing."); return true; }
  if (command === "pause") {
    await player.setPaused(true); pauseClock(guildId); paused.add(guildId);
    await updateMusicCard(guildId, currentTracks.get(guildId) ?? null, "Paused");
    await message.reply("Playback paused."); return true;
  }
  if (command === "resume") {
    await player.setPaused(false); resumeClock(guildId); paused.delete(guildId);
    await updateMusicCard(guildId, currentTracks.get(guildId) ?? null);
    await message.reply("Playback resumed."); return true;
  }
  if (command === "volume") {
    const volume = Number(args[0]);
    if (!Number.isInteger(volume) || volume < 1 || volume > 100) { await message.reply("Usage: $volume 1-100"); return true; }
    await player.setGlobalVolume(volume); volumes.set(guildId, volume);
    await message.reply(`Volume set to ${volume}%.`); return true;
  }
  if (command === "seek") {
    const seconds = Number(args[0]);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds * 1000 > (currentTracks.get(guildId)?.duration ?? 0)) { await message.reply("Provide a valid position in seconds."); return true; }
    await player.seekTo(seconds * 1000); seekClock(guildId, seconds * 1000);
    await updateMusicCard(guildId, currentTracks.get(guildId) ?? null);
    await message.reply(`Seeked to ${formatTime(seconds * 1000)}.`); return true;
  }
  return false;
}
