import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const url = 'https://seatvanta.rx3.us/release-notes.json';
const maxBytes = 32768;

function validate(feed) {
  const check = ok => { if (!ok) throw new Error('Invalid public release notes'); };
  const shape = (obj, keys) => obj && Object.keys(obj).sort().join(' ') === keys;
  check(shape(feed, 'releases schema') && feed.schema === 1);
  check(Array.isArray(feed.releases) && feed.releases.length > 0 && feed.releases.length <= 50);
  let previous = Infinity;
  for (const item of feed.releases) {
    check(shape(item, 'approved notes version') && item.approved === true);
    const { version, notes } = item;
    check(typeof version === 'string' && /^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/.test(version));
    const rank = version.split('.').reduce((n, v) => n * 10000 + Number(v), 0);
    check(rank < previous);
    previous = rank;
    check(Array.isArray(notes) && notes.length > 0 && notes.length <= 8);
    for (const note of notes) {
      check(typeof note === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ,.'’-]{0,239}$/.test(note));
      check(!/\.(?! |$)/.test(note) && note === note.trim());
    }
  }
}

export function render(feed) {
  validate(feed);
  const sections = feed.releases.map(({ version, notes }) =>
    '## ' + version + '\n\n' + notes.map(note => '- ' + note).join('\n'));
  return '# SeatVanta release notes\n\n[Open SeatVanta](https://seatvanta.rx3.us/)\n\n' +
    sections.join('\n\n') + '\n';
}

export async function update(current, request = fetch) {
  const res = await request(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return current;
  if (res.status !== 200 || res.redirected) throw new Error('Release feed unavailable');
  const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type === 'text/html') return current; // Prior site can serve its homepage before cutover.
  if (type !== 'application/json') throw new Error('Unexpected release feed type');
  const parts = [];
  let size = 0;
  for await (const bytes of res.body) {
    size += bytes.length;
    if (size > maxBytes) throw new Error('Release feed too large');
    parts.push(bytes);
  }
  let feed;
  try { feed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts))); }
  catch { throw new Error('Invalid release feed JSON'); }
  const next = render(feed);
  for (const [, version] of current.matchAll(/^## ([0-9.]+)$/gm)) {
    if (!feed.releases.some(item => item.version === version)) {
      throw new Error('Refusing to drop existing release history');
    }
  }
  return next;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const current = await readFile('RELEASES.md', 'utf8');
  const next = await update(current);
  if (current !== next) await writeFile('RELEASES.md', next);
}
