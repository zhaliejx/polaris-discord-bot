import { prisma } from "../database/client.js";

export const FEATURE_OPTIONS = [
  { name: "Leveling (XP and ranks)", value: "leveling" },
  { name: "Level-up notifications", value: "levelup" },
  { name: "Economy", value: "economy" },
  { name: "Music", value: "music" },
  { name: "AI assistant", value: "ai" },
  { name: "Auto moderation", value: "automod" },
  { name: "Moderation commands", value: "moderation" },
  { name: "Community (suggestions and reaction roles)", value: "community" },
  { name: "Welcome messages", value: "welcome" },
  { name: "Tickets", value: "tickets" },
  { name: "Giveaways", value: "giveaways" },
  { name: "Security (anti-raid and anti-nuke)", value: "security" },
  { name: "Minecraft status", value: "minecraft" },
  { name: "Utility commands", value: "utility" }
] as const;

export type FeatureKey = typeof FEATURE_OPTIONS[number]["value"];
const disabledCache = new Map<string, { values: FeatureKey[]; expiresAt: number }>();

export async function getDisabledFeatures(guildId: string): Promise<FeatureKey[]> {
  const cached = disabledCache.get(guildId);
  if (cached && cached.expiresAt > Date.now()) return cached.values;
  const row = await prisma.guildConfig.findUnique({ where: { id: guildId }, select: { disabledFeatures: true } });
  const values = (row?.disabledFeatures ?? []) as FeatureKey[];
  disabledCache.set(guildId, { values, expiresAt: Date.now() + 15_000 });
  return values;
}

export async function isFeatureEnabled(guildId: string, feature: FeatureKey): Promise<boolean> {
  const disabled = await getDisabledFeatures(guildId);
  return !disabled.includes(feature);
}

export async function setFeatureEnabled(guildId: string, feature: FeatureKey, enabled: boolean): Promise<void> {
  const current = await getDisabledFeatures(guildId);
  const next = enabled ? current.filter(item => item !== feature) : [...new Set([...current, feature])];
  await prisma.guildConfig.upsert({
    where: { id: guildId },
    create: { id: guildId, disabledFeatures: next },
    update: { disabledFeatures: next }
  });
  disabledCache.delete(guildId);
}

export function featureForCommand(command: string): FeatureKey | null {
  if (["play","skip","stop","leave","pause","resume","volume","queue","nowplaying","lyrics","album","shuffle","loop","autoplay","stay","join","previous","seek","clearqueue","remove"].includes(command)) return "music";
  if (["balance","daily","work","pay","deposit","withdraw","leaderboard","eco"].includes(command)) return "economy";
  if (["rank","levels"].includes(command)) return "leveling";
  if (command === "giveaway") return "giveaways";
  if (["reactionrole","suggest"].includes(command)) return "community";
  if (command === "ticket") return "tickets";
  if (["warn","kick","ban","unban","timeout","warnings","purge","lock","unlock","slowmode","purgebots","purgefiles","purgeimages","purgeembeds","purgeuser","purgecontains","purgeall","clearwarns","warncount","modstats","softban","lockdown","unlockdown","hidechannel","showchannel","clonechannel","renamechannel","settopic","setnick","slowmodeoff","roleadd","roleremove","createrole","deleterole","rolecolor","rolehoist","rolementionable"].includes(command)) return "moderation";
  if (command === "safety") return "security";
  if (command === "ai") return "ai";
  if (command === "server") return "minecraft";
  if (["memberlookup","memberjoined","accountage","memberroles","memberpermissions","serverstats","serverboosts","serverage","serverowner","channelstats","rolelist","roleinfox","roleusers","emojiinfo","emojilist","guildicon","guildbanner","botlatency","uptime","botinvite","randommember","randomrole","randomchannel","randomemoji","randomquote","quoteadd","quotelist","quoteget","textstats","wordcount","charcount","readability","pollcreate","pollend","pollresults","reminderlist","remindercancel","afkset","afkclear","timestampconvert","serverfeatures","snowflakeinfo"].includes(command)) return "utility";
  return null;
}
