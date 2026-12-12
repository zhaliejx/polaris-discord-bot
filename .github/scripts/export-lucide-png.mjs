import { mkdir, writeFile } from "node:fs/promises";
import { icons } from "lucide";
import sharp from "sharp";

const outputDir = "dist/lucide-png";
const size = Number(process.env.ICON_SIZE ?? 256);
if (![128, 256, 512].includes(size)) throw new Error("ICON_SIZE must be 128, 256, or 512.");
await mkdir(outputDir, { recursive: true });

const escapeXml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll('"', "&quot;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;");

const toKebabCase = (value) => value
  .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
  .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
  .toLowerCase();

const toSvg = (iconNode) => {
  const children = iconNode.map(([tag, attributes]) => {
    const attrs = Object.entries(attributes ?? {})
      .map(([key, value]) => `${key}="${escapeXml(value)}"`)
      .join(" ");
    return `<${tag}${attrs ? ` ${attrs}` : ""}/>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${children}</svg>`;
};

const names = Object.keys(icons).sort((a, b) => a.localeCompare(b));
const manifest = ["filename,exportName"];
const usedFilenames = new Set();

for (const exportName of names) {
  const baseName = toKebabCase(exportName);
  let filename = `${baseName}.png`;
  let suffix = 2;
  while (usedFilenames.has(filename)) filename = `${baseName}-${suffix++}.png`;
  usedFilenames.add(filename);
  const svg = Buffer.from(toSvg(icons[exportName]));
  await sharp(svg, { density: 384 })
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(`${outputDir}/${filename}`);
  manifest.push(`${filename},${exportName}`);
}

if (usedFilenames.size !== names.length) throw new Error(`Filename collision detected: ${usedFilenames.size}/${names.length} unique files.`);

await writeFile(`${outputDir}/manifest.csv`, manifest.join("\n") + "\n");
await writeFile(`${outputDir}/README.txt`, [
  "Lucide icon PNG export",
  `Icons exported: ${names.length}`,
  `Format: ${size}x${size} PNG, transparent background, white strokes.`,
  "Source: official lucide npm package.",
  "License: ISC (see https://github.com/lucide-icons/lucide).",
  "The manifest.csv maps each PNG filename to its Lucide export name."
].join("\n") + "\n");

console.log(`Exported ${names.length} Lucide icons to ${outputDir}/`);
