import type { Role, SeatClass } from '@prisma/client';

/** The sample stations, trains and timetable. Times are station time; prices are in lira. */

export const ACCOUNTS: { name: string; email: string; password: string; role: Role }[] = [
  { name: 'Station Admin', email: 'admin@trivium.test', password: 'Admin123!', role: 'ADMIN' },
  { name: 'Deniz Yılmaz', email: 'passenger@trivium.test', password: 'Passenger123!', role: 'PASSENGER' },
];

export const STATIONS = [
  { code: 'IST', city: 'Istanbul', name: 'Istanbul Söğütlüçeşme', latitude: 40.99, longitude: 29.04 },
  { code: 'ESK', city: 'Eskişehir', name: 'Eskişehir', latitude: 39.78, longitude: 30.51 },
  { code: 'ANK', city: 'Ankara', name: 'Ankara', latitude: 39.94, longitude: 32.84 },
  { code: 'KON', city: 'Konya', name: 'Konya', latitude: 37.87, longitude: 32.48 },
  { code: 'IZM', city: 'İzmir', name: 'İzmir Basmane', latitude: 38.42, longitude: 27.14 },
];

/** Each connection runs both ways. */
export const CONNECTIONS = [
  { between: ['IST', 'ANK'], distanceKm: 533, durationMinutes: 240, priceLira: 950 },
  { between: ['IST', 'KON'], distanceKm: 641, durationMinutes: 255, priceLira: 1100 },
  { between: ['IST', 'ESK'], distanceKm: 288, durationMinutes: 150, priceLira: 620 },
  { between: ['ESK', 'ANK'], distanceKm: 245, durationMinutes: 85, priceLira: 420 },
  { between: ['ANK', 'IZM'], distanceKm: 824, durationMinutes: 750, priceLira: 880 },
] as const;

/** Carriage 1 is first class (27 seats), carriages 2 to 4 are standard class (48 seats each). */
export const CARRIAGES: SeatClass[] = ['FIRST', 'STANDARD', 'STANDARD', 'STANDARD'];

/** An arrival that is earlier than the departure is on the next day. */
type Leg = [from: string, to: string, departs: string, arrives: string];

// These two trains swap ends every night, so İzmir has a train in both directions every day.
const FROM_ANKARA: Leg[] = [
  ['ANK', 'ESK', '09:30', '10:55'],
  ['ESK', 'IST', '11:30', '14:00'],
  ['IST', 'ESK', '14:45', '17:15'],
  ['ESK', 'ANK', '17:50', '19:15'],
  ['ANK', 'IZM', '20:00', '08:30'],
];
const FROM_IZMIR: Leg[] = [['IZM', 'ANK', '19:45', '08:15']];

/** What each train does on a day. Every train starts where it ended the evening before. */
export const TRAINS: { code: string; name: string; legs: (dayNumber: number) => Leg[] }[] = [
  {
    code: 'TR-01',
    name: 'Boğaziçi',
    legs: () => [
      ['IST', 'ANK', '06:00', '10:00'],
      ['ANK', 'IST', '10:40', '14:40'],
      ['IST', 'KON', '15:20', '19:35'],
      ['KON', 'IST', '20:15', '00:30'],
    ],
  },
  {
    code: 'TR-02',
    name: 'Anadolu',
    legs: () => [
      ['ANK', 'IST', '07:00', '11:00'],
      ['IST', 'ANK', '11:45', '15:45'],
      ['ANK', 'IST', '16:30', '20:30'],
      ['IST', 'ANK', '22:00', '05:30'],
    ],
  },
  { code: 'TR-03', name: 'Ege', legs: (day) => (day % 2 === 0 ? FROM_ANKARA : FROM_IZMIR) },
  { code: 'TR-04', name: 'Efes', legs: (day) => (day % 2 === 0 ? FROM_IZMIR : FROM_ANKARA) },
];

export const TIMETABLE_DAYS = 30;
