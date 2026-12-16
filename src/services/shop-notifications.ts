import { ChannelType, type ChatInputCommandInteraction, type Client, type TextChannel } from "discord.js";
import { prisma } from "../database/client.js";
import { logger } from "./logger.js";

type ShopItem = { id: string; name: string; emoji: string; price: bigint; description: string; kind: "consumable" | "collectible" };
const groups = [
  ["Wooden Crate","Stone Crate","Iron Crate","Gold Crate","Diamond Crate","Emerald Crate","Nether Crate","Ocean Crate","Arctic Crate","Polaris Crate"],
  ["Small Coin Pouch","Coin Pouch","Large Coin Pouch","Royal Purse","Lucky Purse","Ancient Purse","Frozen Purse","Treasure Purse","Champion Purse","Legend Purse"],
  ["XP Token I","XP Token II","XP Token III","XP Token IV","XP Token V","XP Token VI","XP Token VII","XP Token VIII","XP Token IX","XP Token X"],
  ["Snowball","Packed Snowball","Frost Shard","Ice Crystal","Blue Ice","Glacier Core","Frozen Heart","Aurora Stone","North Star","Polar Crown"],
  ["Common Trophy","Bronze Trophy","Silver Trophy","Gold Trophy","Diamond Trophy","Emerald Trophy","Champion Trophy","Mythic Trophy","Ancient Trophy","Legend Trophy"],
  ["Rabbit Foot","Lucky Clover","Silver Feather","Golden Feather","Mystery Box","Enchanted Box","Relic Box","Royal Box","Celestial Box","Cosmic Box"],
  ["Apple Basket","Bread Basket","Golden Apple","Enchanted Apple","Cookie Stack","Cake Slice","Feast Box","Traveler Ration","Explorer Meal","King's Feast"],
  ["Oak Badge","Spruce Badge","Birch Badge","Jungle Badge","Acacia Badge","Dark Oak Badge","Cherry Badge","Mangrove Badge","Crimson Badge","Warped Badge"],
  ["Copper Relic","Iron Relic","Gold Relic","Diamond Relic","Emerald Relic","Amethyst Relic","Prismarine Relic","Obsidian Relic","Netherite Relic","Polaris Relic"],
  ["Paper Plane","Mini Compass","Spyglass","Pocket Clock","Map Fragment","Explorer Map","Ancient Map","Treasure Map","Star Chart","Cosmic Atlas"]
];
const emojis = ["📦","👛","✨","❄️","🏆","🍀","🍎","🎖️","💎","🧭"];
const items: ShopItem[] = groups.flatMap((names, group) => names.map((name, index) => ({
  id: "item-" + String(group * 10 + index + 1).padStart(3, "0"),
  name, emoji: emojis[group]!,
  price: BigInt((group + 1) * 250 + index * 125),
  description: group === 2 ? "A consumable XP token for your server profile." : group === 1 ? "A consumable coin pouch." : "A collectible for your Polaris inventory.",
  kind: group === 1 || group === 2 ? "consumable" : "collectible"
})));
const fmt = (n: bigint) => n.toLocaleString("en-US");
const findItem = (input: string) => items.find(x => x.id === input.toLowerCase() || x.name.toLowerCase() === input.toLowerCase());
async function account(guildId: string, userId: string) {
  return prisma.economyAccount.upsert({ where: { guildId_userId: { guildId, userId } }, create: { guildId, userId }, update: {} });
}

export async function handleShopNotifyCommand(i: ChatInputCommandInteraction): Promise<boolean> {
  if (!i.guildId || !i.guild) return false;
  if (i.commandName === "shop") {
    const action = i.options.getSubcommand();
    if (action === "browse") {
      const page = Math.max(0, (i.options.getInteger("page") ?? 1) - 1);
      const selected = items.slice(page * 20, page * 20 + 20);
      await i.reply({ content: "## Polaris Shop · " + (page + 1) + "/5\n" + selected.map(x => x.emoji + " **" + x.name + "** · `" + x.id + "` — " + fmt(x.price) + " coins").join("\n"), ephemeral: true });
      return true;
    }
    if (action === "buy") {
      const item = findItem(i.options.getString("item", true));
      const quantity = i.options.getInteger("quantity") ?? 1;
      if (!item) { await i.reply({ content: "Item not found. Use `/shop browse` to see the 100-item catalog and item IDs.", ephemeral: true }); return true; }
      const total = item.price * BigInt(quantity);
      const a = await account(i.guildId, i.user.id);
      if (a.wallet < total) { await i.reply({ content: "Insufficient wallet funds. Cost: **" + fmt(total) + "** · Wallet: **" + fmt(a.wallet) + "** coins.", ephemeral: true }); return true; }
      await prisma.$transaction([
        prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { decrement: total } } }),
        prisma.userInventory.upsert({ where: { guildId_userId_itemId: { guildId: i.guildId, userId: i.user.id, itemId: item.id } }, create: { guildId: i.guildId, userId: i.user.id, itemId: item.id, quantity }, update: { quantity: { increment: quantity } } })
      ]);
      await i.reply({ content: "Purchased **" + quantity + "× " + item.emoji + " " + item.name + "** for **" + fmt(total) + " coins**. Use `/shop inventory` to view your items." });
      return true;
    }
    if (action === "inventory") {
      const rows = await prisma.userInventory.findMany({ where: { guildId: i.guildId, userId: i.user.id, quantity: { gt: 0 } }, orderBy: { updatedAt: "desc" } });
      const content = rows.slice(0, 40).map(row => { const item = items.find(x => x.id === row.itemId); return item ? item.emoji + " **" + item.name + "** ×" + row.quantity + " · `" + item.id + "`" : null; }).filter(Boolean);
      await i.reply({ content: content.length ? "## Your Polaris Inventory\n" + content.join("\n") + (rows.length > 40 ? "\n-# Showing the first 40 entries." : "") : "Your inventory is empty. Visit `/shop browse` to get started.", ephemeral: true });
      return true;
    }
    if (action === "use") {
      const item = findItem(i.options.getString("item", true));
      if (!item) { await i.reply({ content: "Item not found.", ephemeral: true }); return true; }
      if (item.kind !== "consumable") { await i.reply({ content: "That item is a collectible and cannot be consumed.", ephemeral: true }); return true; }
      const row = await prisma.userInventory.findUnique({ where: { guildId_userId_itemId: { guildId: i.guildId, userId: i.user.id, itemId: item.id } } });
      if (!row || row.quantity < 1) { await i.reply({ content: "You do not own that item.", ephemeral: true }); return true; }
      const a = await account(i.guildId, i.user.id);
      if (item.id.startsWith("item-011") || item.id.startsWith("item-012") || item.id.startsWith("item-013") || item.id.startsWith("item-014") || item.id.startsWith("item-015") || item.id.startsWith("item-016") || item.id.startsWith("item-017") || item.id.startsWith("item-018") || item.id.startsWith("item-019") || item.id.startsWith("item-020")) {
        const reward = BigInt(250 * (Number(item.id.slice(-3)) - 10));
        await prisma.$transaction([
          prisma.userInventory.update({ where: { id: row.id }, data: { quantity: { decrement: 1 } } }),
          prisma.economyAccount.update({ where: { id: a.id }, data: { wallet: { increment: reward } } })
        ]);
        await i.reply({ content: "Opened " + item.emoji + " **" + item.name + "** and received **" + fmt(reward) + " coins**." });
      } else {
        const xp = 100 * (Number(item.id.slice(-3)) - 20);
        const current = await prisma.levelProfile.findUnique({ where: { guildId_userId: { guildId: i.guildId, userId: i.user.id } } });
        await prisma.$transaction([
          prisma.userInventory.update({ where: { id: row.id }, data: { quantity: { decrement: 1 } } }),
          prisma.levelProfile.upsert({ where: { guildId_userId: { guildId: i.guildId, userId: i.user.id } }, create: { guildId: i.guildId, userId: i.user.id, xp }, update: { xp: { increment: xp } } })
        ]);
        void current;
        await i.reply({ content: "Used " + item.emoji + " **" + item.name + "** and gained **" + xp + " XP**." });
      }
      return true;
    }
  }
  if (i.commandName === "notify") {
    const action = i.options.getSubcommand();
    if (action === "add") {
      const platform = i.options.getString("platform", true);
      const url = i.options.getString("url", true).trim();
      const channel = i.options.getChannel("channel") ?? i.channel;
      if (!channel || channel.type !== ChannelType.GuildText) { await i.reply({ content: "Choose a server text channel.", ephemeral: true }); return true; }
      const valid = platform === "youtube" ? /youtube\.com\//i.test(url) || /youtu\.be\//i.test(url) : platform === "twitch" ? /twitch\.tv\//i.test(url) : /tiktok\.com\//i.test(url);
      if (!valid) { await i.reply({ content: "That URL does not look like a " + platform + " profile or channel URL.", ephemeral: true }); return true; }
      const streamer = url.match(/(?:@|\/)([A-Za-z0-9._-]{2,})/)?.[1] ?? url;
      await prisma.streamSubscription.upsert({
        where: { guildId_platform_url: { guildId: i.guildId, platform, url } },
        create: { guildId: i.guildId, channelId: channel.id, platform, streamer, url, createdBy: i.user.id },
        update: { channelId: channel.id, streamer, enabled: true }
      });
      await i.reply({ content: "Added **" + platform + "** notifications for <" + url + "> in <#" + channel.id + ">. Checks run every 60 seconds. TikTok detection is best-effort and depends on public profile/stream page access." });
      return true;
    }
    if (action === "remove") {
      const id = i.options.getString("id", true);
      const row = await prisma.streamSubscription.findFirst({ where: { id, guildId: i.guildId } });
      if (!row) { await i.reply({ content: "Subscription not found in this server.", ephemeral: true }); return true; }
      await prisma.streamSubscription.delete({ where: { id: row.id } });
      await i.reply({ content: "Removed the streamer notification subscription.", ephemeral: true });
      return true;
    }
    if (action === "list") {
      const rows = await prisma.streamSubscription.findMany({ where: { guildId: i.guildId }, orderBy: { createdAt: "desc" } });
      await i.reply({ content: rows.length ? "## Stream notifications\n" + rows.map(x => "**" + x.platform + "** · " + x.streamer + " · <#" + x.channelId + ">\n-# ID: `" + x.id + "` · " + x.url).join("\n") : "No streamer subscriptions configured.", ephemeral: true });
      return true;
    }
    if (action === "channel") {
      const channel = i.options.getChannel("channel", true);
      if (channel.type !== ChannelType.GuildText) { await i.reply({ content: "Choose a text channel.", ephemeral: true }); return true; }
      const result = await prisma.streamSubscription.updateMany({ where: { guildId: i.guildId }, data: { channelId: channel.id } });
      await i.reply({ content: "Updated **" + result.count + "** streamer subscription(s) to <#" + channel.id + ">.", ephemeral: true });
      return true;
    }
  }
  return false;
}

let pollBusy = false;
async function pollTikTok(url: string): Promise<{ live: boolean; contentId?: string; title?: string }> {
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PolarisNotify/1.0)", "Accept": "text/html" }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("TikTok profile returned HTTP " + response.status);
  const html = await response.text();
  const live = /"isLive"\s*:\s*true|"status"\s*:\s*"LIVE"|"liveRoom"\s*:\s*\{/i.test(html);
  const ids = [...html.matchAll(/"id"\s*:\s*"?(\d{15,25})"?/g)].map(x => x[1]).filter(Boolean);
  const contentId = ids[0];
  const title = html.match(/"desc"\s*:\s*"([^"\\]{1,180})"/)?.[1];
  return { live, ...(contentId ? { contentId } : {}), ...(title ? { title } : {}) };
}
async function pollYouTube(url: string): Promise<{ live: boolean; contentId?: string; title?: string }> {
  let channelId = url.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]+)/i)?.[1];
  if (!channelId) {
    const page = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
    if (!page.ok) throw new Error("YouTube channel page returned HTTP " + page.status);
    channelId = (await page.text()).match(/"channelId":"(UC[A-Za-z0-9_-]+)"/)?.[1];
  }
  if (!channelId) throw new Error("Could not resolve YouTube channel ID; use its /channel/UC... URL.");
  const feed = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId, { signal: AbortSignal.timeout(10000) });
  if (!feed.ok) throw new Error("YouTube feed returned HTTP " + feed.status);
  const xml = await feed.text();
  const contentId = xml.match(/<yt:videoId>([^<]+)<\\/yt:videoId>/)?.[1];
  const title = xml.match(/<title>([^<]+)<\\/title>/)?.[1];
  return { live: false, ...(contentId ? { contentId } : {}), ...(title ? { title } : {}) };
}
let twitchToken: { value: string; expiresAt: number } | undefined;
async function getTwitchToken(): Promise<string | undefined> {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) return undefined;
  if (twitchToken && twitchToken.expiresAt > Date.now() + 60_000) return twitchToken.value;
  const response = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Twitch token request failed: " + response.status);
  const data = await response.json() as { access_token: string; expires_in: number };
  twitchToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return twitchToken.value;
}
async function pollTwitch(url: string): Promise<{ live: boolean; contentId?: string; title?: string }> {
  const token = await getTwitchToken();
  if (!token) throw new Error("Twitch notifications require TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET.");
  const login = url.match(/twitch\.tv\/([A-Za-z0-9_]+)/i)?.[1];
  if (!login) throw new Error("Invalid Twitch channel URL.");
  const response = await fetch("https://api.twitch.tv/helix/streams?user_login=" + login, { headers: { "Client-ID": process.env.TWITCH_CLIENT_ID!, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Twitch API returned HTTP " + response.status);
  const data = await response.json() as { data: Array<{ id: string; title: string }> };
  const stream = data.data[0];
  return { live: !!stream, ...(stream ? { contentId: stream.id, title: stream.title } : {}) };
}
export function startStreamerPolling(client: Client): void {
  const tick = async () => {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const rows = await prisma.streamSubscription.findMany({ where: { enabled: true } });
      for (const row of rows) {
        try {
          const state = row.platform === "youtube" ? await pollYouTube(row.url) : row.platform === "twitch" ? await pollTwitch(row.url) : await pollTikTok(row.url);
          const newUpload = row.platform !== "twitch" && !!row.lastContentId && !!state.contentId && state.contentId !== row.lastContentId;
          const wentLive = !!state.live && !row.isLive;
          if (newUpload || wentLive) {
            const channel = await client.channels.fetch(row.channelId).catch(() => null);
            if (channel?.isTextBased() && "send" in channel) {
              const link = row.platform === "youtube" && state.contentId ? "https://www.youtube.com/watch?v=" + state.contentId : row.url;
              await (channel as TextChannel).send({ content: (wentLive ? "🔴 **" + row.streamer + " is LIVE**" : "🆕 **" + row.streamer + " posted a new video**") + (state.title ? "\n" + state.title : "") + "\n" + link, allowedMentions: { parse: [] } });
            }
          }
          await prisma.streamSubscription.update({ where: { id: row.id }, data: { isLive: !!state.live, ...(state.contentId ? { lastContentId: state.contentId } : {}), lastCheckedAt: new Date(), lastError: null } });
        } catch (error) {
          const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
          await prisma.streamSubscription.update({ where: { id: row.id }, data: { lastCheckedAt: new Date(), lastError: message } }).catch(() => undefined);
          logger.warn({ subscriptionId: row.id, platform: row.platform, error: message }, "Streamer poll failed");
        }
      }
    } catch (error) { logger.error({ error }, "Streamer polling cycle failed"); }
    finally { pollBusy = false; }
  };
  const timer = setInterval(() => void tick(), 5_000);
  timer.unref();
  void tick();
}
