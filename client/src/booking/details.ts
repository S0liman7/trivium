import type { Person } from '../lib/api';

export type Contact = { email: string; phone: string };

const LATIN_NAME = /^\p{Script=Latin}[\p{Script=Latin}\p{M} .'’-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d ()-]{7,20}$/;

/**
 * Checks the form before going on to the payment. The server checks everything again when booking,
 * and uses the same field names ("passengers.0.firstName"), so its answers fit in this form too.
 */
export function checkDetails(people: Person[], contact: Contact): Record<string, string> {
  const errors: Record<string, string> = {};
  const checkName = (field: string, name: string, missing: string) => {
    if (!name.trim()) errors[field] = missing;
    else if (name.trim().length > 60) errors[field] = 'Use at most 60 letters.';
    else if (!LATIN_NAME.test(name.trim())) errors[field] = 'Use Latin letters, as on the ID card or passport.';
  };
  people.forEach((person, i) => {
    checkName(`passengers.${i}.firstName`, person.firstName, 'Enter the first name.');
    checkName(`passengers.${i}.lastName`, person.lastName, 'Enter the last name.');
  });
  if (!EMAIL.test(contact.email.trim())) errors['contact.email'] = 'Enter a valid email address.';
  if (contact.phone.trim() && !PHONE.test(contact.phone.trim())) errors['contact.phone'] = 'Enter a valid phone number.';
  return errors;
}

/** "Ayşe Nur Kaya" -> first name "Ayşe Nur", last name "Kaya" */
export function splitName(name: string): Person {
  const words = name.trim().split(/\s+/);
  const lastName = words.length > 1 ? words.pop()! : '';
  return { firstName: words.join(' '), lastName };
}
