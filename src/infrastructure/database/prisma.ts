import { PrismaClient } from "@prisma/client";

// Đảm bảo chỉ có một instance Prisma Client duy nhất chạy trong chế độ development
// để tránh cạn kiệt connection pool do hot reload.
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
