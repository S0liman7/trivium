/**
 * Used by the start files: opens the browser once the site answers, so the first thing on screen is
 * the real page. With --if-running it does not wait: it opens the browser if the site is already up,
 * and otherwise ends with exit code 1.
 * TRIVIUM_PHONE=1 also shows the address for a phone. TRIVIUM_NO_BROWSER=1 opens no browser.
 */
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';

const site = 'http://localhost:5180';
const ifRunning = process.argv.includes('--if-running');
const deadline = Date.now() + 180_000;

async function answers(address) {
  try {
    return (await fetch(address, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

/** Whether Trivium itself answers there, and not some other program. */
async function ready() {
  try {
    const health = await fetch(`${site}/api/health`, { signal: AbortSignal.timeout(2000) });
    return health.ok && (await health.json()).app === 'trivium';
  } catch {
    return false;
  }
}

/** This computer's address on the Wi-Fi. Nothing is sent: it only asks which network would be used. */
const addressOnWifi = () =>
  new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const finish = (address) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => finish(null));
    socket.connect(9, '192.0.2.1', () => finish(socket.address().address));
  });

/** Two rows of squares on every line, in fixed colours, so it can be scanned from any window. */
function drawCode(squares) {
  const lines = [];
  for (let y = 0; y < squares.length; y += 2) {
    const line = squares[y].map((dark, x) => `\x1b[${dark ? 30 : 97};${squares[y + 1]?.[x] ? 40 : 107}m▀`).join('');
    lines.push(`  ${line}\x1b[0m`);
  }
  return lines.join('\n');
}

async function showPhoneAddress() {
  const address = await addressOnWifi();
  if (!address) return console.log('  This computer is not on a network, so a phone cannot open the site.\n');
  const phoneSite = `http://${address}:5180`;
  if (!(await answers(phoneSite))) {
    return console.log('  It was started without access for phones. Close its window, then start this file again.\n');
  }
  const { encodeQR } = await import('qr'); // not at the top: the first start installs it
  console.log(`  On a phone on the same Wi-Fi, open ${phoneSite} or scan this:\n`);
  console.log(`${drawCode(encodeQR(phoneSite, 'raw', { border: 2 }))}\n`);
}

while (!(await ready())) {
  if (ifRunning) process.exit(1);
  if (Date.now() > deadline) {
    console.error('\n  Trivium did not start within 3 minutes. Read the messages above.\n');
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}
console.log(
  ifRunning
    ? `\n  Trivium is already running: ${site}\n`
    : `\n  Trivium is ready: ${site}\n  Keep this window open. Close it to stop the site.\n`,
);
if (process.env.TRIVIUM_PHONE === '1') await showPhoneAddress();
if (process.env.TRIVIUM_NO_BROWSER !== '1') {
  const [command, args] =
    process.platform === 'win32' ? ['cmd.exe', ['/c', 'start', '', site]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [site]];
  spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
}
