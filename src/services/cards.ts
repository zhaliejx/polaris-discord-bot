import {
  AttachmentBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  TextDisplayBuilder
} from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { getLucideSvg } from "./lucide.js";
import { getAppEmoji } from "./emojis.js";

export type PolarisCardKind = "WELCOME" | "LEVEL_UP" | "NOW_PLAYING";

export interface PolarisCardInput {
  kind: PolarisCardKind;
  title: string;
  subtitle: string;
  detail?: string;
  avatarUrl?: string;
  progress?: number;
}

export interface LevelsLeaderboardEntry {
  userId: string;
  username: string;
  level: number;
  xp: number;
}

export async function createLevelsLeaderboardCard(entries: LevelsLeaderboardEntry[]) {
  const width = 1100;
  const rowHeight = 74;
  const height = 210 + Math.max(entries.length, 1) * rowHeight;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#100d0e";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ff3434";
  ctx.fillRect(0, 0, 10, height);
  ctx.fillStyle = "#f5f5f5";
  ctx.font = "700 42px sans-serif";
  ctx.fillText("LEVEL LEADERBOARD", 54, 78);
  ctx.fillStyle = "#b9aeb0";
  ctx.font = "400 20px sans-serif";
  ctx.fillText("CONTINUE  /  SERVER RANKINGS", 56, 116);
  ctx.strokeStyle = "#3b292c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(54, 146);
  ctx.lineTo(width - 54, 146);
  ctx.stroke();
  if (!entries.length) {
    ctx.fillStyle = "#d8cfd1";
    ctx.font = "500 26px sans-serif";
    ctx.fillText("No level data yet.", 56, 212);
  } else {
    entries.forEach((entry, index) => {
      const y = 190 + index * rowHeight;
      ctx.fillStyle = index % 2 === 0 ? "#1a1416" : "#151011";
      ctx.fillRect(42, y - 34, width - 84, 62);
      ctx.fillStyle = index === 0 ? "#ff5555" : "#8e7e82";
      ctx.font = "700 25px sans-serif";
      ctx.fillText(String(index + 1).padStart(2, "0"), 62, y + 5);
      ctx.fillStyle = "#f4eeee";
      ctx.font = "600 23px sans-serif";
      ctx.fillText(entry.username.slice(0, 34), 126, y + 5, 590);
      ctx.fillStyle = "#ff7777";
      ctx.font = "700 22px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("LEVEL " + entry.level, width - 250, y + 5);
      ctx.fillStyle = "#c4b7ba";
      ctx.font = "500 19px sans-serif";
      ctx.fillText(entry.xp.toLocaleString("en-US") + " XP", width - 70, y + 5);
      ctx.textAlign = "left";
    });
  }
  ctx.fillStyle = "#806d72";
  ctx.font = "500 16px sans-serif";
  ctx.fillText("FOLLOW THE NORTH STAR HOME", 56, height - 28);
  const trophyIcon = await loadImage(Buffer.from(getLucideSvg("trophy", 38)));
  ctx.drawImage(trophyIcon, width - 105, 38, 38, 38);
  const filename = "continue-levels.png";
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${getAppEmoji("trophy")} Level Leaderboard\nTop members ranked by level and XP.`))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription("Continue level leaderboard")
    ));
  return { attachment, container, flags: "IsComponentsV2" as const };
}

export interface RankCardInput {
  username: string;
  avatarUrl: string;
  level: number;
  xp: number;
  nextLevelXp: number;
  rank: number;
}

export async function createRankCard(input: RankCardInput) {
  const width = 1200, height = 440;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#100d0e";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ff3434";
  ctx.fillRect(0, 0, 12, height);
  ctx.fillStyle = "#1a1416";
  ctx.fillRect(42, 42, width - 84, height - 84);

  try {
    const avatar = await loadImage(input.avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(160, 175, 82, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, 78, 93, 164, 164);
    ctx.restore();
  } catch { /* Keep the rank card usable if the avatar cannot load. */ }

  ctx.strokeStyle = "#ff3434";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(160, 175, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#ff7777";
  ctx.font = "700 20px sans-serif";
  ctx.fillText("MEMBER RANK", 300, 105);
  ctx.fillStyle = "#f5eeee";
  ctx.font = "700 46px sans-serif";
  ctx.fillText(input.username.slice(0, 28), 300, 164, 760);
  ctx.fillStyle = "#c4b7ba";
  ctx.font = "500 25px sans-serif";
  ctx.fillText("LEVEL " + input.level + "   /   SERVER RANK #" + input.rank, 302, 214);
  ctx.fillStyle = "#f5eeee";
  ctx.font = "600 22px sans-serif";
  ctx.fillText(input.xp.toLocaleString("en-US") + " / " + input.nextLevelXp.toLocaleString("en-US") + " XP", 302, 280);

  const x = 302, y = 308, w = 790, h = 20;
  ctx.fillStyle = "#3b292c";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  const progress = Math.max(0, Math.min(1, input.xp / Math.max(1, input.nextLevelXp)));
  ctx.fillStyle = "#ff3434";
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w * progress), h, 10); ctx.fill();

  ctx.fillStyle = "#a98f94";
  ctx.font = "500 17px sans-serif";
  ctx.fillText(Math.round(progress * 100) + "% to next level", x, 356);
  ctx.textAlign = "right";
  ctx.fillText("CONTINUE  /  LEVELING", width - 76, height - 68);
  ctx.textAlign = "left";

  const filename = "continue-rank.png";
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## " + getAppEmoji("trophy") + " Rank Card\nLevel progress and server placement."))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL("attachment://" + filename).setDescription("Member rank card")
    ));
  return { attachment, container, flags: "IsComponentsV2" as const };
}

export async function createPolarisCard(input: PolarisCardInput) {
  const canvas = createCanvas(1200, 420);
  const ctx = canvas.getContext("2d");

  const background = ctx.createLinearGradient(0, 0, 1200, 420);
  background.addColorStop(0, "#100909");
  background.addColorStop(0.58, "#2a1012");
  background.addColorStop(1, "#16090b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1200, 420);

  // Subtle northern-light geometry; deliberately restrained to keep text readable.
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = "#ff3434";
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(1080, 35, 110 + i * 48, Math.PI * 0.15, Math.PI * 0.9);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#ff3434";
  ctx.font = "700 20px sans-serif";
  ctx.fillText("CONTINUE  /  " + input.kind.replace("_", " "), 64, 72);

  ctx.fillStyle = "#f4f8fc";
  ctx.font = "700 54px sans-serif";
  ctx.fillText(input.title.slice(0, 34), 64, 170, 980);

  ctx.fillStyle = "#f0d9d9";
  ctx.font = "400 29px sans-serif";
  ctx.fillText(input.subtitle.slice(0, 58), 66, 226, 980);

  if (input.detail) {
    ctx.fillStyle = "#ff3434";
    ctx.font = "600 23px sans-serif";
    ctx.fillText(input.detail.slice(0, 70), 66, 292, 980);
  }

  if (typeof input.progress === "number") {
    const progress = Math.max(0, Math.min(1, input.progress));
    ctx.fillStyle = "#5a3439";
    ctx.fillRect(66, 326, 1060, 9);
    ctx.fillStyle = "#ff3434";
    ctx.fillRect(66, 326, 1060 * progress, 9);
  }

  ctx.fillStyle = "#a86b6b";
  ctx.font = "500 17px sans-serif";
  ctx.fillText("FOLLOW THE NORTH STAR HOME", 66, 370);

  if (input.avatarUrl) {
    try {
      const avatar = await loadImage(input.avatarUrl);
      ctx.save();
      ctx.beginPath();
      ctx.arc(1060, 220, 92, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(avatar, 968, 128, 184, 184);
      ctx.restore();
      ctx.strokeStyle = "#ff3434";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(1060, 220, 96, 0, Math.PI * 2);
      ctx.stroke();
    } catch {
      // The card remains usable if Discord's avatar CDN is temporarily unavailable.
    }
  }

  const cardIcon = input.kind === "NOW_PLAYING" ? "music-2" : input.kind === "LEVEL_UP" ? "trophy" : "users";
  const iconImage = await loadImage(Buffer.from(getLucideSvg(cardIcon, 48)));
  ctx.drawImage(iconImage, 1080, 42, 48, 48);

  const filename = `polaris-${input.kind.toLowerCase()}.png`;
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${getAppEmoji(input.kind === "NOW_PLAYING" ? "music" : input.kind === "LEVEL_UP" ? "trophy" : "users")} ${input.title.replace(/[*_`~|]/g, "")}\n${input.subtitle.replace(/[*_`~|]/g, "")}`)
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription(input.kind.replace("_", " ") + " card")
      )
    );

  return {
    attachment,
    container,
    flags: "IsComponentsV2" as const
  };
}


export type MinecraftStatusCardData =
  | { online: true; playersOnline: number; playersMax: number; version: string; motd: string; uptimePercent: number; uptimeSamples: number; latencyMs: number }
  | { online: false; error: string; uptimePercent: number; uptimeSamples: number; latencyMs?: number };

export async function createMinecraftStatusCard(status: MinecraftStatusCardData, checkedAt = new Date()) {
  const width = 1200;
  const height = 500;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#100d0e";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#e53945";
  ctx.fillRect(0, 0, 12, height);

  ctx.fillStyle = "#f5f5f5";
  ctx.font = "700 44px sans-serif";
  ctx.fillText("POLARIS SMP  /  JAVA STATUS", 58, 78);
  ctx.fillStyle = "#a99b9e";
  ctx.font = "400 20px sans-serif";
  ctx.fillText("LIVE JAVA EDITION MONITOR", 60, 116);

  const x = 58, y = 150, cardWidth = 1084, cardHeight = 270;
  ctx.fillStyle = "#1b1517";
  ctx.fillRect(x, y, cardWidth, cardHeight);
  ctx.fillStyle = status.online ? "#35c878" : "#e34b55";
  ctx.fillRect(x, y, 8, cardHeight);

  ctx.fillStyle = "#f4eeee";
  ctx.font = "700 30px sans-serif";
  ctx.fillText("JAVA EDITION", x + 34, y + 54);
  ctx.fillStyle = status.online ? "#35c878" : "#e34b55";
  ctx.font = "700 25px sans-serif";
  ctx.fillText(status.online ? "ONLINE" : "OFFLINE", x + 34, y + 102);

  ctx.fillStyle = "#d8ced0";
  ctx.font = "500 21px sans-serif";
  if (status.online) {
    ctx.fillText("Players online", x + 34, y + 154);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 38px sans-serif";
    ctx.fillText(`${status.playersOnline} / ${status.playersMax}`, x + 34, y + 202);
    ctx.fillStyle = "#d8ced0";
    ctx.font = "500 20px sans-serif";
    ctx.fillText(`Version: ${status.version.slice(0, 42)}`, x + 430, y + 94);
    ctx.fillText(`Query latency: ${status.latencyMs} ms`, x + 430, y + 134);
    const motd = status.motd.replace(/\s+/g, " ").slice(0, 90);
    ctx.fillText("MOTD: " + motd, x + 430, y + 174, 610);
  } else {
    ctx.fillText(status.error.slice(0, 100), x + 34, y + 158, 990);
  }

  ctx.fillStyle = "#9b898e";
  ctx.font = "500 17px sans-serif";
  ctx.fillText(`Observed uptime: ${status.uptimePercent.toFixed(2)}%  ·  ${status.uptimeSamples} checks`, x + 34, y + 246);

  ctx.fillStyle = "#a99b9e";
  ctx.font = "500 18px sans-serif";
  ctx.fillText("Last checked: " + checkedAt.toLocaleString("en-US", { timeZone: "UTC", hour12: false }) + " UTC", 60, 465);
  ctx.fillStyle = "#806d72";
  ctx.font = "500 16px sans-serif";
  ctx.fillText("FOLLOW THE NORTH STAR HOME", 60, 488);

  const filename = "polaris-java-status.png";
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xe53945)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## ${getAppEmoji(status.online ? "check_circle" : "alert_triangle")} Polaris SMP — Java Server\n${status.online ? "Server is online and responding to status checks." : "Server is currently offline or unreachable."}\n-# Last checked: <t:${Math.floor(checkedAt.getTime() / 1000)}:R>`
    ))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription("Polaris SMP Java Edition live status")
    ));

  return { attachment, container };
}
