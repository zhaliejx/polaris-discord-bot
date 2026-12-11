import {
  AttachmentBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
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
  background.addColorStop(0, "#071321");
  background.addColorStop(0.58, "#10283f");
  background.addColorStop(1, "#091827");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1200, 420);

  // Subtle northern-light geometry; deliberately restrained to keep text readable.
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = "#8fc9ff";
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(1080, 35, 110 + i * 48, Math.PI * 0.15, Math.PI * 0.9);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#8fc9ff";
  ctx.font = "700 20px sans-serif";
  ctx.fillText("POLARIS SMP  /  " + input.kind.replace("_", " "), 64, 72);

  ctx.fillStyle = "#f4f8fc";
  ctx.font = "700 54px sans-serif";
  ctx.fillText(input.title.slice(0, 34), 64, 170, 980);

  ctx.fillStyle = "#c5d7e8";
  ctx.font = "400 29px sans-serif";
  ctx.fillText(input.subtitle.slice(0, 58), 66, 226, 980);

  if (input.detail) {
    ctx.fillStyle = "#8fc9ff";
    ctx.font = "600 23px sans-serif";
    ctx.fillText(input.detail.slice(0, 70), 66, 292, 980);
  }

  ctx.fillStyle = "#6f8da8";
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
      ctx.strokeStyle = "#8fc9ff";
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
    .setAccentColor(0x8fc9ff)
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
    flags: MessageFlags.IsComponentsV2
  };
}
