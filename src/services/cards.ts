import {
  AttachmentBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  TextDisplayBuilder
} from "discord.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";

export type PolarisCardKind = "WELCOME" | "LEVEL_UP" | "NOW_PLAYING";

export interface PolarisCardInput {
  kind: PolarisCardKind;
  title: string;
  subtitle: string;
  detail?: string;
  avatarUrl?: string;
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
  const filename = "continue-levels.png";
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(`attachment://${filename}`).setDescription("Continue level leaderboard")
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

  const filename = `polaris-${input.kind.toLowerCase()}.png`;
  const attachment = new AttachmentBuilder(await canvas.encode("png"), { name: filename });
  const container = new ContainerBuilder()
    .setAccentColor(0xff3030)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**${input.title.replace(/[*_`~|]/g, "")}**\n${input.subtitle.replace(/[*_`~|]/g, "")}`)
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
