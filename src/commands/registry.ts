// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import type { CommandContext, CommandModule } from "./types.js";
import { featureForCommand, isFeatureEnabled } from "../services/guild-features.js";

/** Lazy registry for command-specific modules. */
const routes: Record<string, () => Promise<CommandModule>> = {
  "play": () => import("./music/play.js"),
  "skip": () => import("./music/skip.js"),
  "stop": () => import("./music/stop.js"),
  "leave": () => import("./music/leave.js"),
  "pause": () => import("./music/pause.js"),
  "resume": () => import("./music/resume.js"),
  "volume": () => import("./music/volume.js"),
  "queue": () => import("./music/queue.js"),
  "nowplaying": () => import("./music/nowplaying.js"),
  "lyrics": () => import("./music/lyrics.js"),
  "album": () => import("./music/album.js"),
  "shuffle": () => import("./music/shuffle.js"),
  "loop": () => import("./music/loop.js"),
  "autoplay": () => import("./music/autoplay.js"),
  "stay": () => import("./music/stay.js"),
  "join": () => import("./music/join.js"),
  "previous": () => import("./music/previous.js"),
  "seek": () => import("./music/seek.js"),
  "clearqueue": () => import("./music/clearqueue.js"),
  "remove": () => import("./music/remove.js"),
  "balance": () => import("./economy/balance.js"),
  "daily": () => import("./economy/daily.js"),
  "work": () => import("./economy/work.js"),
  "pay": () => import("./economy/pay.js"),
  "deposit": () => import("./economy/deposit.js"),
  "withdraw": () => import("./economy/withdraw.js"),
  "leaderboard": () => import("./economy/leaderboard.js"),
  "rank": () => import("./economy/rank.js"),
  "eco": () => import("./economy/eco.js"),
  "levels": () => import("./economy/levels.js"),
  "giveaway": () => import("./economy/giveaway.js"),
  "reactionrole": () => import("./economy/reactionrole.js"),
  "safety": () => import("./economy/safety.js"),
  "memberlookup": () => import("./utility/memberlookup.js"),
  "memberjoined": () => import("./utility/memberjoined.js"),
  "accountage": () => import("./utility/accountage.js"),
  "memberroles": () => import("./utility/memberroles.js"),
  "memberpermissions": () => import("./utility/memberpermissions.js"),
  "serverstats": () => import("./utility/serverstats.js"),
  "serverboosts": () => import("./utility/serverboosts.js"),
  "serverage": () => import("./utility/serverage.js"),
  "serverowner": () => import("./utility/serverowner.js"),
  "channelstats": () => import("./utility/channelstats.js"),
  "rolelist": () => import("./utility/rolelist.js"),
  "roleinfox": () => import("./utility/roleinfox.js"),
  "roleusers": () => import("./utility/roleusers.js"),
  "emojiinfo": () => import("./utility/emojiinfo.js"),
  "emojilist": () => import("./utility/emojilist.js"),
  "guildicon": () => import("./utility/guildicon.js"),
  "guildbanner": () => import("./utility/guildbanner.js"),
  "botlatency": () => import("./utility/botlatency.js"),
  "uptime": () => import("./utility/uptime.js"),
  "botinvite": () => import("./utility/botinvite.js"),
  "randommember": () => import("./utility/randommember.js"),
  "randomrole": () => import("./utility/randomrole.js"),
  "randomchannel": () => import("./utility/randomchannel.js"),
  "randomemoji": () => import("./utility/randomemoji.js"),
  "randomquote": () => import("./utility/randomquote.js"),
  "quoteadd": () => import("./utility/quoteadd.js"),
  "quotelist": () => import("./utility/quotelist.js"),
  "quoteget": () => import("./utility/quoteget.js"),
  "textstats": () => import("./utility/textstats.js"),
  "wordcount": () => import("./utility/wordcount.js"),
  "charcount": () => import("./utility/charcount.js"),
  "readability": () => import("./utility/readability.js"),
  "pollcreate": () => import("./utility/pollcreate.js"),
  "pollend": () => import("./utility/pollend.js"),
  "pollresults": () => import("./utility/pollresults.js"),
  "reminderlist": () => import("./utility/reminderlist.js"),
  "remindercancel": () => import("./utility/remindercancel.js"),
  "afkset": () => import("./utility/afkset.js"),
  "afkclear": () => import("./utility/afkclear.js"),
  "timestampconvert": () => import("./utility/timestampconvert.js"),
  "serverfeatures": () => import("./utility/serverfeatures.js"),
  "snowflakeinfo": () => import("./utility/snowflakeinfo.js"),
  "warn": () => import("./moderation/warn.js"),
  "kick": () => import("./moderation/kick.js"),
  "ban": () => import("./moderation/ban.js"),
  "unban": () => import("./moderation/unban.js"),
  "timeout": () => import("./moderation/timeout.js"),
};

export async function dispatchRegisteredCommand(interaction: ChatInputCommandInteraction, context: CommandContext): Promise<boolean> {
  const load = routes[interaction.commandName];
  if (!load) return false;
  if (interaction.guildId) {
    const feature = featureForCommand(interaction.commandName);
    if (feature && !await isFeatureEnabled(interaction.guildId, feature)) {
      await interaction.reply({ content: `The **${feature}** feature is disabled in this server. Ask a server administrator to re-enable it with the features command.`, ephemeral: true });
      return true;
    }
  }
  return (await load()).execute(interaction, context);
}
