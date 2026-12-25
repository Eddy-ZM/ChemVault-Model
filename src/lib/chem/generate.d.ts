// generate.js mirrors ChemVault's web/chem/generate.js. Keep both copies in sync.
export type StereoPreview = {
  index: number;
  count: number;
  smiles: string;
  truncated: boolean;
  label?: string;
};

export type GeneratedStructure = {
  sdf: string;
  smiles: string;
  formula: string;
  dimension: 2 | 3;
  warning: string;
  stereo?: StereoPreview;
};

export function previewSmiles(input: string, stereoIndex: number): StereoPreview;

export function generateStructure(
  smiles: string,
  options?: { name?: string; dimension?: 'auto' | '2d'; resourceURL?: string; stereoIndex?: number }
): Promise<GeneratedStructure>;
