-- CreateTable
CREATE TABLE "User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PASSENGER',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Station" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Route" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "fromId" INTEGER NOT NULL,
    "toId" INTEGER NOT NULL,
    "distanceKm" INTEGER NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "basePriceKurus" INTEGER NOT NULL,
    CONSTRAINT "Route_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Station" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Route_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Station" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Train" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Carriage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "trainId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "seatClass" TEXT NOT NULL,
    CONSTRAINT "Carriage_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Seat" (
    "trainId" INTEGER NOT NULL,
    "id" TEXT NOT NULL,
    "carriageId" INTEGER NOT NULL,
    "row" INTEGER NOT NULL,
    "letter" TEXT NOT NULL,
    "position" TEXT NOT NULL,

    PRIMARY KEY ("trainId", "id"),
    CONSTRAINT "Seat_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Seat_carriageId_fkey" FOREIGN KEY ("carriageId") REFERENCES "Carriage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Trip" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "routeId" INTEGER NOT NULL,
    "trainId" INTEGER NOT NULL,
    "departureAt" DATETIME NOT NULL,
    "arrivalAt" DATETIME NOT NULL,
    "basePriceKurus" INTEGER NOT NULL,
    CONSTRAINT "Trip_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Trip_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SeatClaim" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tripId" INTEGER NOT NULL,
    "trainId" INTEGER NOT NULL,
    "seatId" TEXT NOT NULL,
    "seatClass" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "priceKurus" INTEGER NOT NULL,
    "holdExpiresAt" DATETIME,
    "bookingId" INTEGER,
    CONSTRAINT "SeatClaim_tripId_trainId_fkey" FOREIGN KEY ("tripId", "trainId") REFERENCES "Trip" ("id", "trainId") ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT "SeatClaim_trainId_seatId_fkey" FOREIGN KEY ("trainId", "seatId") REFERENCES "Seat" ("trainId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SeatClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SeatClaim_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reference" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "totalKurus" INTEGER NOT NULL,
    "requestId" TEXT,
    "createdAt" DATETIME NOT NULL,
    "cancelledAt" DATETIME,
    CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Passenger" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    CONSTRAINT "Passenger_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "passengerId" INTEGER NOT NULL,
    "tripId" INTEGER NOT NULL,
    "seatId" TEXT NOT NULL,
    "seatClass" TEXT NOT NULL,
    "priceKurus" INTEGER NOT NULL,
    CONSTRAINT "Ticket_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Ticket_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "Passenger" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Ticket_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Station_code_key" ON "Station"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Route_fromId_toId_key" ON "Route"("fromId", "toId");

-- CreateIndex
CREATE UNIQUE INDEX "Train_code_key" ON "Train"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Carriage_trainId_number_key" ON "Carriage"("trainId", "number");

-- CreateIndex
CREATE INDEX "Seat_carriageId_idx" ON "Seat"("carriageId");

-- CreateIndex
CREATE INDEX "Trip_routeId_departureAt_idx" ON "Trip"("routeId", "departureAt");

-- CreateIndex
CREATE INDEX "Trip_departureAt_idx" ON "Trip"("departureAt");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_id_trainId_key" ON "Trip"("id", "trainId");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_trainId_departureAt_key" ON "Trip"("trainId", "departureAt");

-- CreateIndex
CREATE INDEX "SeatClaim_bookingId_idx" ON "SeatClaim"("bookingId");

-- CreateIndex
CREATE INDEX "SeatClaim_userId_idx" ON "SeatClaim"("userId");

-- CreateIndex
CREATE INDEX "SeatClaim_state_holdExpiresAt_idx" ON "SeatClaim"("state", "holdExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SeatClaim_tripId_seatId_key" ON "SeatClaim"("tripId", "seatId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_reference_key" ON "Booking"("reference");

-- CreateIndex
CREATE INDEX "Booking_createdAt_idx" ON "Booking"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_userId_requestId_key" ON "Booking"("userId", "requestId");

-- CreateIndex
CREATE INDEX "Passenger_bookingId_idx" ON "Passenger"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_code_key" ON "Ticket"("code");

-- CreateIndex
CREATE INDEX "Ticket_bookingId_idx" ON "Ticket"("bookingId");

-- CreateIndex
CREATE INDEX "Ticket_tripId_idx" ON "Ticket"("tripId");

