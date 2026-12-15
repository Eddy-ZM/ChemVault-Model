import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const check = args.includes('--check');
const source = args.find(arg => !arg.startsWith('-'));
if (!source || args.length !== (check ? 2 : 1)) {
  throw new Error('Usage: node scripts/sync-compound-names.mjs [--check] <path to ChemVault web/catalog/compound-names.json>');
}

const target = new URL('../src/lib/chem/compound-names.json', import.meta.url);
const bytes = readFileSync(source);
const rows = JSON.parse(bytes.toString('utf8'));
const isName = value => typeof value === 'string' && value.trim() && !/[\x00-\x1f\x7f]/u.test(value);
assert.ok(Array.isArray(rows) && rows.length, 'Expected a non-empty public name index');
for (const row of rows) {
  assert.ok(Number.isSafeInteger(row.cid) && row.cid > 0, 'Expected a positive CID');
  assert.ok(isName(row.name) && Array.isArray(row.aliases) && row.aliases.every(isName), 'Missing compound name or aliases for CID ' + row.cid);
  assert.ok(Object.keys(row).every(key => ['name', 'cid', 'aliases', 'record'].includes(key)), 'Unexpected public field');
  if (row.record !== undefined) assert.match(row.record, /^compound:.+$/u);
}

if (check) assert.ok(bytes.equals(readFileSync(target)), 'Studio name index needs to be synced');
else writeFileSync(target, bytes);
console.log(check ? 'Verified' : 'Updated', rows.length, 'public compound names');
