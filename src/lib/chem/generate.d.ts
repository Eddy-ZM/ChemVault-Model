// generate.js mirrors ChemVault's web/chem/generate.js. Keep both copies in sync.
export type GeneratedStructure = {
  sdf: string;
  smiles: string;
  formula: string;
  dimension: 2 | 3;
  warning: string;
};

export function generateStructure(
  smiles: string,
  options?: { name?: string; dimension?: 'auto' | '2d'; resourceURL?: string }
): Promise<GeneratedStructure>;
