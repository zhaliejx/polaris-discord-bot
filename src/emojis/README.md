# Continue Lucide emoji assets

The importer selects at most 1,500 PNG icons from `Reference Folder/lucide-all-icons-png.zip` and stores them in category subfolders.

## Categories

- `status/` — success, errors, warnings, loading and state indicators
- `moderation/` — safety, permissions, bans and moderation
- `music/` — playback, queues, audio and controls
- `community/` — tickets, messages, welcome, suggestions and giveaways
- `minecraft/` — server, game, network and infrastructure
- `economy/` — wallet, currency, rewards, ranks and statistics
- `ai/` — assistant, prompts, code and intelligence
- `dashboard/` — panels, charts, settings and administration
- `users/` — profiles, members and identity
- `files/` — documents, folders and attachments
- `developer/` — Git, code, terminal and integrations
- `utilities/` — general-purpose tools and navigation

`manifest.json` records each icon's category and relative file path. `registry.ts` provides typed lookup paths. The runtime uploader recursively scans all category folders, uploads selected PNGs to the Discord application, and writes the live Discord IDs to the root `emoji-id.txt`.

The importer is deterministic and never selects more than 1,500 unique icon names.
