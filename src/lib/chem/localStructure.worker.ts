import { Molecule } from 'openchemlib';
import { generateStructure, previewSmiles } from './generate.js';
import { verifiedPreview } from './localDraft';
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
      stereoIndex: data.stereoIndex,
      resourceURL: '/vendor/openchemlib-9.26.0/resources.json'
    });
    let molecule = Molecule.fromMolfile(model.sdf);
    if (data.verifySdf) {
      const preview = verifiedPreview(data, previewSmiles);
      const original = Molecule.fromMolfile(data.verifySdf);
      const expected = preview ? Molecule.fromSmiles(preview.smiles) : molecule;
      if (original.getIDCode() !== expected.getIDCode() || original.getMolecularFormula().formula !== model.formula) {
        throw new Error('The SMILES field does not match the coordinates. The current model is unchanged.');
      }
      molecule = original;
      model.stereo = preview;
      if (preview) model.warning = 'The saved 3D coordinates use an assumed stereoisomer.';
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
