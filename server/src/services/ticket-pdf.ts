import path from 'node:path';
import PDFDocument from 'pdfkit';
import { encodeQR } from 'qr';
import { conflict } from '../lib/errors.ts';
import type { BookingView } from './bookings.ts';

// Barlow has the Turkish letters and the ₺ sign, which the fonts built into PDF readers lack.
const FONTS = path.join(import.meta.dirname, '../../assets/fonts');
const SIGN = path.join(FONTS, 'BarlowCondensed-SemiBold.ttf');
const TEXT = path.join(FONTS, 'Barlow-Medium.ttf');

const INK = '#15181c';
const STEEL = '#4b5359';
const PAVING = '#d3d2ca';
const SAFETY = '#f5b700';

const WIDTH = 595.28; // A4
const MARGIN = 42;
const TICKET = { x: MARGIN, y: 104, width: WIDTH - 2 * MARGIN, height: 316, stub: 168 };

type Leg = BookingView['legs'][number];
type Doc = PDFKit.PDFDocument;

const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const showDate = (date: string) => `${weekday.format(new Date(date))} ${fullDate.format(new Date(date))}`;
const lira = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger', minimumFractionDigits: 2 });

function write(doc: Doc, font: string, size: number, color: string, text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}) {
  doc.font(font).fontSize(size).fillColor(color).text(text, x, y, { lineBreak: false, ...options });
}

/** Long names get a smaller size instead of running into the next column. */
function writeToFit(doc: Doc, size: number, text: string, x: number, y: number, width: number) {
  doc.font(SIGN).fontSize(size);
  const fitted = Math.max(9, Math.min(size, (size * width) / doc.widthOfString(text)));
  write(doc, SIGN, fitted, INK, text, x, y + (size - fitted) * 0.85);
}

function drawPlatformEdge(doc: Doc) {
  doc.rect(0, 0, WIDTH, 24).fill(SAFETY);
  for (let x = 6; x < WIDTH; x += 12) for (const y of [6, 18]) doc.circle(x, y, 2.6).fill('#c49300');
}

function drawQr(doc: Doc, code: string, x: number, y: number, size: number) {
  const modules = encodeQR(code, 'raw', { ecc: 'medium', border: 1 });
  const step = size / modules.length;
  for (const [row, line] of modules.entries()) {
    for (const [column, dark] of line.entries()) {
      // A hair of overlap, so no white lines show between the squares.
      if (dark) doc.rect(x + column * step, y + row * step, step + 0.15, step + 0.15);
    }
  }
  doc.fill('#000');
}

function drawArrow(doc: Doc, x: number, y: number, length: number) {
  doc.moveTo(x, y).lineTo(x + length, y).moveTo(x + length - 7, y - 6).lineTo(x + length, y).lineTo(x + length - 7, y + 6);
  doc.lineWidth(2).strokeColor(INK).stroke();
}

function drawTicket(doc: Doc, booking: BookingView, { trip }: Leg, ticket: Leg['tickets'][number]) {
  const { x, y, width, height, stub } = TICKET;
  const left = x + 24;
  const stubX = x + width - stub;
  const inside = stubX - left - 20;
  const [carriage, seat] = ticket.seatId.split('-');

  doc.roundedRect(x, y, width, height, 8).lineWidth(1.5).strokeColor(INK).stroke();
  doc.moveTo(stubX, y + 10).lineTo(stubX, y + height - 10).dash(4, { space: 4 }).lineWidth(1).strokeColor(STEEL).stroke().undash();

  write(doc, TEXT, 10, STEEL, 'Passenger', left, y + 20);
  writeToFit(doc, 26, `${ticket.passenger.firstName} ${ticket.passenger.lastName}`, left, y + 32, inside);

  const half = inside / 2;
  const stops = [
    { station: trip.from, moment: trip.departure, label: 'Leaves', note: '' },
    { station: trip.to, moment: trip.arrival, label: 'Arrives', note: trip.dayOffset ? ` (+${trip.dayOffset} day${trip.dayOffset > 1 ? 's' : ''})` : '' },
  ];
  for (const [i, { station, moment, label, note }] of stops.entries()) {
    const column = left + i * (half + 10);
    write(doc, TEXT, 10, STEEL, label, column, y + 82);
    write(doc, SIGN, 40, INK, moment.time, column, y + 90);
    writeToFit(doc, 22, station.city.toLocaleUpperCase('tr'), column, y + 138, half - 14);
    write(doc, TEXT, 10, STEEL, station.name, column, y + 166, { width: half - 10, height: 13, ellipsis: true });
    write(doc, TEXT, 10, INK, showDate(moment.date) + note, column, y + 181);
  }
  drawArrow(doc, left + half - 38, y + 115, 26);

  doc.moveTo(left, y + 212).lineTo(left + inside, y + 212).lineWidth(1).strokeColor(PAVING).stroke();
  const facts: [label: string, value: string, start: number][] = [
    ['Train', trip.train.code, 0],
    ['Carriage', carriage!, 0.27],
    ['Seat', seat!, 0.47],
    ['Class', ticket.seatClass === 'FIRST' ? 'First' : 'Standard', 0.67],
  ];
  for (const [label, value, start] of facts) {
    const column = left + start * inside;
    write(doc, TEXT, 10, STEEL, label, column, y + 224);
    writeToFit(doc, 28, value, column, y + 236, inside * 0.25);
  }
  const position = ticket.position === 'WINDOW' ? 'Window seat' : 'Aisle seat';
  write(doc, TEXT, 10, STEEL, `${position}. Price ₺${lira.format(ticket.priceKurus / 100)}. Train name: ${trip.train.name}.`, left, y + 280, { width: inside, height: 12, ellipsis: true, lineBreak: true });

  const qrSize = 124;
  const qrX = stubX + (stub - qrSize) / 2;
  drawQr(doc, ticket.code, qrX, y + 24, qrSize);
  const codeLines = `${ticket.code.slice(0, 12)}\n${ticket.code.slice(12)}`;
  write(doc, TEXT, 9, STEEL, codeLines, stubX, y + 158, { width: stub, align: 'center', lineBreak: true });
  write(doc, TEXT, 10, STEEL, 'Seat', stubX, y + 200, { width: stub, align: 'center', lineBreak: true });
  write(doc, SIGN, 44, INK, ticket.seatId, stubX, y + 208, { width: stub, align: 'center', lineBreak: true });
  write(doc, TEXT, 10, STEEL, booking.reference, stubX, y + 280, { width: stub, align: 'center', lineBreak: true });
}

/** One A4 page for each passenger on each trip, so everyone can carry their own. */
export async function ticketsPdf(booking: BookingView): Promise<Buffer> {
  if (booking.status === 'CANCELLED') throw conflict('BOOKING_CANCELLED', 'This booking was cancelled, so it has no tickets.');

  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    lang: 'en',
    info: { Title: `Trivium tickets ${booking.reference}`, Author: 'Trivium' },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const tickets = booking.legs.flatMap((leg) => leg.tickets.map((ticket) => ({ leg, ticket })));
  for (const [i, { leg, ticket }] of tickets.entries()) {
    doc.addPage();
    drawPlatformEdge(doc);
    write(doc, SIGN, 26, INK, 'Trivium', MARGIN, 48);
    write(doc, TEXT, 11, STEEL, `Ticket ${i + 1} of ${tickets.length}`, MARGIN, 58, { width: WIDTH - 2 * MARGIN, align: 'right', lineBreak: true });
    drawTicket(doc, booking, leg, ticket);
    const below = TICKET.y + TICKET.height + 24;
    write(doc, TEXT, 11, INK, 'Show the code to the conductor, on paper or on your phone.', MARGIN, below);
    write(doc, TEXT, 11, STEEL, 'Trivium is a demonstration project. This ticket is not valid for real travel.', MARGIN, below + 18);
  }
  doc.end();
  return finished;
}
