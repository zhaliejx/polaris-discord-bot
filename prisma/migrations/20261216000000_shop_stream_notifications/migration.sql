CREATE TABLE "UserInventory" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserInventory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserInventory_guildId_userId_itemId_key" ON "UserInventory"("guildId", "userId", "itemId");
CREATE INDEX "UserInventory_guildId_userId_idx" ON "UserInventory"("guildId", "userId");
CREATE TABLE "StreamSubscription" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "streamer" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "isLive" BOOLEAN NOT NULL DEFAULT false,
  "lastContentId" TEXT,
  "lastCheckedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StreamSubscription_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StreamSubscription_guildId_platform_url_key" ON "StreamSubscription"("guildId", "platform", "url");
CREATE INDEX "StreamSubscription_enabled_platform_idx" ON "StreamSubscription"("enabled", "platform");
