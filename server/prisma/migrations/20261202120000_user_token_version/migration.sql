-- AlterTable: per-user session version, embedded in the JWT and checked on every request.
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
