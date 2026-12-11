import { ContainerBuilder, MessageFlags, TextDisplayBuilder } from "discord.js";

/** Build a Discord Components V2 text surface for all user-facing bot output. */
export function polarisPanel(content: string, accent = 0x8fc9ff): ContainerBuilder {
  const safe = (content || " ").slice(0, 3900);
  return new ContainerBuilder()
    .setAccentColor(accent)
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
  const panel = polarisPanel(parts.join("\n\n"), payload.embeds?.[0]?.color ?? 0x8fc9ff);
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
  for (const method of ["reply", "editReply", "followUp", "update", "deferReply"]) {
    if (typeof interaction[method] !== "function") continue;
    const original = interaction[method].bind(interaction);
    interaction[method] = (payload: any = {}, ...rest: any[]) => original(method === "deferReply" ? { ...payload, flags: (Number(payload.flags ?? 0) | MessageFlags.IsComponentsV2 | (payload.ephemeral ? MessageFlags.Ephemeral : 0)) } : componentsV2Payload(payload), ...rest);
  }
}
