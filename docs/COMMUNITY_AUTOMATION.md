# Solara community automation

## Temporary voice rooms

1. Create a normal voice channel to act as the join trigger.
2. Run `/join2create channel:<trigger> [category:<category>]`.
3. Members joining the trigger channel receive a temporary room and are moved into it.
4. Solara deletes the temporary room after its last member leaves.

Solara needs Manage Channels, Move Members, View Channel, and Connect permissions. The bot role must be able to manage the target category.

## Recurring posts

- `/autopost add channel content interval` creates a recurring message.
- `/autopost list` lists configured posts and their next scheduled time.
- `/autopost remove id` removes a scheduled post.

Intervals are between 30 minutes and 7 days. Posts are stored in PostgreSQL and continue after restarts. Scheduled content suppresses automatic mention parsing to prevent accidental mass pings.

## Bump reminders

Run `/bumpreminder channel interval` to send periodic reminders to manually use the server-listing service's bump command when eligible. Solara intentionally does not automate third-party bump commands.

## Vanity roles

Run `/vanityrole set code role` to assign a role when a join is attributed to the configured server vanity URL. Use `/vanityrole reset` to remove the setting.

Vanity attribution requires the server to have a vanity URL and Solara to have Manage Server and Manage Roles permissions. Keep Solara's highest role above the role it assigns.

## Invite tracking

Run `/invites [user]` to view tracked invite joins. Invite attribution depends on the bot being able to fetch server invites. Existing joins before Solara starts tracking cannot be reconstructed retroactively.

## Database migration

The feature adds migration `20261222000000_solar_community_automation`. The normal startup sequence runs `prisma migrate deploy`; do not reset the production database.
