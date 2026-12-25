import type { Ticket, Trip } from '../lib/api';
import { CLASS_NAME, count, money, POSITION_NAME, showDate, showDateAndYear } from '../lib/format';
import { capitals, FONT } from '../train3d/lettering';
import type { Drawable } from '../train3d/lettering';
import { qrSquares } from './QrCode';

const INK = '#15181c';
const STEEL = '#4b5359';
const YELLOW = '#f5b700';
const MARGIN = 76;
/** Where the stub begins: the model has a row of small holes there. From behind it is on the other side. */
const TEAR = 1496;

/** Paper with the world printed on it, and the platform edge along the top. */
function drawPaper({ context: c, width, height }: Drawable, world: string): void {
  c.fillStyle = '#fdfcf8';
  c.fillRect(0, 0, width, height);
  c.save();
  c.scale(width / 27977, width / 27977);
  c.translate(0, -1400);
  c.fillStyle = '#f0ede2';
  c.fill(new Path2D(world));
  c.restore();
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, width, 46);
  c.fillStyle = 'rgb(21 24 28 / 0.22)';
  for (let x = 23; x < width; x += 46) {
    c.beginPath();
    c.arc(x, 23, 10, 0, 7);
    c.fill();
  }
}

type Words = { size: number; weight?: 500 | 600; colour?: string; width?: number; align?: CanvasTextAlign };

function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, { size, weight = 600, colour = INK, width = 2000, align = 'left' }: Words): void {
  c.font = `${weight} ${size}px ${FONT}`;
  c.fillStyle = colour;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(text, x, y, width);
}

/** Large letters: on a phone the ticket is only a hand wide. */
export function drawFront(side: Drawable, trip: Trip, ticket: Ticket, world: string): void {
  const { context: c, width } = side;
  drawPaper(side, world);
  const [carriage = '', seat = ''] = ticket.seatId.split('-');
  const label = { size: 58, weight: 500, colour: STEEL } as const;

  write(c, 'Passenger', MARGIN, 120, label);
  write(c, `${ticket.passenger.firstName} ${ticket.passenger.lastName}`, MARGIN, 236, { size: 128, width: TEAR - 2 * MARGIN });

  for (const [title, place, moment, x] of [['Leaves', trip.from, trip.departure, MARGIN], ['Arrives', trip.to, trip.arrival, 800]] as const) {
    write(c, title, x, 334, label);
    write(c, moment.time, x - 6, 506, { size: 206 });
    write(c, capitals(place.city), x, 618, { size: 112, width: 620 });
    write(c, showDateAndYear(moment.date), x, 694, { size: 64, weight: 500 });
  }
  if (trip.dayOffset > 0) {
    c.font = `600 64px ${FONT}`;
    const text = `+${count(trip.dayOffset, 'day')}`;
    const wide = c.measureText(text).width;
    c.fillStyle = YELLOW;
    c.fillRect(1250, 440, wide + 32, 74);
    write(c, text, 1266, 500, { size: 64 });
  }
  // An arrow between the times.
  Object.assign(c, { strokeStyle: INK, lineWidth: 14, lineCap: 'square' });
  c.stroke(new Path2D('M560 436h140M656 384l52 52-52 52'));

  c.fillStyle = '#d3d2ca';
  c.fillRect(MARGIN, 732, TEAR - 2 * MARGIN, 5);
  const facts = [`${trip.train.code} ${trip.train.name}`, CLASS_NAME[ticket.seatClass], `${POSITION_NAME[ticket.position]} seat`, money(ticket.priceKurus)];
  write(c, facts.join('     '), MARGIN, 818, { size: 68, weight: 500, width: TEAR - 2 * MARGIN });

  const middle = (TEAR + width) / 2;
  for (const [title, value, y] of [['Carriage', carriage, 200], ['Seat', seat, 520]] as const) {
    write(c, title, middle, y, { ...label, size: 66, align: 'center' });
    write(c, value, middle, y + 226, { size: 280, align: 'center', width: width - TEAR - 60 });
  }
}

export function drawBack(side: Drawable, trip: Trip, ticket: Ticket, world: string): void {
  const { context: c, width, height } = side;
  drawPaper(side, world);
  const squares = qrSquares(ticket.code);
  const dot = Math.floor(706 / squares.length);
  const size = dot * squares.length;
  const [left, top] = [Math.round((width - size) / 2), 66];
  c.fillStyle = '#fff';
  c.fillRect(left, top, size, size);
  c.fillStyle = '#000';
  squares.forEach((row, y) => row.forEach((isDark, x) => isDark && c.fillRect(left + x * dot, top + y * dot, dot, dot)));
  write(c, ticket.code, width / 2, height - 36, { size: 60, weight: 500, width: size, align: 'center' });

  write(c, 'Trivium', MARGIN, 176, { size: 104 });
  ['Show this code', 'to the conductor.'].forEach((text, i) => write(c, text, MARGIN, 290 + i * 78, { size: 66, weight: 500 }));
  ['A demonstration project,', 'not valid for real travel.'].forEach((text, i) => write(c, text, MARGIN, height - 96 + i * 58, { size: 47, weight: 500, colour: STEEL }));

  const right = width - MARGIN;
  write(c, ticket.seatId, right, 236, { size: 190, align: 'right' });
  write(c, `${trip.departure.time} to ${trip.to.city}`, right, 340, { size: 76, align: 'right', width: 520 });
  write(c, showDate(trip.departure.date), right, 424, { size: 68, weight: 500, align: 'right' });
  write(c, `${ticket.passenger.firstName} ${ticket.passenger.lastName}`, right, height - 38, { size: 60, weight: 500, align: 'right', width: 520 });
}
