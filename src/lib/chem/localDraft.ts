import type { StereoPreview } from './generate';

export type LocalInput = {
  smiles: string;
  name: string;
  dimension: 'auto' | '2d';
  stereoIndex?: number;
  verifySdf?: string;
  verifyStereo?: string;
};

// Accept one complete ChemVault export. The worker verifies its molecular
// identity before the editor can adopt the input string or coordinates.
export function exportedDraft(sdf: string): LocalInput | null {
  if (sdf.length > 2 * 1024 * 1024) return null;
  const match = /\n>  <CHEMVAULT_SMILES>\r?\n(\S{1,4096})\r?\n\r?\n(?:>  <CHEMVAULT_STEREO_PREVIEW>\r?\n([^\r\n]{1,16384})\r?\n\r?\n)?\$\$\$\$\s*$/.exec(sdf);
  const [name, header] = sdf.split(/\r?\n/, 2);
  if (!match || (sdf.match(/^\$\$\$\$[ \t]*$/gm) || []).length !== 1 ||
      (sdf.match(/<CHEMVAULT_SMILES>/g) || []).length !== 1 ||
      (sdf.match(/<CHEMVAULT_STEREO_PREVIEW>/g) || []).length !== Number(Boolean(match?.[2])) ||
      name.length > 160 || !/^[23]D$/.test(header?.slice(20, 22)) || (match[2] && header.slice(20, 22) !== '3D')) {
    if (sdf.includes('<CHEMVAULT_STEREO_PREVIEW>')) throw new Error('Invalid stereoisomer preview. The current model is unchanged.');
    return null;
  }
  return { name, smiles: match[1], dimension: '2d', verifySdf: sdf, verifyStereo: match[2] };
}

export function verifiedPreview(input: LocalInput, resolve: (smiles: string, index: number) => StereoPreview) {
  if (!input.verifyStereo) return undefined;
  try {
    const saved = JSON.parse(input.verifyStereo);
    if (Number.isSafeInteger(saved?.index) && saved.index >= 0) {
      const expected = resolve(input.smiles, saved.index);
      if (saved.index === expected.index && saved.count === expected.count && saved.smiles === expected.smiles &&
          saved.truncated === expected.truncated && (saved.label === undefined || saved.label === expected.label)) {
        return expected;
      }
    }
  } catch {
    // Invalid JSON or an impossible isomer index must not silently select a different preview.
  }
  throw new Error('The saved stereoisomer does not match the input SMILES. The current model is unchanged.');
}
