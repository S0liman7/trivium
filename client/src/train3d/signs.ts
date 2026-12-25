import { MeshBasicMaterial } from 'three';
import type { Place, Trip } from '../lib/api';
import { capitals, drawable, FONT } from './lettering';

/** Something on the platform that lights up and shows text. */
function screen(width: number, height: number) {
  const face = drawable(width, height);
  return { ...face, material: new MeshBasicMaterial({ map: face.texture, toneMapped: false }) };
}

/** The sizes the models were made for. */
export const board = screen(2048, 590);
export const sign = screen(1536, 348);

export function drawSign({ name, city }: Place): void {
  const { context: c, width, height } = sign;
  const rest = name.replace(city, '').trim();
  c.fillStyle = '#f6f5ef';
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#f5b700';
  c.fillRect(0, height - 26, width, 26);
  c.fillStyle = '#15181c';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `600 ${rest ? 190 : 230}px ${FONT}`;
  c.fillText(capitals(city), width / 2, rest ? 122 : 172, width - 120);
  if (rest) {
    c.font = `500 92px ${FONT}`;
    c.fillText(rest, width / 2, 258, width - 120);
  }
  sign.texture.needsUpdate = true;
}

const ROWS = 4;
const COLUMNS = { time: 56, to: 456, train: 1130, arrives: 1660 };

/** The same departure board as on the home page. */
export function drawBoard(departures: Trip[]): void {
  const { context: c, width, height } = board;
  c.fillStyle = '#0d1013';
  c.fillRect(0, 0, width, height);
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = `500 58px ${FONT}`;
  c.fillStyle = 'rgb(255 246 228 / 0.7)';
  for (const [text, x] of [['Leaves', COLUMNS.time], ['To', COLUMNS.to], ['Train', COLUMNS.train], ['Arrives', COLUMNS.arrives]] as const) c.fillText(text, x, 62);
  departures.slice(0, ROWS).forEach((trip, row) => {
    const y = 172 + row * 116;
    drawTime(c, trip.departure.time, COLUMNS.time, y);
    flap(c, COLUMNS.to, y, 600);
    c.textAlign = 'left';
    c.font = `600 88px ${FONT}`;
    c.fillStyle = '#fff6e4';
    c.fillText(capitals(trip.to.city), COLUMNS.to + 24, y + 5, 552);
    c.font = `500 72px ${FONT}`;
    c.fillText(`${trip.train.code} ${trip.train.name}`, COLUMNS.train, y + 5, 480);
    drawTime(c, trip.arrival.time, COLUMNS.arrives, y);
  });
  board.texture.needsUpdate = true;
}

const CARD = { width: 66, height: 98 };

function flap(c: CanvasRenderingContext2D, x: number, y: number, width = CARD.width): void {
  c.fillStyle = '#1d2023';
  c.fillRect(x, y - CARD.height / 2, width, CARD.height / 2);
  c.fillStyle = '#292d31';
  c.fillRect(x, y, width, CARD.height / 2);
  c.fillStyle = '#0a0c0e';
  c.fillRect(x, y - 1.5, width, 3);
}

function drawTime(c: CanvasRenderingContext2D, time: string, left: number, y: number): void {
  c.font = `600 88px ${FONT}`;
  c.textAlign = 'center';
  let x = left;
  for (const letter of time) {
    const width = letter === ':' ? 34 : CARD.width;
    if (letter !== ':') flap(c, x, y);
    c.fillStyle = '#fff6e4';
    c.fillText(letter, x + width / 2, y + (letter === ':' ? -2 : 5));
    x += width + 6;
  }
}
