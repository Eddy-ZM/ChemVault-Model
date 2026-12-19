'use client';

import { LocalBuild, LocalBuildControls } from './LocalBuildControls';

const EXAMPLES = [
  { label: 'Ethanol', value: 'CCO' },
  { label: 'Benzene', value: 'c1ccccc1' },
  { label: 'Aspirin', value: 'CC(=O)OC1=CC=CC=C1C(=O)O' },
  { label: 'Caffeine', value: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C' }
];

type Props = {
  local: LocalBuild;
  value: string;
  onValueChange: (value: string) => void;
  onLoad: (value: string) => Promise<void>;
  onClear: () => void;
  onCopy?: (value: string) => void;
  loading?: boolean;
  error?: string | null;
};

export function SmilesMode({ value, onValueChange, onLoad, onClear, onCopy, loading, error, local }: Props) {
  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Enter SMILES</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Enter a structure here or use Draw to sketch it. Give it any name you like.
        </p>
      </div>

      <form onSubmit={event => {
        event.preventDefault();
        if (!loading && value.trim()) void local.onBuild(value);
      }} className="mt-5">
        <label htmlFor="smiles-entry">SMILES notation</label>
        <textarea
          id="smiles-entry"
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className="studio-smiles cv-field"
          placeholder="Paste or type a SMILES string, e.g. CCO or c1ccccc1"
          spellCheck={false}
        />
        <LocalBuildControls local={local} value={value} disabled={loading} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onClear}
            className="cv-btn"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => onCopy?.(value)}
            disabled={!value.trim()}
            className="cv-btn"
          >
            Copy SMILES
          </button>
        </div>
      </form>

      {error ? <p role="alert" className="cv-callout mt-3" data-state="error">{error}</p> : null}

      <div className="mt-5">
        <p className="text-sm font-semibold text-slate-700">Common SMILES</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example.label}
              type="button"
              onClick={() => onValueChange(example.value)}
              className="cv-btn"
            >
              {example.label}
            </button>
          ))}
        </div>
      </div>
      <div className="studio-online">
        <p><strong>Online</strong> · Load SMILES sends the notation for 3D generation and property lookup.</p>
        <button type="button" disabled={loading || !value.trim()} className="cv-btn" onClick={() => onLoad(value)}>
          {loading ? 'Loading' : 'Load SMILES'}
        </button>
      </div>
    </section>
  );
}
