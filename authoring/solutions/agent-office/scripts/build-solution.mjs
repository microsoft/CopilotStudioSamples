#!/usr/bin/env node
// Builds an importable Power Platform solution (Invoice Agent + 3 flows) for your own tenant.
// No dependencies, Node 22.2 or newer.
//
//   node scripts/build-solution.mjs --site https://contoso.sharepoint.com/sites/agent-office \
//     --list-id 00000000-0000-0000-0000-000000000000 --approver you@contoso.com
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crc32, deflateRawSync } from 'node:zlib';

const { values: a } = parseArgs({
  options: {
    site: { type: 'string' },
    'list-id': { type: 'string' },
    approver: { type: 'string' },
    'agent-key': { type: 'string', default: 'invoice-agent' },
    limit: { type: 'string', default: '5000' },
    currency: { type: 'string', default: 'EUR' },
    'time-zone': { type: 'string', default: 'Central European Standard Time' },
    out: { type: 'string', default: 'AgentOffice.zip' }
  }
});
const fail = m => { console.error(m); process.exit(1); };
const check = (name, re, hint) => { if (!re.test(a[name] ?? '')) fail(`--${name} is missing or wrong. ${hint}`); };
check('site', /^https:\/\/[^/\s'"]+\/[^\s'"]+$/, 'Expected the site URL, e.g. https://contoso.sharepoint.com/sites/agent-office');
check('list-id', /^\{?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}?$/i, 'Expected the ID (GUID) of the AgentStatus list. scripts/provision.mjs prints it.');
check('approver', /^[^\s'"@;]+@[^\s'"@;]+$/, 'Expected the e-mail address of the person who approves invoices.');
check('agent-key', /^[\w-]{1,80}$/, 'Use letters, digits, - and _ only.');
check('limit', /^\d+$/, 'Expected a whole number.');
check('currency', /^[\p{L}$€£]{1,5}$/u, 'Expected a short currency code, e.g. EUR.');
check('time-zone', /^[\w .()+-]+$/, 'Expected a Windows time zone name, e.g. Central European Standard Time.');

const tokens = {
  '"__LIMIT__"': a.limit,
  __LIMIT__: a.limit,
  __SITE_URL__: a.site.replace(/\/+$/, ''),
  __LIST_ID__: a['list-id'].replace(/[{}]/g, '').toLowerCase(),
  __APPROVER__: a.approver,
  __AGENT_KEY__: a['agent-key'],
  __CURRENCY__: a.currency,
  __TIME_ZONE__: a['time-zone']
};

const src = join(dirname(fileURLToPath(import.meta.url)), '../sourcecode/solution');
const files = readdirSync(src, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && f.name !== '.DS_Store')
  .map(f => join(f.parentPath, f.name)).sort();

// Minimal ZIP writer (deflate, UTF-8 names).
const local = [], central = [];
let offset = 0;
for (const file of files) {
  const name = Buffer.from(relative(src, file).split(sep).join('/'));
  let text = readFileSync(file, 'utf8');
  for (const [k, v] of Object.entries(tokens)) text = text.replaceAll(k, () => v);
  if (file.endsWith('.json')) JSON.parse(text);
  const raw = Buffer.from(text), data = deflateRawSync(raw);
  const h = Buffer.alloc(26);
  h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4);
  h.writeUInt16LE(0, 6); h.writeUInt16LE(0x21, 8);
  h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18);
  h.writeUInt16LE(name.length, 22);
  local.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, data);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, name);
  offset += 30 + name.length + data.length;
}
const dir = Buffer.concat(central), end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
writeFileSync(a.out, Buffer.concat([...local, dir, end]));

console.log(`Saved ${resolve(a.out)}`);
console.log(`Agent ID to enter in the office: ${a['agent-key']}`);
