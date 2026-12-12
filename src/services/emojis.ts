// © Shun - Polaris Dev All rights reserve
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";
import { logger } from "./logger.js";

type ApplicationEmoji = { id: string; name: string; animated?: boolean };
type EmojiAsset = { name: string; path: string; data: Buffer };

const APPLICATION_EMOJI_LIMIT = 2_000;
const IMAGE_LIMIT_BYTES = 256 * 1024;
const ASSET_DIRECTORY = fileURLToPath(new URL("../../src/emojis/", import.meta.url));
const MANIFEST_PATH = fileURLToPath(new URL("../../emoji-id.txt", import.meta.url));
const API_ENDPOINT = `https://discord.com/api/v10/applications/${config.DISCORD_CLIENT_ID}/emojis`;
let syncedApplicationEmojis: ApplicationEmoji[] = [];

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function safeEmojiName(filename: string): string {
  return basename(filename, extname(filename))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = {
    Authorization: `Bot ${config.DISCORD_TOKEN}`,
    "Content-Type": "application/json",
    ...init.headers
  };
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await fetch(url, { ...init, headers });
    if (response.status === 429) {
      const payload = await response.clone().json().catch(() => ({})) as { retry_after?: number };
      const retryAfter = Number(payload.retry_after ?? response.headers.get("retry-after") ?? 1);
      await wait(Math.max(1, retryAfter * 1000) + 150);
      continue;
    }
    if (response.status >= 500 && attempt < 5) {
      await wait(500 * (attempt + 1));
      continue;
    }
    return response;
  }
  throw new Error("Discord application emoji API remained rate-limited after six attempts");
}

async function listApplicationEmojis(): Promise<ApplicationEmoji[]> {
  const response = await request(API_ENDPOINT, { method: "GET" });
  if (!response.ok) throw new Error(`Could not list application emojis: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json() as { items?: ApplicationEmoji[] };
  return Array.isArray(payload.items) ? payload.items : [];
}

async function readAssets(): Promise<EmojiAsset[]> {
  let entries;
  try {
    entries = await readdir(ASSET_DIRECTORY, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      logger.warn({ directory: ASSET_DIRECTORY }, "Emoji asset directory is missing; run the Lucide import workflow first");
      return [];
    }
    throw error;
  }

  const assets: EmojiAsset[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || extname(entry.name).toLowerCase() !== ".png") continue;
    const name = safeEmojiName(entry.name);
    if (name.length < 2) continue;
    const path = join(ASSET_DIRECTORY, entry.name);
    const data = await readFile(path);
    if (!data.length || data.length > IMAGE_LIMIT_BYTES) {
      logger.warn({ name, bytes: data.length }, "Skipping application emoji outside Discord's 256 KiB image limit");
      continue;
    }
    assets.push({ name, path, data });
  }
  return assets.sort((a, b) => a.name.localeCompare(b.name));
}

export function getApplicationEmojiId(name: string): string | undefined {
  return syncedApplicationEmojis.find(emoji => emoji.name.toLowerCase() === name.toLowerCase())?.id;
}

export function getApplicationEmojiMention(name: string): string {
  const emoji = syncedApplicationEmojis.find(item => item.name.toLowerCase() === name.toLowerCase());
  return emoji ? `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>` : "";
}

export function getApplicationEmojiPrompt(): string {
  if (!syncedApplicationEmojis.length) return "";
  const available = syncedApplicationEmojis.slice(0, 80)
    .map(emoji => `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`)
    .join(" ");
  return `\nAvailable Continue application emojis (use these exact tokens): ${available}\nUse one or two relevant emojis naturally in casual replies. Keep technical instructions, moderation incidents, and serious topics restrained; never spam emojis.`;
}

async function writeManifest(emojis: ApplicationEmoji[]): Promise<void> {
  const lines = [
    "# Continue application emoji registry",
    "# Generated automatically by the bot at startup. Do not edit manually.",
    "# Format: name | id | Discord mention",
    "",
    ...emojis.slice().sort((a, b) => a.name.localeCompare(b.name)).map(emoji =>
      `${emoji.name} | ${emoji.id} | <${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`
    )
  ];
  await writeFile(MANIFEST_PATH, lines.join("\n") + "\n", "utf8");
}

export async function syncApplicationEmojis(): Promise<void> {
  // Fetch first so an interrupted sync always starts from Discord's source of truth.
  syncedApplicationEmojis = await listApplicationEmojis();
  await writeManifest(syncedApplicationEmojis);

  const existing = new Set(syncedApplicationEmojis.map(emoji => emoji.name.toLowerCase()));
  const assets = await readAssets();
  const configuredLimit = Math.max(0, Math.min(1_500, config.APP_EMOJI_MAX));
  const availableSlots = Math.max(0, APPLICATION_EMOJI_LIMIT - syncedApplicationEmojis.length);
  const uploadLimit = Math.min(configuredLimit, availableSlots);
  const pending = assets.filter(asset => !existing.has(asset.name.toLowerCase())).slice(0, uploadLimit);

  let uploaded = 0;
  let skipped = assets.length - pending.length;
  let failed = 0;

  for (const asset of pending) {
    const response = await request(API_ENDPOINT, {
      method: "POST",
      body: JSON.stringify({
        name: asset.name,
        image: `data:image/png;base64,${asset.data.toString("base64")}`
      })
    });
    if (response.ok) {
      const created = await response.json() as ApplicationEmoji;
      syncedApplicationEmojis.push(created);
      existing.add(created.name.toLowerCase());
      uploaded++;
    } else {
      failed++;
      logger.warn({ emoji: asset.name, status: response.status, response: (await response.text()).slice(0, 300) }, "Application emoji upload failed");
    }
    // Keep requests serialized and leave room for Discord's route-specific rate limits.
    await wait(450);
    if (uploaded > 0 && uploaded % 100 === 0) {
      logger.info({ uploaded, remaining: pending.length - uploaded, available: syncedApplicationEmojis.length }, "Application emoji upload progress");
    }
  }

  // Refresh after uploads so the root manifest includes every successfully created emoji
  // and also preserves unrelated application emojis already present in Discord.
  syncedApplicationEmojis = await listApplicationEmojis();
  await writeManifest(syncedApplicationEmojis);

  logger.info({
    assets: assets.length,
    uploadLimit,
    uploaded,
    skipped,
    failed,
    available: syncedApplicationEmojis.length,
    manifest: "emoji-id.txt"
  }, "Continue application emoji synchronization complete");
}
