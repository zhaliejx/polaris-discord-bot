<!-- © Shun - Polaris Dev All rights reserve -->
# Polaris Lucide application emoji assets

The GitHub Actions workflow imports a curated subset of the supplied Lucide PNG archive. It selects common bot/UI icons first and then fills the remaining slots alphabetically, with a hard cap of 1,500 PNGs.

Generated files:
- `manifest.json` — selected source asset names and filenames.
- `registry.ts` — typed source asset lookup.
- `*.png` — only the selected images.

At runtime, Continue uploads missing images to its own Discord application emoji collection. Existing application emojis are preserved. The bot writes the live `name | id | Discord mention` registry to the repository-root `emoji-id.txt` file.

`APP_EMOJI_MAX` controls the maximum number of new uploads (default 1500, maximum 1500). Discord's application-wide 2,000 emoji limit is also enforced. Set it to `0` to disable new uploads while still refreshing the live manifest.
