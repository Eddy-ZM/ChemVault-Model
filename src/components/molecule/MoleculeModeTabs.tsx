'use client';

export type MoleculeMode = 'search' | 'smiles' | 'draw' | 'upload' | 'pdb';

export const MOLECULE_MODES: Array<{ id: MoleculeMode; label: string }> = [
  { id: 'search', label: 'Search' },
  { id: 'smiles', label: 'SMILES' },
  { id: 'draw', label: 'Draw' },
  { id: 'upload', label: 'Upload' },
  { id: 'pdb', label: 'PDB' }
];

type Props = {
  activeMode: MoleculeMode;
  onChange: (mode: MoleculeMode) => void;
};

export function MoleculeModeTabs({ activeMode, onChange }: Props) {
  return (
    <div role="group" aria-label="Structure input" className="studio-modes">
      {MOLECULE_MODES.map((mode) => (
        <button
          key={mode.id}
          type="button"
          onClick={() => onChange(mode.id)}
          aria-pressed={activeMode === mode.id}
          aria-controls="structure-input"
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}
