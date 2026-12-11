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
