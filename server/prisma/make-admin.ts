/** Makes an account an administrator. In the project folder: npm run make-admin you@example.com */
import path from 'node:path';
import { createPrisma } from '../src/lib/prisma.ts';
import { makeAdministrator } from '../src/services/auth.ts';

process.loadEnvFile(path.join(import.meta.dirname, '../.env'));
const [email = ''] = process.argv.slice(2);
const prisma = createPrisma();
const isDone = await makeAdministrator({ prisma }, email);
await prisma.$disconnect();
console.log(isDone ? `  ${email} is an administrator now. Load the site again to see the Admin link.` : `  There is no account with the email "${email}". Register on the site first.`);
process.exitCode = isDone ? 0 : 1;
