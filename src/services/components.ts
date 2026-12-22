import { ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder } from "discord.js";
import { getAppEmoji } from "./emojis.js";

/** Build a Discord Components V2 text surface for all user-facing bot output. */
function panelEmoji(content: string): string {
  const value = content.toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/giveaway|give away/, "gift"],
    [/music|soundcloud|now playing|queue|playback|lyrics|album/, "music"],
    [/ticket|support/, "ticket"],
    [/suggestion/, "message_square"],
    [/welcome|new member|joined the server/, "users"],
    [/level|rank|xp|leaderboard/, "trophy"],
    [/economy|balance|wallet|bank|coins?|deposit|withdraw|transfer/, "coins"],
    [/minecraft|java edition|server status|players online|polaris smp/, "server"],
    [/automod|anti.?raid|anti.?nuke|moderation|ban|kick|timeout|warning|security/, "shield_check"],
    [/ai assistant|artificial intelligence|assistant/, "brain"],
    [/poll|vote/, "chart_no_axes_column"],
    [/reminder|scheduled|timestamp/, "clock"],
    [/file|attachment|transcript/, "file_text"],
    [/role|member|user|profile/, "user"],
    [/setting|configuration|dashboard/, "settings"],
    [/error|failed|could not|unavailable|invalid|not found|permission required/, "alert_triangle"],
    [/success|saved|created|updated|enabled|disabled|completed/, "check_circle"],
    [/help|command/, "circle_help"],
    [/pong|latency|ping/, "activity"]
  ];
  for (const [pattern, name] of rules) if (pattern.test(value)) return getAppEmoji(name);
  return getAppEmoji("sparkles");
}

/** Normalize accidental application-emoji prefixes so Markdown headings remain parseable. */
function normalizeMarkdownHeadings(content: string): string {
  return content.split("\n").map(line => {
    const match = line.match(/^(\s{0,3})(<a?:[A-Za-z0-9_]+:\d+>|[\p{Extended_Pictographic}\uFE0F]+)\s+(#{1,6}\s+.*)$/u);
    if (!match) return line;
    const indent = match[1] ?? "";
    const emoji = match[2] ?? "";
    const heading = match[3] ?? "";
    return indent + heading + " " + emoji;
  }).join("\n");
}
/** Build a Discord Components V2 text surface with a feature-matched application emoji. */
export function polarisPanel(content: string, _accent = 0xff8a4c): ContainerBuilder {
  const safe = normalizeMarkdownHeadings((content || " ").slice(0, 3900));
  const icon = panelEmoji(safe);
  // Discord only parses ATX headings when the marker is at the start of a line.
  // Keep the heading marker first and place the feature emoji inside the heading.
  const heading = safe.match(/^(\s{0,3}#{1,6}\s+)(.*)$/s);
  const decorated = !icon
    ? safe
    : heading
      ? `${heading[1]}${icon} ${heading[2]}`
      : `${icon} ${safe}`;
  return new ContainerBuilder()
    .setAccentColor(0xff8a4c)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(decorated.slice(0, 3900)));
}

/** Convert legacy interaction payloads to Components V2 while preserving visibility and attachments. */
export function componentsV2Payload(payload: any): any {
  if (typeof payload === "string") payload = { content: payload };
  if (!payload || typeof payload !== "object") return payload;
  const flags = Number(payload.flags ?? 0);
  if ((flags & MessageFlags.IsComponentsV2) !== 0) return payload;
  const parts: string[] = [];
  const mediaUrls: string[] = [];
  if (typeof payload.content === "string" && payload.content.length) parts.push(payload.content);
  if (Array.isArray(payload.embeds)) {
    for (const embed of payload.embeds) {
      const data = typeof embed?.toJSON === "function" ? embed.toJSON() : embed;
      if (data?.title) parts.push("## " + data.title);
      if (data?.description) parts.push(data.description);
      for (const field of data?.fields ?? []) parts.push("**" + field.name + "**\n" + field.value);
      if (data?.footer?.text) parts.push("-# " + data.footer.text);
      const imageUrl = data?.image?.url;
      if (typeof imageUrl === "string" && imageUrl.startsWith("https://")) mediaUrls.push(imageUrl);
    }
  }
  if (!parts.length) return payload;
  const panel = polarisPanel(parts.join("\n\n"), 0xff8a4c);
  const components = [panel];
  if (mediaUrls.length) components.push(new ContainerBuilder().setAccentColor(0xff8a4c).addMediaGalleryComponents(new MediaGalleryBuilder().addItems(mediaUrls.slice(0, 10).map(url => new MediaGalleryItemBuilder().setURL(url)))) as any);
  return {
    ...payload,
    content: undefined,
    embeds: undefined,
    components: [...components, ...(Array.isArray(payload.components) ? payload.components : [])],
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
