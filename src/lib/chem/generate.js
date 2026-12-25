// Run in a cancellable worker. Only the static OpenChemLib parameters are
// fetched. No name, structure, or identifier is sent to a lookup service.
import { ConformerGenerator, ForceFieldMMFF94, Molecule, Resources, SmilesParser } from 'openchemlib';

const invalid = 'Enter a valid SMILES string. Check atom symbols, branches, rings and bonds.';
const stereo = 'Check the stereochemistry. Use @ or @@ on a stereocentre, or matching / and \\ bonds.';
const valence = 'Check atom valences, bond orders and formal charges.';
const tooLarge = 'Use a smaller structure (up to 500 atoms, 999 bonds and 64 nested branches).';

export class GenerationError extends Error {}
function check(ok, message = invalid) {
  if (!ok) throw new GenerationError(message);
}

// OCL can accept a truncated SMILES, an unclosed branch, SMARTS query atoms,
// or annotations after the molecule. Require one complete, bounded structure.
function inspect(smiles) {
  const tokens = smiles.match(/Cl|Br|[BCNOPSFIbcnops]|\[[^\[\]]{1,16}\]|%\d\d|\d|[.()=#:\/\\-]/g);
  check(tokens && tokens.join('') === smiles);
  const atoms = [];
  const openRings = new Map();
  let components = 1, closures = 0, aromaticBonds = 0;
  let depth = 0, prev = 'start', aromatic = 0, chiral = 0, directions = 0;
  for (const [i, token] of tokens.entries()) {
    if (token === '(') {
      check(prev === 'atom' || prev === 'close');
      check(++depth <= 64, tooLarge);
      prev = 'branch';
    } else if (token === ')') {
      check((prev === 'atom' || prev === 'close') && depth-- > 0);
      prev = 'close';
    } else if (token === '.') {
      check(!depth && (prev === 'atom' || prev === 'close'));
      components++;
      prev = 'start';
    } else if (/^[=#:/\\-]$/.test(token)) {
      check(prev !== 'start' && prev !== 'bond');
      if (token === '/' || token === '\\') directions++;
      if (token === ':') aromaticBonds++;
      prev = 'bond';
    } else if (/^[%\d]/.test(token)) {
      check(prev === 'atom' || (prev === 'bond' && tokens[i - 2] !== '('));
      const ring = Number(token.replace('%', ''));
      const bond = prev === 'bond' ? tokens[i - 1] : '';
      if (openRings.has(ring)) {
        const first = openRings.get(ring);
        check(!bond || !first || bond === first || /^[\\/]{2}$/.test(first + bond));
        if (bond === ':' && first === ':') aromaticBonds--;
        openRings.delete(ring);
        closures++;
      } else openRings.set(ring, bond);
      prev = 'atom';
    } else {
      const match = token.startsWith('[')
        ? /^\[([1-9]\d{0,2})?([A-Z][a-z]?|se|as|[bcnops])(@@?)?(H[1-9]?)?([+-][1-9]\d?|[+]{1,2}|[-]{1,2})?\]$/.exec(token)
        : [token, '', token];
      check(match);
      const [, mass = '', label, parity, hydrogen, charge = ''] = match;
      const element = label[0].toUpperCase() + label.slice(1);
      const z = Molecule.getAtomicNoFromLabel(element);
      check(z > 0 && z <= 118 && Molecule.cAtomLabel[z] === element && (!mass || Number(mass) >= z));
      const magnitude = Number(charge.slice(1)) || charge.length;
      check(magnitude <= 15);
      const q = charge.startsWith('-') ? -magnitude : magnitude;
      atoms.push(element + ':' + Number(mass) + ':' + q);
      if (hydrogen) atoms.push(...Array(Number(hydrogen[1]) || 1).fill('H:0:0'));
      check(atoms.length <= 500, tooLarge);
      if (element !== label) aromatic++;
      if (parity) chiral++;
      prev = 'atom';
    }
  }
  check(depth === 0 && !openRings.size && (prev === 'atom' || prev === 'close'));
  const bonds = atoms.length - components + closures;
  check(bonds <= 999, tooLarge);
  return { atoms, bonds, aromatic, aromaticBonds, chiral, directions };
}

// OCL caps Mn at six. Accept Mn(VII) only in an intact permanganate ion
// with three terminal double-bonded oxygens and one terminal O−.
function permanganate(mol, i) {
  if (mol.getAtomLabel(i) !== 'Mn' || mol.getAtomCharge(i) || mol.getAllConnAtoms(i) !== 4 ||
      mol.getOccupiedValence(i) !== 7) return false;
  for (let j = 0; j < 4; j++) {
    const other = mol.getConnAtom(i, j), order = mol.getConnBondOrder(i, j);
    if (mol.getAtomLabel(other) !== 'O' || mol.getAllConnAtoms(other) !== 1 ||
        ![1, 2].includes(order) || mol.getAtomCharge(other) !== order - 2) return false;
  }
  return true;
}

function readSmiles(smiles) {
  // PubChem CID 783 uses [HH], which OCL would silently turn into a single H.
  if (smiles === '[HH]') smiles = '[H][H]';
  const input = inspect(smiles);
  const parser = new SmilesParser({ noCactvs: true, makeHydrogenExplicit: true });
  parser.setRandomSeed(42);
  const mol = parser.parseMolecule(smiles);
  check(mol && !mol.isFragment() && mol.getAllAtoms() === input.atoms.length);
  check(mol.getAllBonds() === input.bonds);
  mol.ensureHelperArrays(Molecule.cHelperCIP);
  const atoms = [];
  let aromatic = 0, aromaticBonds = 0, chiral = 0, unknownStereo = false, radical = false, metal = false;
  for (let i = 0; i < mol.getAllAtoms(); i++) {
    const charge = mol.getAtomCharge(i);
    atoms.push(mol.getAtomLabel(i) + ':' + mol.getAtomMass(i) + ':' + charge);
    // An explicit H count can override OCL's normal valence limit (e.g. [CH5]).
    const used = mol.getOccupiedValence(i);
    const max = mol.getDefaultMaxValenceUncharged(i) + mol.getElectronValenceCorrection(i, used);
    if (permanganate(mol, i)) mol.setAtomAbnormalValence(i, 7);
    else check(used <= mol.getMaxValence(i) && used <= max, valence);
    // Bracket hydrogens are explicit. Do not let the toolkit invent more
    // on a charged atom or a halogen between two carbon atoms.
    if (charge || (used && ['Cl', 'Br', 'I'].includes(mol.getAtomLabel(i)))) {
      check(mol.getImplicitHydrogens(i) === 0, valence);
    }
    check(!mol.getStereoProblem(i), stereo);
    if (mol.isAromaticAtom(i)) aromatic++;
    if (mol.getAtomRadical(i)) radical = true;
    if (mol.isMetalAtom(i)) metal = true;
    const parity = mol.getAtomParity(i);
    if (parity === Molecule.cAtomParityUnknown) unknownStereo = true;
    else if (parity) chiral++;
  }
  // The toolkit may move explicit hydrogens to the end of the atom table.
  check(atoms.sort().join() === input.atoms.sort().join(), valence);
  check(chiral >= input.chiral, stereo);
  if (input.directions) check(input.directions >= 2 && /[/\\]/.test(mol.toIsomericSmiles()), stereo);
  for (let b = 0; b < mol.getAllBonds(); b++) {
    if (mol.getBondParity(b) === Molecule.cBondParityUnknown) unknownStereo = true;
    if (mol.isAromaticBond(b)) aromaticBonds++;
  }
  check(aromatic >= input.aromatic && aromaticBonds >= input.aromaticBonds,
    'Use lowercase atoms and aromatic bonds only in aromatic rings.');
  const formula = mol.getMolecularFormula().formula;
  const id = mol.getIDCode();
  const warning = smiles.includes('.') ? 'Disconnected components have no defined relative 3D positions.'
    : metal ? 'Metal coordination geometry requires a separate model.'
    : mol.getAllAtoms() === 1 && !mol.getImplicitHydrogens(0) ? 'A single atom has no internal geometry.'
    : radical ? 'Local 3D generation does not support radicals.'
    : mol.getAllAtoms() > 80 || mol.getRotatableBondCount() > 16 ? 'This structure is too large or flexible for local 3D generation.'
    : '';
  return { mol, id, formula, warning, unknownStereo };
}

// Only fill in unknown parities on a copy. Keep explicit centres and double
// bonds, including those in partially specified inputs, tied to the same atoms.
function choices(source) {
  const { mol } = source;
  const atoms = Array.from({length: mol.getAtoms()}, (_, i) => mol.getAtomParity(i));
  const bonds = Array.from({length: mol.getBonds()}, (_, i) => mol.getBondParity(i));
  const centres = atoms.flatMap((p, i) => p === Molecule.cAtomParityUnknown ? [i] : []);
  const alkenes = bonds.flatMap((p, i) => p === Molecule.cBondParityUnknown ? [i] : []);
  const size = centres.length + alkenes.length;
  const variants = new Map();
  // Bound both CPU work and list size. Include the complementary assignment
  // early, even for molecules with many unspecified centres.
  for (let n = 0; n < 2 ** Math.min(4, size); n++) {
    const copy = mol.getCompactCopy();
    copy.ensureHelperArrays(Molecule.cHelperCIP);
    const bit = i => (i === 0 ? 0 : i < 4 ? (n >> i) & 1 : 0) ^ (n & 1);
    const a = atoms.slice(), b = bonds.slice();
    for (const j of alkenes) copy.setBondType(j, Molecule.cBondTypeDouble);
    centres.forEach((i,k) => {
      a[i] = bit(k) ? Molecule.cAtomParity2 : Molecule.cAtomParity1;
      copy.setAtomParity(i, a[i], false);
    });
    alkenes.forEach((j,k) => {
      b[j] = bit(centres.length+k) ? Molecule.cBondParityZor2 : Molecule.cBondParityEor1;
      copy.setBondParity(j, b[j], false);
    });
    copy.setParitiesValid(0);
    copy.setStereoBondsFromParity();
    if (alkenes.length) copy.inventCoordinates();
    // Recompute stereo from the drawing, discarding cached canonical IDs.
    copy.invalidateHelperArrays(Molecule.cHelperBitsStereo);
    copy.ensureHelperArrays(Molecule.cHelperCIP);
    if (a.some((p,i) => p && copy.getAtomParity(i) !== p) ||
        b.some((p,i) => p && copy.getBondParity(i) !== p)) continue;
    const id = copy.getIDCode();
    if (variants.has(id)) continue; // symmetry-equivalent assignments
    const smiles = copy.toIsomericSmiles();
    const verified = readSmiles(smiles);
    if (verified.id !== id || verified.unknownStereo || verified.formula !== source.formula) continue;
    const labels = [
      ...centres.map(i => ['', 'R', 'S'][copy.getAtomCIPParity(i)]),
      ...alkenes.map(i => ['', 'E', 'Z'][copy.getBondCIPParity(i)]),
    ];
    variants.set(id, { mol: copy, id, smiles, label: labels.every(Boolean) ? labels.join(', ') : '' });
  }
  return { variants: [...variants.values()], truncated: size > 4 };
}

function selectVariant(source, index) {
  const { variants, truncated } = choices(source);
  check(Number.isInteger(index) && variants[index], 'Choose an available stereoisomer.');
  const { mol, id, smiles, label } = variants[index];
  return { mol, id, formula: source.formula, stereo: { index, count: variants.length, smiles, truncated, label } };
}

// Recreate the expected assignment before trusting a re-opened file's metadata.
export function previewSmiles(input, stereoIndex) {
  check(typeof input === 'string' && input.length > 0 && input.length <= 4096);
  const source = readSmiles(input);
  check(source.unknownStereo && !source.warning, stereo);
  return selectVariant(source, stereoIndex).stereo;
}

let parameters;
async function loadParameters(resourceURL) {
  if (typeof location === 'undefined') {
    Resources.registerFromNodejs();
    return;
  }
  const url = new URL(resourceURL || 'resources.json', location.href);
  if (url.origin !== location.origin) throw new Error();
  const response = await fetch(url, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (!data?.['/resources/cod/bondLengthData.txt'] || !data['/resources/cod/torsionID.txt']) throw new Error();
  Resources.register(data);
}

function conformer(original) {
  const generator = new ConformerGenerator(42);
  const ready = generator.initializeConformers(original.getCompactCopy(), {
    strategy: ConformerGenerator.STRATEGY_ADAPTIVE_RANDOM, maxTorsionSets: 128,
  });
  const model = ready && generator.getNextConformerAsMolecule();
  check(model && model.is3D() && model.getAllAtoms() <= 500 && model.getAllBonds() <= 999);
  // Minimise on a copy. Unsupported force-field types or non-convergence
  // must not publish an intermediate geometry from a failed minimisation.
  if (model.getAllAtoms() > 2) {
    try {
      const candidate = model.getCompactCopy();
      const ff = new ForceFieldMMFF94(candidate, 'MMFF94');
      if (ff.minimise({ maxIts: 300 }) === 0 && Number.isFinite(ff.getTotalEnergy())) {
        return { model: candidate, minimised: true };
      }
    } catch { /* Retain the original conformer. */ }
  }
  return { model, minimised: false };
}

function writeSdf(mol, source, dimension, name, smiles, minimised = false) {
  const lines = mol.toMolfile().trimEnd().split('\n');
  check(lines[3]?.endsWith('V2000') && lines[1]?.slice(20, 22) === dimension + 'D');
  const title = String(name ?? '').replace(/[\x00-\x1F\x7F\u2028\u2029]/g, ' ').trim().slice(0, 160);
  lines[0] = title && title.trim() !== '$$$$' ? title : 'Custom molecule';
  const method = minimised ? 'OpenChemLib / MMFF94' : 'OpenChemLib';
  lines[2] = dimension === 3 ? method + ' estimated conformer (angstroms)' : 'OpenChemLib 2D diagram';
  const coordinates = new Set();
  for (let i = 0; i < mol.getAllAtoms(); i++) {
    // For some charged centres (e.g. PF6−) the writer emits the uncharged
    // valence even when it is below the validated, occupied valence.
    const declared = Number(lines[4 + i].slice(48, 51));
    if (declared && declared < mol.getOccupiedValence(i) && mol.getAtomCharge(i)) {
      lines[4 + i] = lines[4 + i].slice(0, 48) + '  0' + lines[4 + i].slice(51);
    }
    if (dimension === 3) {
      // OCL's V2000 writer rescales short average bonds to 1.5 (even water).
      // Keep the actual angstroms and apply the same OCL to MDL axis rotation.
      const point = [mol.getAtomX(i), -mol.getAtomY(i), -mol.getAtomZ(i)];
      check(point.every(value => Number.isFinite(value) && Math.abs(value) < 1000));
      lines[4 + i] = point.map(value => value.toFixed(4).padStart(10)).join('') + lines[4 + i].slice(30);
    }
    const xyz = lines[4 + i].slice(0, 30).trim().split(/\s+/).map(Number);
    check(xyz.length === 3 && xyz.every(Number.isFinite));
    coordinates.add(xyz.join(','));
  }
  check(coordinates.size === mol.getAllAtoms(), 'Atoms overlap in this drawing. Check the structure.');
  const text = lines.join('\n') + '\n';
  // Re-read the final CTAB, not the object before 3D generation. A different
  // isomer, protonation state or isotope must not silently replace the input.
  const restored = Molecule.fromMolfile(text);
  for (let i = 0; i < restored.getAllAtoms(); i++) {
    check(restored.getOccupiedValence(i) <= restored.getMaxValence(i), valence);
  }
  check(restored.getIDCode() === source.id && restored.getMolecularFormula().formula === source.formula,
    'The structure could not be preserved in V2000. Check charges and stereochemistry.');
  const preview = source.stereo ? '>  <CHEMVAULT_STEREO_PREVIEW>\n' + JSON.stringify(source.stereo) + '\n\n' : '';
  return text + '>  <CHEMVAULT_SMILES>\n' + smiles + '\n\n' + preview + '$$$$\n';
}

/** Generate a local V2000 record. A 2D record has no physical distance scale. */
export async function generateStructure(input, { name, dimension = 'auto', resourceURL, stereoIndex = 0 } = {}) {
  const smiles = typeof input === 'string' ? input.trim() : '';
  check(smiles && smiles.length <= 4096, 'Enter one SMILES string of up to 4,096 characters.');
  check(dimension === 'auto' || dimension === '2d', 'Choose automatic generation or a 2D drawing.');
  try {
    const source = readSmiles(smiles);
    const { mol, formula } = source;
    let warning = dimension === '2d' ? '' : source.warning;
    if (dimension === 'auto' && !warning) {
      try {
        await (parameters ??= loadParameters(resourceURL));
      } catch {
        parameters = undefined;
        warning = 'Local 3D parameters were unavailable. Retry when the site is accessible.';
      }
      if (!warning) {
        try {
          const target = source.unknownStereo ? selectVariant(source, stereoIndex) : source;
          const { model, minimised } = conformer(target.mol);
          const sdf = writeSdf(model, target, 3, name, smiles, minimised);
          if (target.stereo) return { sdf, smiles, formula, dimension: 3, stereo: target.stereo,
            warning: 'Assumed stereochemistry. This local 3D estimate shows one possible isomer. Verify it before use.' };
          return { sdf, smiles, formula, dimension: 3, warning: 'Locally estimated 3D conformer. Verify the geometry before use.' };
        } catch {
          warning = 'Could not verify a 3D conformer with the same structure and stereochemistry.';
        }
      }
    }
    const sdf = writeSdf(mol, source, 2, name, smiles);
    // Previews also request 2D. Expose known limits without running a
    // conformer calculation or treating a requested drawing as an error.
    const limitation = { reason: warning || source.warning, unknownStereo: source.unknownStereo };
    return { sdf, smiles, formula, dimension: 2, limitation, warning: warning ? warning + ' Showing a 2D diagram.' : '' };
  } catch (error) {
    if (error instanceof GenerationError) throw error;
    throw new GenerationError(invalid);
  }
}
