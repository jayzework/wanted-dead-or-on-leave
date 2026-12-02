-- AlterTable
ALTER TABLE "WantedPoster" ADD COLUMN     "reportedLastSeenAt" TIMESTAMP(3),
ADD COLUMN     "reportedLastSeenLocation" VARCHAR(160);

-- Backfill: the best available baseline for existing posters is their current last-seen details.
UPDATE "WantedPoster" SET "reportedLastSeenAt" = "lastSeenAt", "reportedLastSeenLocation" = "lastSeenLocation";
