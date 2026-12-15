import { MoleculeSearchResult } from './types';
import { normalizeSmiles } from './smiles';
import { fetchWithTimeout } from './http';
import { isCompoundRecord, matchingCids, normalizeCompoundQuery } from './compoundNames';

const PUBCHEM = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';

const supportedPropertyKeys = [
  'Title',
  'IUPACName',
  'MolecularFormula',
  'MolecularWeight',
  'ExactMass',
  'MonoisotopicMass',
  'XLogP',
  'TPSA',
  'HBondDonorCount',
  'HBondAcceptorCount',
  'RotatableBondCount',
  'HeavyAtomCount',
  'Charge',
  'CanonicalSMILES',
  'IsomericSMILES',
  'InChI',
  'InChIKey'
] as const;

type CandidateMatchType = NonNullable<MoleculeSearchResult['matchType']>;

type CandidateSeed = {
  value: string;
  matchType: CandidateMatchType;
  score: number;
  matchedName?: string;
};

const commonNameAliases = new Map<string, string[]>([
  ['acetylsalicylic acid', ['aspirin']],
  ['acetyl salicylic acid', ['aspirin']],
  ['paracetamol', ['acetaminophen']],
  ['acetaminophen', ['paracetamol']],
  ['ethyl alcohol', ['ethanol']],
  ['methyl alcohol', ['methanol']],
  ['isopropyl alcohol', ['isopropanol']],
  ['vitamin c', ['ascorbic acid']],
  ['table salt', ['sodium chloride']],
  ['baking soda', ['sodium bicarbonate']]
]);

const greekLetterReplacements: Array<[RegExp, string]> = [
  [/\u03b1/giu, 'alpha'],
  [/\u03b2/giu, 'beta'],
  [/\u03b3/giu, 'gamma'],
  [/\u03b4/giu, 'delta'],
  [/\u03bc/giu, 'micro']
];

const SEARCH_CACHE_LIMIT = 80;
const CID_CACHE_LIMIT = 200;
const PROPERTIES_CACHE_LIMIT = 200;
const MAX_LOOKUP_CONCURRENCY = 4;
const PUBCHEM_RETRY_DELAYS_MS = [250, 750];

const searchCache = new Map<string, MoleculeSearchResult[]>();
const cidCache = new Map<string, string | null>();
const nameCache = new Map<string, string[]>();
const propertiesCache = new Map<string, Record<string, number | string | null>>();

export type PubChemStructureResult = {
  data: string;
  source: '3d' | '2d';
};

class PubChemError extends Error {
  constructor(readonly status: number) {
    super('PubChem lookup failed (HTTP ' + status + '). Try again or check the compound name and CID.');
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetchPubChem(url);
  if (!response.ok) throw new PubChemError(response.status);
  return response.json();
}

async function fetchText(url: string): Promise<string> {
  const response = await fetchPubChem(url);
  if (!response.ok) throw new PubChemError(response.status);
  return response.text();
}

async function fetchPubChem(url: string): Promise<Response> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= PUBCHEM_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await fetchWithTimeout(url);
    } catch (error) {
      lastError = error;
      if (attempt >= PUBCHEM_RETRY_DELAYS_MS.length) break;
      await delay(PUBCHEM_RETRY_DELAYS_MS[attempt]);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('PubChem request failed');
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getCidsFromName(name: string): Promise<string[]> {
  const cached = nameCache.get(name);
  if (cached) return cached;

  try {
    const url = `${PUBCHEM}/compound/name/${encodeURIComponent(name)}/cids/JSON`;
    const res = await fetchJson<{ IdentifierList?: { CID?: number[] } }>(url);
    if (!Array.isArray(res.IdentifierList?.CID)) throw new Error('PubChem returned an incomplete name lookup. Try again.');
    const cids = [...new Set(res.IdentifierList.CID.filter(cid => Number.isSafeInteger(cid) && cid > 0).map(String))];
    remember(nameCache, name, cids, CID_CACHE_LIMIT);
    return cids;
  } catch (error) {
    if (error instanceof PubChemError && [400, 404].includes(error.status)) return [];
    throw error;
  }
}

async function getAutocompleteTerms(query: string, limit: number): Promise<string[]> {
  if (!query || /^\d+$/.test(query)) return [];
  const url = `https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/${encodeURIComponent(query)}/JSON?limit=${limit}`;
  const data = await fetchJson<{ dictionary_terms?: { compound?: string[] } }>(url);
  return [...new Set(data.dictionary_terms?.compound?.map((item) => item.trim()).filter(Boolean) ?? [])];
}

async function getCidFromSmiles(smiles: string): Promise<string | null> {
  const normalized = normalizeSmiles(smiles);
  const cacheKey = `smiles:${normalized}`;
  if (cidCache.has(cacheKey)) return cidCache.get(cacheKey) ?? null;

  const res = await fetchJson<{ IdentifierList?: { CID?: number[] } }>(
    `${PUBCHEM}/compound/smiles/${encodeURIComponent(normalized)}/cids/JSON`
  );
  const cid = res.IdentifierList?.CID?.[0]?.toString() ?? null;
  remember(cidCache, cacheKey, cid, CID_CACHE_LIMIT);
  return cid;
}

export async function getCidBySmiles(smiles: string): Promise<string | null> {
  return getCidFromSmiles(smiles);
}

type PubChemNamespace = 'cid' | 'smiles' | 'name' | 'inchikey';

async function fetchProperties(identifier: string, namespace: PubChemNamespace = 'cid'): Promise<Record<string, number | string | null>> {
  const cacheKey = `${namespace}:${identifier}`;
  if (propertiesCache.has(cacheKey)) return propertiesCache.get(cacheKey) ?? {};

  const properties = supportedPropertyKeys.join(',');
  const path = `${PUBCHEM}/compound/${namespace}/${encodeURIComponent(identifier)}/property/${properties}/JSON`;

  const data = await fetchJson<{ PropertyTable?: { Properties?: Array<Record<string, number | string | null>> } }>(path);
  const props = data.PropertyTable?.Properties?.[0] ?? {};
  remember(propertiesCache, cacheKey, props, PROPERTIES_CACHE_LIMIT);
  return props;
}

async function fetchPropertiesBatch(cids: string[]): Promise<Map<string, Record<string, number | string | null>>> {
  const uniqueCids = [...new Set(cids.filter(Boolean))];
  const results = new Map<string, Record<string, number | string | null>>();
  const missing: string[] = [];

  uniqueCids.forEach((cid) => {
    const cached = propertiesCache.get(`cid:${cid}`);
    if (cached) {
      results.set(cid, cached);
    } else {
      missing.push(cid);
    }
  });

  if (missing.length === 0) return results;

  const properties = supportedPropertyKeys.join(',');
  const cidPath = missing.map((cid) => encodeURIComponent(cid)).join(',');
  const path = `${PUBCHEM}/compound/cid/${cidPath}/property/${properties}/JSON`;
  const data = await fetchJson<{ PropertyTable?: { Properties?: Array<Record<string, number | string | null>> } }>(path);

  for (const props of data.PropertyTable?.Properties ?? []) {
    const cid = String(props.CID);
    if (!missing.includes(cid)) throw new Error('PubChem returned an unexpected CID. Check the identifier and retry.');
    remember(propertiesCache, `cid:${cid}`, props, PROPERTIES_CACHE_LIMIT);
    results.set(cid, props);
  }

  return results;
}

function getSmiles(props: Record<string, unknown>) {
  if (typeof props.SMILES === 'string') return props.SMILES;
  if (typeof props.IsomericSMILES === 'string') return props.IsomericSMILES;
  if (typeof props.ConnectivitySMILES === 'string') return props.ConnectivitySMILES;
  if (typeof props.CanonicalSMILES === 'string') return props.CanonicalSMILES;
  return undefined;
}

function getMolecularWeight(props: Record<string, unknown>) {
  if (typeof props.MolecularWeight === 'string') return Number(props.MolecularWeight);
  if (typeof props.MolecularWeight === 'number') return props.MolecularWeight;
  return undefined;
}

function toSearchResult(
  query: string,
  props: Record<string, unknown>,
  fallbackCid?: string | null,
  options: { matchType?: CandidateMatchType; matchScore?: number; matchedName?: string } = {}
): MoleculeSearchResult | null {
  const smiles = getSmiles(props);
  const cid = typeof props.CID === 'number' || typeof props.CID === 'string' ? String(props.CID) : fallbackCid ?? null;
  const title = typeof props.Title === 'string' ? props.Title : undefined;
  const iupacName = typeof props.IUPACName === 'string' ? props.IUPACName : undefined;

  if (!cid && !smiles && !props.MolecularFormula) return null;

  return {
    cid,
    name: title || options.matchedName || iupacName || query,
    smiles,
    formula: typeof props.MolecularFormula === 'string' ? props.MolecularFormula : undefined,
    molecularWeight: getMolecularWeight(props),
    inchi: typeof props.InChI === 'string' ? props.InChI : undefined,
    inchikey: typeof props.InChIKey === 'string' ? props.InChIKey : undefined,
    iupacName,
    canonicalSmiles: smiles,
    matchedName: options.matchedName,
    matchType: options.matchType,
    matchScore: options.matchScore
  };
}

export async function getCompoundByNameOrIdentifier(query: string): Promise<MoleculeSearchResult | null> {
  const results = await searchCompoundsByNameOrIdentifier(query, 1);
  return results.length === 1 && !results[0].requiresSelection ? results[0] : null;
}

export async function searchCompoundsByNameOrIdentifier(query: string, limit = 8): Promise<MoleculeSearchResult[]> {
  const normalized = normalizeCompoundQuery(query);
  if (!normalized) return [];
  const boundedLimit = Math.max(1, Math.min(Math.floor(limit) || 8, 12));
  // SMILES are case-sensitive. Do not reuse an entry for e.g. C and c.
  const cacheKey = `${normalized}::${boundedLimit}`;
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  let results: MoleculeSearchResult[];
  try {
    results = await resolveCompounds(normalized, boundedLimit);
  } catch (error) {
    if (error instanceof PubChemError && error.status === 404) return [];
    throw error;
  }
  if (results.length) remember(searchCache, cacheKey, results, SEARCH_CACHE_LIMIT);
  return results;
}

async function resolveCompounds(query: string, limit: number): Promise<MoleculeSearchResult[]> {
  if (/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/i.test(query)) {
    const props = await fetchProperties(query.toUpperCase(), 'inchikey');
    const result = toSearchResult(query, props, null, { matchType: 'inchikey', matchScore: 1 });
    return result && result.inchikey === query.toUpperCase() ? [result] : [];
  }

  const numeric = /^\d+$/.test(query);
  if (numeric && !/^[1-9]\d{0,15}$/.test(query)) return [];
  const local = matchingCids(query);
  const cids = numeric ? [query] : local.length ? local : await getCidsFromName(query);
  if (cids.length) {
    const selected = cids.slice(0, limit);
    const properties = await fetchPropertiesBatch(selected);
    return selected.map(cid => {
      const props = properties.get(cid);
      if (!props || !getSmiles(props)) throw new Error('No editable structure was returned for CID ' + cid + '. Check the identifier and retry.');
      const result = toSearchResult(query, props, cid, {
        matchType: numeric ? 'cid' : 'exact-name',
        matchedName: numeric ? 'CID ' + cid : query
      });
      if (!result || result.cid !== cid) throw new Error('The compound identifier did not match the request.');
      return { ...result, requiresSelection: cids.length > 1 };
    });
  }

  // No exact name. Show suggestions for confirmation even if only one
  // survives resolution. Never silently open the first spelling variant.
  const seeds = await buildCandidateSeeds(query, limit);
  const resolved = await mapConcurrent(seeds, MAX_LOOKUP_CONCURRENCY, seed => resolveSeedToCid(seed, query));
  const cidSeeds = resolved.filter((item): item is CandidateSeed & { cid: string } => Boolean(item?.cid));
  const properties = await fetchPropertiesBatch(cidSeeds.map(seed => seed.cid));
  const results = new Map<string, MoleculeSearchResult>();
  for (const seed of cidSeeds) {
    const props = properties.get(seed.cid);
    if (!props || !getSmiles(props) || results.has(seed.cid)) continue;
    const result = toSearchResult(seed.value, props, seed.cid, {
      matchType: seed.matchType, matchScore: seed.score, matchedName: seed.matchedName
    });
    if (result) results.set(seed.cid, { ...result, requiresSelection: seed.matchType !== 'smiles' });
    if (results.size >= limit) break;
  }
  return [...results.values()];
}

export { normalizeCompoundQuery as normalizeSearchQuery };

async function buildCandidateSeeds(query: string, limit: number): Promise<CandidateSeed[]> {
  const seeds: CandidateSeed[] = [];
  const variants = searchVariants(query);

  for (const [index, variant] of variants.entries()) {
    seeds.push({
      value: variant,
      matchType: index === 0 ? 'exact-name' : 'normalized-name',
      score: index === 0 ? 0.98 : 0.86 - index * 0.02,
      matchedName: variant
    });
  }

  const autocompleteGroups = await Promise.all(
    variants.slice(0, 3).map((variant) => getAutocompleteTerms(variant, limit).catch(() => []))
  );
  for (const terms of autocompleteGroups) {
    terms.forEach((term, index) => {
      seeds.push({
        value: term,
        matchType: 'autocomplete',
        score: 0.82 - index * 0.025,
        matchedName: term
      });
    });
  }

  return uniqueSeeds(seeds).slice(0, Math.max(limit * 2, 8));
}

function searchVariants(query: string): string[] {
  const lower = query.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]+/g, '');
  const dePunctuated = lower.replace(/[-,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  let greek = query;
  for (const [pattern, replacement] of greekLetterReplacements) greek = greek.replace(pattern, replacement);
  const variants = [query, lower, dePunctuated, greek];

  if (compact && compact !== lower) variants.push(compact);
  for (const alias of commonNameAliases.get(lower) ?? []) variants.push(alias);
  for (const alias of commonNameAliases.get(dePunctuated) ?? []) variants.push(alias);
  return [...new Set(variants.filter(Boolean))];
}

function uniqueSeeds(seeds: CandidateSeed[]): CandidateSeed[] {
  const best = new Map<string, CandidateSeed>();
  for (const seed of seeds) {
    const key = normalizeCompoundQuery(seed.value).toLowerCase();
    const current = best.get(key);
    if (!current || seed.score > current.score) best.set(key, seed);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

export async function fetchSmilesProperties(smiles: string): Promise<Record<string, unknown>> {
  const normalized = normalizeSmiles(smiles);
  const props = await fetchProperties(normalized, 'smiles');
  return props;
}

export async function fetchPropertiesByCid(cid: string): Promise<Record<string, unknown>> {
  const props = await fetchProperties(cid, 'cid');
  return props;
}

export async function fetchStructure(cid: string, with3d = false): Promise<PubChemStructureResult> {
  const format = with3d ? '3d' : '2d';
  const url = `${PUBCHEM}/compound/cid/${encodeURIComponent(cid)}/SDF?record_type=${format}`;

  let data: string;
  try {
    data = await fetchText(url);
  } catch (error) {
    if (with3d && error instanceof PubChemError && error.status === 404) return fetchStructure(cid, false);
    throw error;
  }
  if (!isCompoundRecord(data, cid)) throw new Error('PubChem did not return a single structure for this CID.');
  return { data, source: format };
}

export async function fetchStructureBySmiles(smiles: string, with3d = true): Promise<PubChemStructureResult> {
  const cid = await getCidFromSmiles(smiles);
  if (!cid) {
    throw new Error('SMILES could not be resolved by PubChem.');
  }
  return fetchStructure(cid, with3d);
}

async function resolveSeedToCid(seed: CandidateSeed, originalQuery: string): Promise<(CandidateSeed & { cid: string | null }) | null> {
  const value = seed.value.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return null;
  if (value !== originalQuery) {
    const ids = await getCidsFromName(value).catch(() => []);
    if (ids.length === 1) return { ...seed, cid: ids[0] };
    if (ids.length > 1) return null;
  }

  if (seed.value === originalQuery || looksLikeSmiles(value)) {
    const smilesCid = await getCidFromSmiles(value).catch(() => null);
    if (smilesCid) return { ...seed, cid: smilesCid, matchType: 'smiles' };
  }

  return { ...seed, cid: null };
}

async function mapConcurrent<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function looksLikeSmiles(value: string) {
  return /[=#@()[\]\\/+]/u.test(value) || /[A-Z][a-z]?\d|\d[A-Z][a-z]?/u.test(value);
}

function remember<K, V>(cache: Map<K, V>, key: K, value: V, limit: number) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  if (cache.size <= limit) return;
  const oldest = cache.keys().next().value as K | undefined;
  if (oldest !== undefined) {
    cache.delete(oldest);
  }
}
