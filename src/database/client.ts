// © Shun - Polaris Dev All rights reserve
import { PrismaClient } from "@prisma/client";

/** Shared Prisma client; services import this module instead of the application entry point. */
export const prisma = new PrismaClient();
