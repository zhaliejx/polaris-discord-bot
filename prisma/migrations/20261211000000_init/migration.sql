CREATE TABLE "GuildConfig" (
  "id" TEXT NOT NULL,
  "prefix" TEXT NOT NULL DEFAULT '!',
  "logChannelId" TEXT,
  "welcomeChannelId" TEXT,
  "ticketCategoryId" TEXT,
  "staffRoleId" TEXT,
  "modRoleIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
  "aiSystemPrompt" TEXT,
  "automodEnabled" BOOLEAN NOT NULL DEFAULT true,
  "automodBlockInvites" BOOLEAN NOT NULL DEFAULT true,
  "automodMentionLimit" INTEGER NOT NULL DEFAULT 6,
  "automodTimeoutSeconds" INTEGER NOT NULL DEFAULT 60,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GuildConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ModerationCase" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "moderatorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModerationCase_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ModerationCase_guildId_targetId_createdAt_idx" ON "ModerationCase"("guildId", "targetId", "createdAt");

CREATE TABLE "Ticket" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "openerId" TEXT NOT NULL,
  "subject" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "closedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Ticket_channelId_key" ON "Ticket"("channelId");
CREATE INDEX "Ticket_guildId_status_idx" ON "Ticket"("guildId", "status");

CREATE TABLE "AutomodRule" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "config" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutomodRule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AutomodRule_guildId_enabled_idx" ON "AutomodRule"("guildId", "enabled");

CREATE TABLE "AiConversation" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "messages" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiConversation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AiConversation_guildId_userId_key" ON "AiConversation"("guildId", "userId");
