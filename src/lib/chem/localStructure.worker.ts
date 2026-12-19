import { Molecule } from 'openchemlib';
import { generateStructure } from './generate.js';
import { emptyProperties } from './moleculeUtils';
import type { LocalInput, LocalReply } from './localStructure';

// Only the same-origin static conformer data is fetched. Names, SMILES and
// coordinates stay in this window and its short-lived dedicated worker.
self.onmessage = async ({ data }: MessageEvent<LocalInput>) => {
  let reply: LocalReply;
  try {
    const model = await generateStructure(data.smiles, {
      name: data.name,
      dimension: data.dimension,
      resourceURL: '/vendor/openchemlib-9.26.0/resources.json'
    });
    const molecule = Molecule.fromMolfile(model.sdf);
    if (data.verifySdf) {
      const original = Molecule.fromMolfile(data.verifySdf);
      if (original.getIDCode() !== molecule.getIDCode() || original.getMolecularFormula().formula !== model.formula) {
        throw new Error('The SMILES field does not match the coordinates. The current model is unchanged.');
      }
      model.sdf = data.verifySdf;
      model.dimension = model.sdf.split(/\r?\n/, 2)[1].slice(20, 22) === '3D' ? 3 : 2;
    }
    const mass = molecule.getMolecularFormula();
    const properties = emptyProperties();
    properties.formula = model.formula;
    properties.molecularWeight = Number(mass.relativeWeight.toFixed(5));
    properties.exactMass = mass.absoluteWeight;
    properties.formalCharge = 0;
    properties.heavyAtomCount = 0;
    for (let i = 0; i < molecule.getAllAtoms(); i += 1) {
      properties.formalCharge += molecule.getAtomCharge(i);
      if (molecule.getAtomicNo(i) > 1) properties.heavyAtomCount++;
    }
    reply = { model: { ...model, properties } };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : 'Check the SMILES and try again.' };
  }
  self.postMessage(reply);
};
