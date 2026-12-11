ALTER TABLE "GuildConfig"
 ADD COLUMN "raidProtectionEnabled" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN "raidJoinThreshold" INTEGER NOT NULL DEFAULT 8,
 ADD COLUMN "raidWindowSeconds" INTEGER NOT NULL DEFAULT 15,
 ADD COLUMN "antiNukeEnabled" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN "antiNukeThreshold" INTEGER NOT NULL DEFAULT 3,
 ADD COLUMN "antiNukeWindowSeconds" INTEGER NOT NULL DEFAULT 10;
CREATE TABLE "EconomyAccount" ("id" TEXT NOT NULL,"guildId" TEXT NOT NULL,"userId" TEXT NOT NULL,"wallet" BIGINT NOT NULL DEFAULT 0,"bank" BIGINT NOT NULL DEFAULT 0,"lastDaily" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "EconomyAccount_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "EconomyAccount_guildId_userId_key" ON "EconomyAccount"("guildId","userId");
CREATE INDEX "EconomyAccount_guildId_wallet_idx" ON "EconomyAccount"("guildId","wallet");
CREATE TABLE "LevelProfile" ("id" TEXT NOT NULL,"guildId" TEXT NOT NULL,"userId" TEXT NOT NULL,"xp" INTEGER NOT NULL DEFAULT 0,"level" INTEGER NOT NULL DEFAULT 0,"lastMessageAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "LevelProfile_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "LevelProfile_guildId_userId_key" ON "LevelProfile"("guildId","userId");
CREATE INDEX "LevelProfile_guildId_level_xp_idx" ON "LevelProfile"("guildId","level","xp");
CREATE TABLE "Giveaway" ("id" TEXT NOT NULL,"guildId" TEXT NOT NULL,"channelId" TEXT NOT NULL,"messageId" TEXT,"prize" TEXT NOT NULL,"winners" INTEGER NOT NULL DEFAULT 1,"endsAt" TIMESTAMP(3) NOT NULL,"status" TEXT NOT NULL DEFAULT 'ACTIVE',"createdBy" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"endedAt" TIMESTAMP(3),CONSTRAINT "Giveaway_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Giveaway_messageId_key" ON "Giveaway"("messageId");
CREATE INDEX "Giveaway_status_endsAt_idx" ON "Giveaway"("status","endsAt");
CREATE TABLE "ReactionRole" ("id" TEXT NOT NULL,"guildId" TEXT NOT NULL,"channelId" TEXT NOT NULL,"messageId" TEXT NOT NULL,"emoji" TEXT NOT NULL,"roleId" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "ReactionRole_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "ReactionRole_messageId_emoji_key" ON "ReactionRole"("messageId","emoji");
CREATE INDEX "ReactionRole_guildId_messageId_idx" ON "ReactionRole"("guildId","messageId");
CREATE TABLE "AuditGuardEvent" ("id" TEXT NOT NULL,"guildId" TEXT NOT NULL,"actorId" TEXT NOT NULL,"action" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "AuditGuardEvent_pkey" PRIMARY KEY ("id"));
CREATE INDEX "AuditGuardEvent_guildId_actorId_action_createdAt_idx" ON "AuditGuardEvent"("guildId","actorId","action","createdAt");
CREATE TABLE "TicketTranscript" ("id" TEXT NOT NULL,"ticketId" TEXT NOT NULL,"guildId" TEXT NOT NULL,"channelId" TEXT NOT NULL,"content" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "TicketTranscript_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "TicketTranscript_ticketId_key" ON "TicketTranscript"("ticketId");
CREATE INDEX "TicketTranscript_guildId_createdAt_idx" ON "TicketTranscript"("guildId","createdAt");
