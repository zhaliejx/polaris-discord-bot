CREATE TABLE "TempVoiceConfig" (
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "categoryId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TempVoiceConfig_pkey" PRIMARY KEY ("guildId")
);
CREATE TABLE "TempVoiceRoom" (
  "channelId" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TempVoiceRoom_pkey" PRIMARY KEY ("channelId")
);
CREATE INDEX "TempVoiceRoom_guildId_ownerId_idx" ON "TempVoiceRoom"("guildId", "ownerId");
CREATE TABLE "ScheduledPost" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "intervalMinutes" INTEGER NOT NULL,
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ScheduledPost_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ScheduledPost_enabled_nextRunAt_idx" ON "ScheduledPost"("enabled", "nextRunAt");
CREATE INDEX "ScheduledPost_guildId_createdAt_idx" ON "ScheduledPost"("guildId", "createdAt");
CREATE TABLE "BumpReminder" (
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "intervalMinutes" INTEGER NOT NULL,
  "nextReminderAt" TIMESTAMP(3) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BumpReminder_pkey" PRIMARY KEY ("guildId")
);
CREATE INDEX "BumpReminder_enabled_nextReminderAt_idx" ON "BumpReminder"("enabled", "nextReminderAt");
CREATE TABLE "VanityRoleConfig" (
  "guildId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VanityRoleConfig_pkey" PRIMARY KEY ("guildId")
);
CREATE TABLE "InviteAttribution" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inviterId" TEXT NOT NULL,
  "inviteCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InviteAttribution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "InviteAttribution_guildId_userId_key" ON "InviteAttribution"("guildId", "userId");
CREATE INDEX "InviteAttribution_guildId_inviterId_createdAt_idx" ON "InviteAttribution"("guildId", "inviterId", "createdAt");
