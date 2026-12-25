-- AlterTable
ALTER TABLE "Station" ADD COLUMN "latitude" REAL;
ALTER TABLE "Station" ADD COLUMN "longitude" REAL;

-- Sample stations from before get their place on the map.
UPDATE "Station" SET "latitude" = 40.99, "longitude" = 29.04 WHERE "code" = 'IST';
UPDATE "Station" SET "latitude" = 39.78, "longitude" = 30.51 WHERE "code" = 'ESK';
UPDATE "Station" SET "latitude" = 39.94, "longitude" = 32.84 WHERE "code" = 'ANK';
UPDATE "Station" SET "latitude" = 37.87, "longitude" = 32.48 WHERE "code" = 'KON';
UPDATE "Station" SET "latitude" = 38.42, "longitude" = 27.14 WHERE "code" = 'IZM';
