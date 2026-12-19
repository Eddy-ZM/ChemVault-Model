import { Molecule } from 'openchemlib';

export type BondOrder = 1 | 2 | 3 | 'aromatic' | 'wedge' | 'dash' | 'cross';
export type AtomNode = {
  id: string; x: number; y: number; element: string;
  charge?: number; mass?: number; radical?: number; valence?: number;
};
export type BondEdge = { id: string; from: string; to: string; order: BondOrder };
export type SketchState = { atoms: AtomNode[]; bonds: BondEdge[] };

const bondTypes = new Map<BondOrder, number>([
  [1, Molecule.cBondTypeSingle], [2, Molecule.cBondTypeDouble], [3, Molecule.cBondTypeTriple],
  ['aromatic', Molecule.cBondTypeDelocalized], ['wedge', Molecule.cBondTypeUp],
  ['dash', Molecule.cBondTypeDown], ['cross', Molecule.cBondTypeCross]
]);

export function sketchLabel(atom: AtomNode) {
  const element = atom.element.charAt(0).toUpperCase() + atom.element.slice(1);
  const charge = atom.charge ? (Math.abs(atom.charge) === 1 ? '' : Math.abs(atom.charge)) + (atom.charge > 0 ? '+' : '−') : '';
  const radical = atom.radical === Molecule.cAtomRadicalStateD ? '•' :
    atom.radical === Molecule.cAtomRadicalStateT ? '••' : atom.radical === Molecule.cAtomRadicalStateS ? '∶' : '';
  return (atom.mass || '') + element + charge + radical;
}

// Serialize the entire graph, including side chains, ring closure bonds,
// isolated fragments, charges and stereo bonds. A partial SMILES is unsafe.
export function graphToSmiles(atoms: AtomNode[], bonds: BondEdge[]) {
  if (!atoms.length || atoms.length > 500 || bonds.length > 999) return '';
  try {
    const molecule = new Molecule(atoms.length, bonds.length);
    const ids = new Map<string, number>();
    for (const atom of atoms) {
      const number = Molecule.getAtomicNoFromLabel(atom.element);
      if (!number) return '';
      const index = molecule.addAtom(number);
      ids.set(atom.id, index);
      molecule.setAtomX(index, atom.x);
      molecule.setAtomY(index, atom.y);
      if (atom.charge) molecule.setAtomCharge(index, atom.charge);
      if (atom.mass) molecule.setAtomMass(index, atom.mass);
      if (atom.radical) molecule.setAtomRadical(index, atom.radical);
      if (atom.valence != null && atom.valence >= 0) molecule.setAtomAbnormalValence(index, atom.valence);
    }
    for (const bond of bonds) {
      const a = ids.get(bond.from), b = ids.get(bond.to), type = bondTypes.get(bond.order);
      if (a == null || b == null || type == null || a === b) return '';
      molecule.setBondType(molecule.addBond(a, b), type);
    }
    if (molecule.getAllBonds() !== bonds.length) return '';
    molecule.ensureHelperArrays(Molecule.cHelperCIP);
    for (let i = 0; i < molecule.getAllAtoms(); i++) {
      if ((molecule.getStereoProblem(i) && molecule.getAtomParity(i) !== Molecule.cAtomParityUnknown) ||
          molecule.getOccupiedValence(i) > molecule.getMaxValence(i)) return '';
    }
    for (let i = 0; i < molecule.getAllBonds(); i++) {
      const type = molecule.getBondType(i);
      if (type === Molecule.cBondTypeDelocalized && !molecule.isAromaticBond(i)) return '';
      if ((type === Molecule.cBondTypeUp || type === Molecule.cBondTypeDown) &&
          ![Molecule.cAtomParity1, Molecule.cAtomParity2].includes(molecule.getAtomParity(molecule.getBondAtom(0, i)))) return '';
    }
    return molecule.toIsomericSmiles();
  } catch {
    return '';
  }
}

// Layout only a verified 2D record. Reject any unsupported feature whose
// reconstruction would silently change the identity in the editable canvas.
export function sketchFromRecord(sdf: string, width: number, height: number, length: number): SketchState {
  const source = Molecule.fromMolfile(sdf);
  const unsupported = new Error('This drawing cannot preserve every atom or bond. Keep editing the SMILES instead.');
  if (!source.getAllAtoms() || source.getAllAtoms() > 500 || source.getAllBonds() > 999) throw unsupported;
  const atoms: AtomNode[] = [];
  const bonds: BondEdge[] = [];
  for (let i = 0; i < source.getAllAtoms(); i++) {
    atoms.push({ id: 'input-' + i, element: source.getAtomLabel(i), charge: source.getAtomCharge(i),
      radical: source.getAtomRadical(i), valence: source.getAtomAbnormalValence(i),
      mass: source.getAtomMass(i), x: source.getAtomX(i), y: source.getAtomY(i) });
  }
  for (let i = 0; i < source.getAllBonds(); i++) {
    const order = [...bondTypes].find(([, type]) => type === source.getBondType(i))?.[0];
    if (!order) throw unsupported;
    bonds.push({ id: 'input-bond-' + i, order,
      from: atoms[source.getBondAtom(0, i)].id, to: atoms[source.getBondAtom(1, i)].id });
  }
  const x = atoms.map(atom => atom.x), y = atoms.map(atom => atom.y);
  const left = Math.min(...x), top = Math.min(...y);
  const spanX = Math.max(...x) - left, spanY = Math.max(...y) - top;
  const scale = Math.min(length / (source.getAverageBondLength(false) || 1), (width - 80) / spanX, (height - 80) / spanY);
  for (const atom of atoms) {
    atom.x = width / 2 + scale * (atom.x - left - spanX / 2);
    atom.y = height / 2 + scale * (atom.y - top - spanY / 2);
  }
  const smiles = graphToSmiles(atoms, bonds);
  if (!smiles || Molecule.fromSmiles(smiles).getIDCode() !== source.getIDCode()) throw unsupported;
  return { atoms, bonds };
}
