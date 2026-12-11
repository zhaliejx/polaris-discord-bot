import { ContainerBuilder, MessageFlags, TextDisplayBuilder } from "discord.js";
import { getApplicationEmojiMention } from "./emojis.js";


/** Add relevant application emojis to headings and short status responses. */
function decorateComponentText(content: string): string {
  const rules: Array<[RegExp, string]> = [
    [/\\b(online|connected|success|completed|claimed|accepted|enabled|resumed|joined|saved|unbanned|approved)\\b/i, "accept"],
    [/\\b(error|failed|failure|denied|invalid|offline|disabled|unavailable|not found)\\b/i, "disabled"],
    [/\\b(music|track|playing|playback|album|lyrics|soundcloud)\\b/i, "music"],
    [/\\b(queue|queued|playlist|upcoming)\\b/i, "music_player"],
    [/\\b(volume|audio|sound)\\b/i, "volume_up"],
    [/\\b(level|xp|rank|leaderboard)\\b/i, "levels"],
    [/\\b(balance|wallet|bank|coins|economy|deposit|withdraw|payment|paid)\\b/i, "economy"],
    [/\\b(moderation|warn|warning|kick|ban|timeout|purge|mute)\\b/i, "moderation"],
    [/\\b(security|safety|anti.?raid|anti.?nuke|protection|shield)\\b/i, "security"],
    [/\\b(logs?|audit)\\b/i, "logs"],
    [/\\b(welcome|joined the server|farewell)\\b/i, "welcome"],
    [/\\b(suggestion|suggestions)\\b/i, "suggestions"],
    [/\\b(giveaway|winner|raffle)\\b/i, "giveaway"],
    [/\\b(ticket|support)\\b/i, "tickety"],
    [/\\b(server|minecraft|java edition|bedrock)\\b/i, "general"],
    [/\\b(settings|configuration|configured|configuration)\\b/i, "settings"],
    [/\\b(owner|administrator|admin)\\b/i, "owner"],
    [/\\b(info|information|details|status|ping|latency)\\b/i, "infox"],
    [/\\b(user|member|profile|avatar|account)\\b/i, "member_card"],
    [/\\b(role|roles|permission|permissions)\\b/i, "permission"],
    [/\\b(channel|text channel|voice channel)\\b/i, "hashtag"],
    [/\\b(file|attachment|document|download)\\b/i, "file"],
    [/\\b(image|photo|banner|thumbnail|icon)\\b/i, "image"],
    [/\\b(link|url|invite|website)\\b/i, "linkx"],
    [/\\b(code|javascript|python|typescript|programming)\\b/i, "code"],
    [/\\b(webhook|integration)\\b/i, "webhook"],
    [/\\b(notification|alert|reminder)\\b/i, "notifications"],
    [/\\b(poll|vote|voting)\\b/i, "suggestions"],
    [/\\b(admin|administrator|dashboard|panel)\\b/i, "admin_panel"],
    [/\\b(search|scan|lookup|checking)\\b/i, "scan"],
    [/\\b(connect|connection|network|wifi|latency)\\b/i, "wifi"]
  ];
  const lines = content.split("\\n");
  return lines.map((line, index) => {
    if (!line.trim() || /^\\s*(<a?:[^:]+:\\d+>|[-*•])/i.test(line)) return line;
    const match = rules.find(([pattern]) => pattern.test(line));
    if (!match) return line;
    const emoji = getApplicationEmojiMention(match[1]);
    if (!emoji || line.includes(emoji)) return line;
    // Keep decoration restrained: only annotate headings, bold labels, or short status lines.
    if (line.length > 220 && !/^\\s*#{1,3}\\s/.test(line) && !/^\\s*\\*\\*/.test(line)) return line;
    return (index === 0 || /^\\s*#{1,3}\\s/.test(line) ? emoji + " " : emoji + " ") + line;
  }).join("\\n");
}
\n/** Build a Discord Components V2 text surface for all user-facing bot output. */
export function polarisPanel(content: string, _accent = 0xff3030): ContainerBuilder {
  const safe = decorateComponentText(content || " ").slice(0, 3900);
  return new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(safe));
}

/** Convert legacy interaction payloads to Components V2 while preserving visibility and attachments. */
export function componentsV2Payload(payload: any): any {
  if (typeof payload === "string") payload = { content: payload };
  if (!payload || typeof payload !== "object") return payload;
  const flags = Number(payload.flags ?? 0);
  if ((flags & MessageFlags.IsComponentsV2) !== 0) return payload;
  const parts: string[] = [];
  if (typeof payload.content === "string" && payload.content.length) parts.push(payload.content);
  if (Array.isArray(payload.embeds)) {
    for (const embed of payload.embeds) {
      const data = typeof embed?.toJSON === "function" ? embed.toJSON() : embed;
      if (data?.title) parts.push("## " + data.title);
      if (data?.description) parts.push(data.description);
      for (const field of data?.fields ?? []) parts.push("**" + field.name + "**\n" + field.value);
      if (data?.footer?.text) parts.push("-# " + data.footer.text);
    }
  }
  if (!parts.length) return payload;
  const panel = polarisPanel(parts.join("\n\n"), 0xff3030);
  return {
    ...payload,
    content: undefined,
    embeds: undefined,
    components: [panel, ...(Array.isArray(payload.components) ? payload.components : [])],
    flags: flags | MessageFlags.IsComponentsV2
  };
}

/** Install a per-interaction adapter so every reply/follow-up/update uses Components V2. */
export function enforceComponentsV2(interaction: any): void {
  for (const method of ["reply", "editReply", "followUp", "update"]) {
    if (typeof interaction[method] !== "function") continue;
    const original = interaction[method].bind(interaction);
    interaction[method] = (payload: any = {}, ...rest: any[]) => original(componentsV2Payload(payload), ...rest);
  }
}


/** Apply the Components V2 adapter to message-based command output. */
export function enforceMessageComponentsV2(message: any): void {
  if (message.__polarisComponentsV2) return;
  Object.defineProperty(message, "__polarisComponentsV2", { value: true });
  if (typeof message.reply === "function") {
    const originalReply = message.reply.bind(message);
    message.reply = (payload: any = {}, ...rest: any[]) => originalReply(componentsV2Payload(payload), ...rest);
  }
  const channel = message.channel;
  if (channel && typeof channel.send === "function" && !channel.__polarisComponentsV2) {
    Object.defineProperty(channel, "__polarisComponentsV2", { value: true });
    const originalSend = channel.send.bind(channel);
    channel.send = (payload: any = {}, ...rest: any[]) => originalSend(componentsV2Payload(payload), ...rest);
  }
}
