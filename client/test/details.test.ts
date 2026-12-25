import { describe, expect, it } from 'vitest';
import { checkDetails, splitName } from '../src/booking/details';

const contact = { email: 'ayse@example.com', phone: '' };
const problems = (firstName: string, lastName = 'Kaya', other = contact) => Object.keys(checkDetails([{ firstName, lastName }], other));

describe('passenger details', () => {
  it('accepts the names people really have, also when a keyboard sends the accent as a separate sign', () => {
    for (const name of ['Şule', 'İbrahim', 'Ayşe Nur', 'Jean-Pierre', 'O’Brien', "D'Angelo", 'Nguyễn', 'J.', 'Şule'.normalize('NFD')]) expect(problems(name), name).toEqual([]);
  });

  it('asks for Latin letters, as on the ID card', () => {
    for (const name of ['سليمان', 'Иван', '李', 'R2D2', '<b>Ali</b>', '-Ali']) expect(problems(name), name).toEqual(['passengers.0.firstName']);
  });

  it('points at every field that is wrong, with the names the server uses too', () => {
    const errors = checkDetails([{ firstName: 'Ali', lastName: 'Can' }, { firstName: ' ', lastName: 'x'.repeat(61) }], { email: 'ali@', phone: '12' });
    expect(Object.keys(errors)).toEqual(['passengers.1.firstName', 'passengers.1.lastName', 'contact.email', 'contact.phone']);
  });

  it('does not need a phone number, but checks one that is given', () => {
    expect(problems('Ali', 'Can', { ...contact, phone: '+90 (212) 555-01-23' })).toEqual([]);
    expect(problems('Ali', 'Can', { ...contact, phone: 'call me' })).toEqual(['contact.phone']);
  });

  it('splits the account name to fill in the first passenger', () => {
    expect(splitName('Ayşe Nur Kaya')).toEqual({ firstName: 'Ayşe Nur', lastName: 'Kaya' });
    expect(splitName('  Madonna ')).toEqual({ firstName: 'Madonna', lastName: '' });
    expect(splitName('')).toEqual({ firstName: '', lastName: '' });
  });
});
