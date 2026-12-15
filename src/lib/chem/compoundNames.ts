import names from './compound-names.json';

type PublicCompound = { cid: number; name: string; aliases: string[] };

// Keep stereochemical prefixes, parentheses, charges and directional bonds.
// A fuzzy match must never turn "(S)-..." into an exact hit for another CID.
export function normalizeCompoundQuery(value: string): string {
  const text = value.normalize('NFKC').trim().replace(/[\u2010-\u2015\u2212]/gu, '-').replace(/\s+/gu, ' ');
  const numeric = /^(?:(?:pubchem\s*)?cid\s*[:#-]?\s*)?0*([1-9]\d{0,15})$/iu.exec(text);
  return numeric ? numeric[1] : text;
}

const entries = new Map<number, { compound: PublicCompound; labels: Set<string> }>();
const direct = new Map<string, Set<number>>();
for (const compound of names) {
  const entry = entries.get(compound.cid) ?? { compound, labels: new Set<string>() };
  entries.set(compound.cid, entry);
  for (const value of [String(compound.cid), compound.name, ...compound.aliases]) {
    const label = normalizeCompoundQuery(value).toLowerCase();
    if (!label || (/^\d+$/u.test(label) && label !== String(compound.cid))) continue;
    entry.labels.add(label);
    const matches = direct.get(label) ?? new Set<number>();
    matches.add(compound.cid);
    direct.set(label, matches);
  }
}

export function matchingCids(query: string): string[] {
  const key = normalizeCompoundQuery(query).toLowerCase();
  return Array.from(direct.get(key) ?? [], String);
}

export function suggestCompounds(query: string): PublicCompound[] {
  const key = normalizeCompoundQuery(query).toLowerCase();
  if (!key || (key.length < 2 && !/\p{Script=Han}/u.test(key))) return [];
  const exact = direct.get(key);
  if (exact) return Array.from(exact, cid => entries.get(cid)!.compound).slice(0, 6);
  // Suggestions are local. Only submit a CID after the user chooses it.
  const matches: PublicCompound[] = [];
  const partial: PublicCompound[] = [];
  for (const { compound, labels } of entries.values()) {
    const values = [...labels];
    if (values.some(label => label.startsWith(key))) matches.push(compound);
    else if (key.length >= 2 && partial.length < 5 && values.some(label => label.includes(key))) partial.push(compound);
    if (matches.length === 5) break;
  }
  return [...matches, ...partial].slice(0, 5);
}

// A shared link may select a public CID. Never submit text, SMILES or files
// automatically from an incoming URL, even with a valid mode.
export function linkedCompound(params: URLSearchParams): string | null {
  if (params.getAll('mode').length !== 1 || params.get('mode') !== 'search') return null;
  const cids = params.getAll('cid');
  return cids.length === 1 && /^[1-9]\d{0,15}$/u.test(cids[0]) ? cids[0] : null;
}

// Require a single public record for the selected identity. The JSON envelope
// contains the requested CID even when an upstream response is malformed.
export function isCompoundRecord(sdf: string, cid: string): boolean {
  const fields = Array.from(sdf.matchAll(/^>[^\n]*<PUBCHEM_COMPOUND_CID>[ \t]*\r?\n(\d+)[ \t]*\r?$/gm));
  return sdf.split(/\r?\n/, 1)[0].trim() === cid &&
    fields.length === 1 && fields[0][1] === cid &&
    (sdf.match(/^\$\$\$\$[ \t]*\r?$/gm) || []).length === 1;
}
