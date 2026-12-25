const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const oldLoader = require.extensions['.ts'];
require.extensions['.ts'] = (module, fileName) => {
  const output = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName
  }).outputText;
  module._compile(output, fileName);
};
const { linkedCompound, matchingCids, normalizeCompoundQuery, suggestCompounds } = require('../src/lib/chem/compoundNames.ts');
const { searchSmiles } = require('../src/lib/chem/smiles.ts');
const { onRequestGet } = require('../functions/api/chem/pubchem/search.ts');
const { fetchStructure } = require('../src/lib/chem/pubchem.ts');
const { graphToSmiles, sketchFromRecord } = require('../src/lib/chem/sketch.ts');
const { exportedDraft, verifiedPreview } = require('../src/lib/chem/localDraft.ts');
const names = require('../src/lib/chem/compound-names.json');
if (oldLoader) require.extensions['.ts'] = oldLoader;
else delete require.extensions['.ts'];

// Synthetic transport fixtures exercise the Pages handler without a network.
// No chemical claims are based on these rows.
async function search(term, limit = 8) {
  const url = new URL('https://model.chemvault.science/api/chem/pubchem/search');
  url.searchParams.set('query', term);
  url.searchParams.set('limit', String(limit));
  const env = { RATE_LIMIT_KV: { get: async () => null, put: async () => {} } };
  const response = await onRequestGet({ request: new Request(url), env });
  return { status: response.status, ...await response.json() };
}

function intercept(t, handler) {
  const urls = [];
  t.mock.method(global, 'fetch', async input => {
    const path = decodeURIComponent(new URL(input).pathname);
    urls.push(path);
    return handler(path);
  });
  return urls;
}

function props(...ids) {
  return Response.json({ PropertyTable: { Properties: ids.map(CID => ({
    CID, Title: 'Fixture ' + CID, IsomericSMILES: 'N[C@@](C)(O)F', ConnectivitySMILES: 'NC(C)(O)F'
  })) } });
}

test('all catalog labels include the intended CID and preserve ambiguous names', () => {
  for (const row of names) {
    assert.deepEqual(matchingCids(String(row.cid)), [String(row.cid)]);
    for (const label of [row.name, ...row.aliases]) {
      assert.ok(matchingCids(label).includes(String(row.cid)), row.name + ' / ' + label);
    }
  }
  assert.deepEqual(matchingCids(' 咖啡因 '), ['2519']);
  assert.deepEqual(matchingCids('乙酰水杨酸'), ['2244']);
  assert.deepEqual(matchingCids('ＣＩＤ：２５１９'), ['2519']);
  assert.deepEqual(matchingCids('ethyl alcohol'), ['702']);
  assert.deepEqual(matchingCids('氯苯'), ['7964']);
  assert.ok(suggestCompounds('咖啡').some(row => row.cid === 2519));
  assert.ok(suggestCompounds('caff').some(row => row.cid === 2519));
  const xylenes = suggestCompounds('二甲苯').map(row => row.cid);
  for (const cid of [7237, 7929, 7809]) assert.ok(xylenes.includes(cid));
  assert.equal(suggestCompounds('').length, 0);
});

test('parentheses, stereochemistry, branched SMILES and charges keep their meaning', () => {
  for (const query of ['(R)-example', '(S)-example', 'C/C=C\\C', 'CC(C)O', 'C[NH3+]', 'cidofovir']) {
    assert.equal(normalizeCompoundQuery(query), query);
  }
  assert.equal(normalizeCompoundQuery('PubChem CID 002519'), '2519');
});

test('only unmistakable structures bypass public search, preserving the original notation', () => {
  for (const value of ['CC(C)O', 'c1ccccc1', 'C1CC1', 'C%12CC%12', 'C/C=C\\C', '[Na+].[Cl-]', 'N[C@@H](C)C(=O)O', 'C#N']) {
    assert.deepEqual(searchSmiles('  ' + value + '  '), { value, automatic: true });
  }
  for (const value of ['CCO', 'CO', 'NO', 'CCCl']) {
    assert.deepEqual(searchSmiles(value), { value, automatic: false });
    assert.deepEqual(searchSmiles('Smiles: ' + value), { value, automatic: true });
  }
  for (const value of ['', 'C1CC', 'invalid input']) {
    assert.deepEqual(searchSmiles('SMILES: ' + value), { value, automatic: true });
  }
  assert.deepEqual(searchSmiles('SMILES：CCO'), { value: 'CCO', automatic: true });
  for (const term of ['2519', 'PubChem CID: 702', 'C2H6O', 'CO2', 'N2O2', 'C6H6', 'C2F4O2', 'B(Cl)3', 'NO3-', 'C-13', 'B-12', 'Draft 2', '(R)-carvone',
    ...names.flatMap(row => [row.name, ...row.aliases])]) {
    assert.ok(!searchSmiles(term)?.automatic, term);
  }
});

test('only a single positive numeric CID in explicit search mode can open a shared structure', () => {
  const linked = value => linkedCompound(new URLSearchParams(value));
  assert.equal(linked('mode=search&cid=2519'), '2519');
  for (const value of ['cid=2519', 'mode=upload&cid=2519', 'mode=search&q=name', 'mode=search&cid=CCO',
    'mode=search&cid=-1', 'mode=search&cid=0', 'mode=search&cid=1&cid=2', 'mode=search&mode=draw&cid=1',
    'mode=search&cid=12345678912345678']) assert.equal(linked(value), null);
});

test('a local alias requests only the public CID and keeps isomeric SMILES', async t => {
  const urls = intercept(t, () => props(2519));
  const output = await search('咖啡因');
  assert.equal(output.status, 200);
  assert.equal(output.cid, '2519');
  assert.equal(output.needsSelection, false);
  assert.equal(output.smiles, 'N[C@@](C)(O)F');
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/cid\/2519\/property\//);
});

test('an ambiguous English name requires a choice even if the client asks for just one result', async t => {
  intercept(t, path => path.includes('/cids/') ? Response.json({ IdentifierList: { CID: [501, 502, 501] } }) : props(502, 501));
  const output = await search('fixture-ambiguous');
  assert.equal(output.needsSelection, true);
  assert.deepEqual(output.results.map(r => r.cid), ['501', '502']);
  assert.equal((await search('fixture-ambiguous', 1)).needsSelection, true);
});

test('a single autocomplete suggestion never silently replaces the searched name', async t => {
  intercept(t, path => {
    if (path.includes('/autocomplete/')) return Response.json({ dictionary_terms: { compound: ['proposed'] } });
    if (path.includes('/proposed/cids/')) return Response.json({ IdentifierList: { CID: [503] } });
    if (path.includes('/cid/503/property/')) return props(503);
    return new Response('', { status: 404 });
  });
  const output = await search('syntheticmisspelling');
  assert.equal(output.status, 200);
  assert.equal(output.matchType, 'autocomplete');
  assert.equal(output.needsSelection, true);
});

test('a mismatched CID cannot be cached under a requested CID', async t => {
  let calls = 0;
  intercept(t, () => ++calls === 1 ? props(505) : props(504));
  assert.equal((await search('504')).status, 502);
  assert.equal((await search('504')).cid, '504');
});

test('selected coordinates require a single matching CID, with 2D fallback only on a missing conformer', async t => {
  const sdf = '2519\nsample\n\nM  END\n> <PUBCHEM_COMPOUND_CID>\n2519\n\n$$$$\n';
  const responses = [new Response(null, { status: 404 }), new Response(sdf), new Response(sdf+sdf),
    new Response(sdf.replace('\n2519\n', '\n702\n')), new Response(null, { status: 503 })];
  const urls = intercept(t, () => responses.shift());
  assert.deepEqual(await fetchStructure('2519', true), { data: sdf, source: '2d' });
  await assert.rejects(fetchStructure('2519', true), /single structure/);
  await assert.rejects(fetchStructure('2519', true), /single structure/);
  await assert.rejects(fetchStructure('2519', true), /503/);
  assert.equal(urls.length, 5);
});

test('the service distinguishes an unavailable provider from a missing record', async t => {
  intercept(t, path => new Response('', { status: path.includes('outage') ? 503 : 404 }));
  assert.equal((await search('outage')).status, 502);
  assert.equal((await search('nonexistent')).status, 404);
  assert.equal((await search('99999999')).status, 404);
  assert.equal((await search('')).status, 400);
});

test('local generation preserves the specified isomer and offers both previews for a missing stereocentre', async () => {
  const { generateStructure, previewSmiles } = await import('../src/lib/chem/generate.js');
  const { Molecule } = await import('openchemlib');
  const smiles = 'C=C(C)[C@@H]1CC=C(C)C(=O)C1';
  const built = await generateStructure(smiles, { name: 'Carvone\ntrial' });
  assert.equal(built.dimension, 3);
  assert.equal(built.formula, 'C10H14O');
  assert.equal(built.sdf.split('\n')[0], 'Carvone trial');
  assert.equal(Molecule.fromMolfile(built.sdf).getIDCode(), Molecule.fromSmiles(smiles).getIDCode());
  assert.doesNotMatch(built.sdf, /PUBCHEM_COMPOUND_CID/);
  assert.equal(built.stereo, undefined);
  assert.equal(exportedDraft(built.sdf).smiles, smiles);
  const input = 'C=C(C)C1CC=C(C)C(=O)C1';
  const ids = new Set();
  for (const stereoIndex of [0, 1]) {
    const model = await generateStructure(input, { stereoIndex });
    assert.equal(model.dimension, 3);
    assert.match(model.warning, /assumed stereo/i);
    assert.equal(model.smiles, input);
    assert.equal(model.stereo.index, stereoIndex);
    assert.equal(model.stereo.count, 2);
    assert.match(model.stereo.label, /^[RS]$/);
    const draft = exportedDraft(model.sdf.replace(/\n/g, '\r\n'));
    assert.equal(draft.smiles, input);
    assert.deepEqual(verifiedPreview(draft, previewSmiles), model.stereo);
    const id = Molecule.fromMolfile(draft.verifySdf).getIDCode();
    assert.equal(id, Molecule.fromSmiles(model.stereo.smiles).getIDCode());
    ids.add(id);
    for (const change of [{ index: 1 - stereoIndex }, { count: 3 }, { smiles }, { truncated: true }, { label: '?' }]) {
      const verifyStereo = JSON.stringify({ ...model.stereo, ...change });
      if (verifyStereo !== draft.verifyStereo) {
        assert.throws(() => verifiedPreview({ ...draft, verifyStereo }, previewSmiles), /does not match/);
      }
    }
    assert.throws(() => exportedDraft(model.sdf + model.sdf), /Invalid stereoisomer/);
  }
  assert.equal(ids.size, 2);
  assert.ok(ids.has(Molecule.fromSmiles(smiles).getIDCode()));
  const diagram = await generateStructure(input, { dimension: '2d' });
  assert.equal(diagram.dimension, 2);
  assert.equal(diagram.stereo, undefined);
});

test('editable sketches round-trip substituents, stereochemistry, isotopes and disconnected atoms', async () => {
  const { generateStructure } = await import('../src/lib/chem/generate.js');
  const { Molecule } = await import('openchemlib');
  for (const smiles of ['COc1ccc(cc1)[N+](=O)[O-]', 'C=C(C)[C@H]1CC=C(C)C(=O)C1', 'F/C=C/F', 'CC=CC',
    'C=C(C)C1CC=C(C)C(=O)C1', '[13CH3][NH3+]', '[Na+].[Cl-]', '[N]=O', '[O-][Mn](=O)(=O)=O.[K+]']) {
    const { sdf } = await generateStructure(smiles, { dimension: '2d' });
    const sketch = sketchFromRecord(sdf, 900, 520, 78);
    const edited = graphToSmiles(sketch.atoms, sketch.bonds);
    assert.equal(Molecule.fromSmiles(edited).getIDCode(), Molecule.fromSmiles(smiles).getIDCode(), smiles);
  }
});

test('invalid custom input cannot silently generate a different model', async () => {
  const { generateStructure } = await import('../src/lib/chem/generate.js');
  for (const invalid of ['my custom compound', 'CCO label', 'C1CC', '[CH5]', 'CC(', 'C1C1', 'C'.repeat(501)]) {
    await assert.rejects(generateStructure(invalid));
  }
});
