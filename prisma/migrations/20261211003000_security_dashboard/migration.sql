ALTER TABLE "GuildConfig"
  ADD COLUMN "raidLastTriggeredAt" TIMESTAMP(3),
  ADD COLUMN "antiNukeLastTriggeredAt" TIMESTAMP(3);
ALTER TABLE "AuditGuardEvent" ADD COLUMN "auditEntryId" TEXT;
CREATE UNIQUE INDEX "AuditGuardEvent_auditEntryId_key" ON "AuditGuardEvent"("auditEntryId");
DROP INDEX "AuditGuardEvent_guildId_actorId_action_createdAt_idx";
CREATE INDEX "AuditGuardEvent_guildId_actorId_createdAt_idx" ON "AuditGuardEvent"("guildId","actorId","createdAt");
