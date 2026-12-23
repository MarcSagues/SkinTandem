// S15-C · Store build of the SkinTandem Helper: only the production origin, no tests, one zip for the Chrome Web Store.
// Usage: node scripts/build-extension.mjs https://skintandem.example   → build/extension/skintandem-helper-<version>.zip
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const src = new URL('../apps/extension/', import.meta.url);
const TEXT = ['core.js', 'background.js', 'steam-page.js', 'steam.js', 'offers.js', 'web.js'], BINARY = ['icons/icon-48.png', 'icons/icon-128.png'];

export function buildExtension(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin || !url.hostname.includes('.') || /(^|\.)(localhost|lvh\.me)$|^[\d.]+$/.test(url.hostname)) throw new Error('Give the exact public https origin, for example https://skintandem.example');
  const files = {};
  for (const f of TEXT) files[f] = readFileSync(new URL(f, src), 'utf8');
  for (const f of BINARY) files[f] = readFileSync(new URL(f, src));
  const list = /var ALLOWED_ORIGINS = \[[^\]]*\];/;
  if (!list.test(files['core.js'])) throw new Error('core.js: ALLOWED_ORIGINS not found');
  files['core.js'] = files['core.js'].replace(list, `var ALLOWED_ORIGINS = ['${origin}'];`);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', src), 'utf8'));
  // Chrome Web Store limits: it refuses the upload above these lengths.
  if (manifest.description.length > 132) throw new Error(`manifest.json: description has ${manifest.description.length} characters, the store allows 132`);
  if (manifest.name.length > 75) throw new Error(`manifest.json: name has ${manifest.name.length} characters, the store allows 75`);
  const site = manifest.content_scripts.filter(c => c.js.includes('web.js'));
  if (site.length !== 1) throw new Error('manifest.json: expected one content script for the site');
  site[0].matches = [origin + '/*'];
  manifest.host_permissions = ['https://steamcommunity.com/*', origin + '/*'];
  files['core.js'] = files['core.js'].replace(/\(\/\^http.*? : origin\) \+ '\/api\/v1'/, "origin + '/api/v1'"); // the local API is for development only
  files['manifest.json'] = JSON.stringify(manifest, null, 2) + '\n';
  return files;
}

/** Minimal zip writer (deflate, fixed date so the same input gives the same file). */
function zip(files) {
  const local = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), packed = deflateRawSync(data), path = Buffer.from(name);
    const head = Buffer.alloc(26); head.writeUInt16LE(20, 0); head.writeUInt16LE(8, 4); head.writeUInt16LE(0x5a21, 8);
    head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(path.length, 22);
    local.push(Buffer.from('PK\x03\x04', 'latin1'), head, path, packed);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 0]), head, tail, path);
    offset += 30 + path.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22), n = Object.keys(files).length;
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const files = buildExtension(process.argv[2] ?? ''), out = new URL('../build/extension/', import.meta.url);
    mkdirSync(out, { recursive: true });
    const name = `skintandem-helper-${JSON.parse(files['manifest.json']).version}.zip`;
    writeFileSync(new URL(name, out), zip(files));
    console.log(`build/extension/${name}: ${Object.keys(files).length} files for ${process.argv[2]}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
