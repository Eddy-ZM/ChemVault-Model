'use client';

import { ReactNode } from 'react';

type ExportAvailability = {
  smiles: boolean;
  structure: 'sdf' | 'mol' | 'xyz' | 'pdb' | 'cif' | null;
  image: boolean;
};

export type ExportNameSource = 'auto' | 'name' | 'smiles' | 'identifier' | 'source-file' | 'custom';

const NAME_SOURCES: Array<{ value: ExportNameSource; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'name', label: 'Molecule name' },
  { value: 'smiles', label: 'SMILES' },
  { value: 'identifier', label: 'ID' },
  { value: 'source-file', label: 'Source file' },
  { value: 'custom', label: 'Custom' }
];

type Props = {
  available: ExportAvailability;
  customName: string;
  namePreview: string;
  nameSource: ExportNameSource;
  loadingExport?: boolean;
  onCustomNameChange: (value: string) => void;
  onExportSmiles: () => void;
  onExportStructure: () => void;
  onExportPng: () => void;
  onNameSourceChange: (value: ExportNameSource) => void;
};

export function ExportPanel({
  available,
  customName,
  namePreview,
  nameSource,
  loadingExport,
  onCustomNameChange,
  onExportSmiles,
  onExportStructure,
  onExportPng,
  onNameSourceChange
}: Props) {
  return (
    <section className="studio-export" aria-label="Export actions">
      <div>
        <h3>Export</h3>
        <label>
          Filename
          <select
            className="cv-field"
            value={nameSource}
            onChange={(event) => onNameSourceChange(event.target.value as ExportNameSource)}
          >
            {NAME_SOURCES.map((source) => (
              <option key={source.value} value={source.value}>{source.label}</option>
            ))}
          </select>
        </label>
        {nameSource === 'custom' && (
          <input
            type="text"
            value={customName}
            onChange={(event) => onCustomNameChange(event.target.value)}
            placeholder={namePreview}
            className="cv-field"
            aria-label="Custom export filename"
          />
        )}
        <span title={namePreview}>{namePreview}</span>
      </div>
      <div>
        <p>Save before leaving. Coordinates keep their format. SMILES uses the editor text, which may differ from the viewer.</p>
        <div className="studio-export-actions">
          <ExportButton disabled={!available.smiles || loadingExport} onClick={onExportSmiles}>SMILES</ExportButton>
          <ExportButton disabled={!available.structure || loadingExport} onClick={onExportStructure}>
            {available.structure?.toUpperCase() || 'Structure'}
          </ExportButton>
          <ExportButton disabled={!available.image || loadingExport} onClick={onExportPng}>PNG</ExportButton>
        </div>
      </div>
    </section>
  );
}

function ExportButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="cv-btn">{children}</button>;
}
