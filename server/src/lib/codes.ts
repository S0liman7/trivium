import { randomInt } from 'node:crypto';

// No 0/O, 1/I/L or U: easy to read out loud and to type on a phone.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomCode(length: number): string {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

/** What a passenger quotes, such as TR-7K4M9QXR. */
export const bookingReference = () => `TR-${randomCode(8)}`;

/** What the QR code on a ticket holds. Long enough that it cannot be guessed. */
export const ticketCode = () => `TRV${randomCode(20)}`;
