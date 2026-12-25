# Trivium

A train reservation web app. Search for a train, walk through it in 3D, choose your exact seat, pay
(practice only, no real money) and get a ticket with a QR code. Administrators plan the trains and see
how well they sell.

![The home page: a train stands at the platform in front of a map of the world, below the search form](docs/home.jpg)

| The trains, on a departure board | Choosing a seat in the 3D train |
|---|---|
| ![Trains from Istanbul to Ankara with their times and prices in split flaps](docs/trains.jpg) | ![A carriage without its roof: free seats are white, booked seats dark, the chosen seats yellow](docs/seats.jpg) |
| **The view from that seat** | **The way on the map** |
| ![The platform with its clock and benches, seen through the window next to the seat](docs/view.jpg) | ![A small train on its way from Istanbul to Ankara](docs/trip.jpg) |
| **The ticket, which turns to its QR code** | **How well the trains sell, for administrators** |
| ![A paper ticket in 3D with passenger, times, carriage and seat](docs/ticket.jpg) | ![The overview with revenue, occupancy, seats sold and a chart for each day](docs/admin.jpg) |

The people and bookings in these pictures are made up.

The site is built with React 19, TypeScript, Vite, Tailwind CSS 4 and React Three Fiber 9. The server is
built with Node.js, Express 5, Prisma and SQLite.

## Start it

You need Node.js 22.22 or newer.

```
git clone https://github.com/S0liman7/trivium.git
cd trivium
npm install
npm start
```

On Windows you can double-click `start-trivium.cmd` instead of the last two lines. The first start
creates the database with the sample data. Then open http://localhost:5180. Every start adds the missing
days, so there are always 30 days of trips.

| Sample account | Password | For |
|---|---|---|
| passenger@trivium.test | Passenger123! | Booking |
| admin@trivium.test | Admin123! | The admin panel |

You can also register your own account on the site.

### To change the code

Use `npm run dev` instead of `npm start`. Changes then show up at once, at the same address. `npm start`
and the start files build the finished site first and run that. It loads faster, and shows changes only
after the next start. Only one of them can run at a time.

### On a phone

Double-click `start-trivium-phone.cmd`, or run `npm start -- --host`. The window of the start file
shows an address and a QR code to scan with a phone on the same Wi-Fi. If Windows asks, allow access for
private networks. Everybody on that Wi-Fi can open the site then, so use it at home. The normal start
keeps the site on this computer only.

## The admin panel

Log in with an administrator's account and choose "Admin" at the top.

| Page | What it is for |
|---|---|
| Overview | How full the trains are and what they earn, day by day and for each route |
| Trips | All trains of a day. Add, change or remove a trip |
| Bookings | Everybody's bookings. Search by reference, name or email address |
| Stations | Stations on the map |
| Routes | Which stations are connected, with distance, travel time and price |
| Trains | Trains and their carriages |

The server checks these rules, not only the forms:

- As soon as somebody has a seat on a trip, only the price of the trip can change. Seats that are
  already booked keep their price.
- A trip that has left can't be changed any more. A train can't be on two trips at the same time, and a
  trip lasts 48 hours at most.
- Nothing that is still in use can be removed, such as a station with routes.
- Administrators can see bookings, but not cancel them. Only the passenger can do that.

To make your own account an administrator, register on the site and then run
`npm run make-admin you@example.com`.

## Test it

Double-click `run-tests.cmd`, or run `npm test`. The server tests start real servers on temporary
databases, so your own data is not touched and the site may keep running.

## Where things are

| Folder | What it holds |
|---|---|
| `client/src/home/` | The home page with the next train |
| `client/src/search/` | Search form, results on the departure board, filters |
| `client/src/trip/` | The page of one trip, with the train on the map |
| `client/src/booking/` | Seat map, passengers, payment. `useSeatPicker.ts` holds the rules for choosing a seat |
| `client/src/tickets/` | Ticket with QR code, my bookings, cancelling |
| `client/src/train3d/` | What the 3D scenes share, and the seat picker |
| `client/src/admin/` | The admin panel |
| `client/src/account/` | Log in and register |
| `client/src/board/` | The split flaps |
| `client/public/models/` | The 3D models |
| `server/prisma/` | Database tables and migrations |
| `server/src/services/` | The rules: `holds.ts`, `bookings.ts`, `trips.ts`, `timetable.ts`, … |
| `server/src/routes/` | The API addresses |
| `server/src/seed/sample-data.ts` | Stations, trains and timetable |
| `server/src/site.ts` | Hands out the finished site when it runs with `npm start` |
| `client/test/`, `server/test/` | The automated tests |
| `docs/` | The pictures on this page |

## How double booking is prevented

A seat that is held or booked has one row in the `SeatClaim` table. The database allows only one row
for each trip and seat (`@@unique([tripId, seatId])`). Booking happens in a transaction, so all seats
of a booking succeed together or nothing is saved. Cancelling deletes that booking's rows and keeps
the booking and its tickets as history.

Choosing a seat holds it for 10 minutes. The seat map asks the server for news every 4 seconds, so
seats taken by others appear by themselves.

## The 3D scenes

| Scene | What it shows | Without 3D |
|---|---|---|
| Home page, `home/Walk3D.tsx` | The next train from the chosen station pulls in. Scrolling takes the camera from stop to stop: the nose, first class, standard class and the view from a seat. It always goes all the way to a stop, wherever the scrolling ends | The signs with the same facts |
| Choosing seats, `train3d/Train3D.tsx` | The whole train, one carriage with its roof and near wall faded out, and the view from a seat | The seat map |
| Trip page, `trip/Ride3D.tsx` | A small train runs across the map, from station to station. It bends with the line | A flat map with the same train |
| Ticket, `tickets/Ticket3D.tsx` | A paper ticket. Tap or drag it to turn it to its QR code | The flat ticket |

- The version without 3D takes over when the browser has no WebGL, when a file can't be loaded, or when
  the graphics chip stops. If only the platform can't be loaded, the train stands there without it.
- Seats and tickets have a switch between 3D and flat. The last choice is remembered on the device.
- With "reduce motion" turned on in the system, nothing moves by itself. The pictures simply change.

In the seat picker, click a carriage to look inside and a seat to choose it. Drag the picture to look
around, or use the arrow buttons. Escape goes one step back. It does the same as the seat map, because
both use `useSeatPicker.ts`. It also holds the seats of the map, invisible, for the keyboard and for
screen readers.

What the scenes share is in `client/src/train3d/`:

| File | What it does |
|---|---|
| `Picture.tsx` | The canvas that every scene is drawn on |
| `Cars.tsx`, `Seats.tsx`, `Station.tsx`, `Light.tsx` | What is in the picture |
| `views.ts`, `CameraRig.tsx` | Where the camera stands, and how it flies from view to view |
| `signs.ts`, `lettering.ts` | The live texts on the station signs and departure boards |
| `models.ts`, `files.ts` | Load the `.glb` files |
| `join.ts` | Makes a few large parts out of the many small ones in those files |
| `reflections.ts`, `reflections.bin` | What shiny paint reflects |

### What keeps it fast

- A scene is only downloaded when it is needed. The search form and the text never wait for it.
- A picture is only drawn when something has changed, and the shadows only when they are different.
- The models have a part for every paint, 48 in one carriage. After loading, the parts that always stay
  together are joined in memory, which saves two thirds of the drawing commands. The files stay as they
  are. A part that shall move by itself has to be in `OWN_PART` in `join.ts`.
- If a graphics chip can't keep up, it draws fewer dots while something moves. A moment after everything
  stands still, the picture is sharp again. This is `KeepUp` in `Picture.tsx`.
- The reflections come from a finished file. Working them out in the browser froze the page for almost a
  second. `client/tools/reflections.html` makes the file again, if a newer `three` needs that.

Pictures per second, measured on 25 December 2026 on a laptop with Intel UHD 630 graphics. The numbers
for phones are from the same laptop, with a phone-sized window and the processor slowed down 4 times.
No real phone was measured.

| | Laptop | Phone |
|---|---|---|
| Home page | 53 to 60 | 58 to 59 |
| Choosing seats | 59 to 60 | 50 to 58. The first look into a carriage right after loading: 48 to 55 |
| Trip page | 60 | 57 |
| Ticket | 60 | 60 |

`three` stays at 0.182 for now. Newer versions print a warning with React Three Fiber 9.

## The map of the world

`client/public/world.svg` lies behind the home page, is the ground on the trip page, and is printed on
the 3D ticket. It is made from [Natural Earth](https://www.naturalearthdata.com), which is in the public
domain. `client/src/trip/world.ts` knows its scale.

A station needs its latitude and longitude to be on the map. Without them its trips have a page without
a map. The line between two stations is drawn, it is not the real railway.

## Putting it online

Trivium needs a web host that runs Node.js and keeps files, because the database is one file. Hosts
that only serve files, such as GitHub Pages, can't run it.

1. Set these on the host:

   | Setting | Value |
   |---|---|
   | `NODE_ENV` | `production`. No sample accounts are created, and logging in only works over HTTPS |
   | `JWT_SECRET` | At least 32 random characters. Keep it secret. A new one logs everybody out |
   | `DATABASE_URL` | Where the database lies, on a disk that is kept, such as `file:/data/trivium.db?connection_limit=1` |
   | `PORT` | Most hosts set this themselves |

2. Install with `npm install --include=dev`, and start with `npm start -- --host`.
3. Register on the site, then run `npm run make-admin you@example.com` on the host.

Never put your own `server/prisma/dev.db` online. It holds the sample accounts, and everybody can read
their passwords here.

Before real passengers use it, it still needs a payment company, emails with the tickets, and backups of
the database file. The timetable only grows when the site starts, or when an administrator adds trips.
