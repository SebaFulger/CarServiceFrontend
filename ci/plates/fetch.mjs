// Fetches the photos on which the reading of plates is checked (ADR 0018): node ci/plates/fetch.mjs <empty folder>
//
// They come from Wikimedia Commons under free licences, show real cars, and never go into the repository. Needs macOS,
// whose `sips` cuts them.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'plate-reading-check/1.0' };
const PAUSE_MS = 1500;
/** A plate in a photo of a whole car is cut out as large as a phone sees it from two metres. */
const CUT = { from: 3840, width: 0.288, ratio: 0.75 };
const WHOLE = 1920;

const [folder] = process.argv.slice(2);
if (folder === undefined) {
  throw new Error('Say where the photos should go');
}
mkdirSync(folder, { recursive: true });
const { photos } = JSON.parse(readFileSync(new URL('plates.json', import.meta.url), 'utf8'));
const missing = photos
  .map((photo, index) => ({
    ...photo,
    path: join(folder, `${String(index + 1).padStart(2, '0')}-${photo.plate}.jpg`),
  }))
  .filter(({ path }) => !existsSync(path));

await fetchAll(
  missing.filter(({ centre }) => centre !== undefined),
  CUT.from,
);
await fetchAll(
  missing.filter(({ centre }) => centre === undefined),
  WHOLE,
);

async function fetchAll(wanted, longest) {
  if (wanted.length === 0) {
    return;
  }
  const query = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'imageinfo',
    iiprop: 'url|size',
    iiurlwidth: String(longest),
    titles: wanted.map(({ file }) => file).join('|'),
  });
  // All addresses with one question. Commons asks programs for as few as possible.
  const { pages, normalized = [] } = (await (await politely(`${API}?${query}`)).json()).query;
  for (const { file, path, centre } of wanted) {
    const title = normalized.find(({ from }) => from === file)?.to ?? file;
    const info = pages.find((page) => page.title === title)?.imageinfo?.[0];
    if (info === undefined) {
      throw new Error(`Commons no longer has ${file}`);
    }
    const photo = await politely(info.thumburl);
    writeFileSync(path, Buffer.from(await photo.arrayBuffer()));
    if (centre !== undefined) {
      cut(path, centre);
    }
    console.log(path);
  }
}

async function politely(url) {
  for (;;) {
    await new Promise((done) => setTimeout(done, PAUSE_MS));
    const answer = await fetch(url, { headers: HEADERS });
    if (answer.ok) {
      return answer;
    }
    if (answer.status !== 429) {
      throw new Error(`${answer.status} for ${url}`);
    }
    const seconds = Number(answer.headers.get('Retry-After')) || 60;
    await new Promise((done) => setTimeout(done, seconds * 1000));
  }
}

/** The file may be smaller than what was asked for, so it is measured. */
function cut(path, [x, y]) {
  const about = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path], {
    encoding: 'utf8',
  });
  const [width, height] = [...about.matchAll(/pixel\w+: (\d+)/g)].map(([, size]) => Number(size));
  const longer = Math.max(width, height);
  const [w, h] = [longer * CUT.width, longer * CUT.width * CUT.ratio].map(Math.round);
  const left = Math.round(Math.min(Math.max(x * width - w / 2, 0), width - w));
  const top = Math.round(Math.min(Math.max(y * height - h / 2, 0), height - h));
  execFileSync('sips', ['-c', h, w, '--cropOffset', top, left, path].map(String), {
    stdio: 'ignore',
  });
}
