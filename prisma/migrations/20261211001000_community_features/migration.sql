ALTER TABLE "GuildConfig" ADD COLUMN "suggestionChannelId" TEXT;

CREATE TABLE "Suggestion" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Suggestion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Suggestion_messageId_key" ON "Suggestion"("messageId");
CREATE INDEX "Suggestion_guildId_status_createdAt_idx" ON "Suggestion"("guildId", "status", "createdAt");
