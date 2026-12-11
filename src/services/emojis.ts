import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { basename, extname } from "node:path";
import { config } from "../config.js";
import { logger } from "./logger.js";

type ZipImage = { name: string; data: Buffer };
type ApplicationEmoji = { id: string; name: string; animated?: boolean };
let syncedApplicationEmojis: ApplicationEmoji[] = [];

export function getApplicationEmojiPrompt(): string {
  if (!syncedApplicationEmojis.length) return "";
  const available = syncedApplicationEmojis.slice(0, 80).map(emoji => `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`).join(" ");
  return `\nAvailable custom red emoji pack (use these exact tokens): ${available}\nIn ordinary conversational replies, use one or two relevant custom emojis naturally in most casual responses. Keep technical instructions, code, moderation incidents, and serious topics restrained; never spam emojis.`;
}
function readZipImages(zip: Buffer): ZipImage[] {
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_558); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("Emoji ZIP central directory was not found");
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const found = new Map<string, ZipImage>();
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) break;
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const uncompressedSize = zip.readUInt32LE(offset + 24);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const path = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!/\.png$/i.test(path) || path.endsWith("/")) continue;
    const filename = basename(path);
    const name = basename(filename, extname(filename)).toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
    if (name.length < 2 || found.has(name)) continue;
    if (zip.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    const data = method === 0 ? Buffer.from(compressed) : method === 8 ? inflateRawSync(compressed) : null;
    if (!data || data.length !== uncompressedSize || data.length > 256 * 1024) continue;
    found.set(name, { name, data });
  }
  return [...found.values()];
}
export async function syncApplicationEmojis(): Promise<void> {
  const archive = new URL("../../Red_Emoji_Pack.zip", import.meta.url);
  const zip = await readFile(archive);
  const images = readZipImages(zip);
  const endpoint = "https://discord.com/api/v10/applications/" + config.DISCORD_CLIENT_ID + "/emojis";
  const headers = { Authorization: "Bot " + config.DISCORD_TOKEN, "Content-Type": "application/json" };
  const listed = await fetch(endpoint, { headers });
  if (!listed.ok) throw new Error("Could not list application emojis: HTTP " + listed.status);
  const payload = await listed.json() as { items?: ApplicationEmoji[] };
  syncedApplicationEmojis = payload.items ?? [];
  const existing = new Set(syncedApplicationEmojis.map(item => item.name.toLowerCase()));
  let uploaded = 0, skipped = 0, failed = 0, removed = 0;
  for (const emoji of images) {
    if (existing.has(emoji.name)) { skipped++; continue; }
    const response = await fetch(endpoint, {
      method: "POST", headers,
      body: JSON.stringify({ name: emoji.name, image: "data:image/png;base64," + emoji.data.toString("base64") })
    });
    if (response.ok) { uploaded++; existing.add(emoji.name); }
    else {
      failed++;
      logger.warn({ emoji: emoji.name, status: response.status, response: (await response.text()).slice(0, 300) }, "Application emoji upload failed");
    }
    await new Promise(resolve => setTimeout(resolve, 450));
  }
  const desiredNames = new Set(images.map(emoji => emoji.name.toLowerCase()));
  for (const obsolete of syncedApplicationEmojis.filter(emoji => !desiredNames.has(emoji.name.toLowerCase()))) {
    const response = await fetch(endpoint + "/" + obsolete.id, { method: "DELETE", headers });
    if (response.ok) removed++;
    else logger.warn({ emoji: obsolete.name, status: response.status }, "Obsolete application emoji could not be removed");
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  const refreshed = await fetch(endpoint, { headers });
  if (refreshed.ok) {
    const latest = await refreshed.json() as { items?: ApplicationEmoji[] };
    syncedApplicationEmojis = latest.items ?? syncedApplicationEmojis;
  }\n  logger.info({ archiveEntries: images.length, uploaded, skipped, failed, removed, available: syncedApplicationEmojis.length }, "Continue red application emoji synchronization complete");
}
