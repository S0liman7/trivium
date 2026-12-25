import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import type { SeatClass } from '@prisma/client';
import { seatsInCarriage } from '../src/domain/seat-layout.ts';

const MODELS = path.join(import.meta.dirname, '../../client/public/models');

type Node = { name?: string; extras?: { seat: string; row: number; letter: string; position: string } };

/** Reads the node list out of a .glb file: a 12-byte header, then a block of JSON. */
function nodesIn(file: string): Node[] {
  const glb = readFileSync(path.join(MODELS, file));
  expect(glb.toString('ascii', 0, 4)).toBe('glTF');
  return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))).nodes;
}

describe('The seats in the database are the seats in the 3D models', () => {
  const files: [SeatClass, string, number][] = [
    ['FIRST', 'carriage-first.glb', 27],
    ['STANDARD', 'carriage-standard.glb', 48],
  ];
  test.each(files)('%s class: %s has the same %i seats', (seatClass, file, count) => {
    const inModel = nodesIn(file).filter((node) => node.name?.startsWith('Seat_'));
    const inDatabase = seatsInCarriage(seatClass).map(({ row, letter, position }) => ({
      name: `Seat_${row}${letter}`,
      extras: { seat: `${row}${letter}`, row, letter, position: position.toLowerCase() },
    }));
    expect(inDatabase).toHaveLength(count);
    expect(inModel.map(({ name, extras }) => ({ name, extras }))).toEqual(inDatabase);
  });
});
