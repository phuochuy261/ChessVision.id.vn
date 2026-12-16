-- Run before "prisma db push" at startup. Changes that db push would only make
-- with --accept-data-loss are applied here instead, idempotently, so the push
-- itself never needs that flag (which would also allow real data loss later).

-- Login names (nullable: older accounts set one in Settings; NULLs never clash).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_key" ON "users"("username");
