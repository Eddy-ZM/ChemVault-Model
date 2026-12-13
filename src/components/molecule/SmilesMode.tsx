'use client';

import { FormEvent, useEffect, useState } from 'react';

const EXAMPLES = [
  { label: 'Ethanol', value: 'CCO' },
  { label: 'Benzene', value: 'c1ccccc1' },
  { label: 'Aspirin', value: 'CC(=O)OC1=CC=CC=C1C(=O)O' },
  { label: 'Caffeine', value: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C' }
];

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  onLoad: (value: string) => Promise<void>;
  onClear: () => void;
  onCopy?: (value: string) => void;
  loading?: boolean;
  error?: string | null;
};

export function SmilesMode({ value, onValueChange, onLoad, onClear, onCopy, loading, error }: Props) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const updateDraft = (next: string) => {
    setDraft(next);
    onValueChange(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onLoad(draft);
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Enter SMILES</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Editing stays on this device. Load SMILES sends the notation for 3D generation and property lookup.
        </p>
      </div>

      <form onSubmit={submit} className="mt-5 space-y-4">
        <label htmlFor="smiles-entry">SMILES notation</label>
        <textarea
          id="smiles-entry"
          value={draft}
          onChange={(event) => updateDraft(event.target.value)}
          className="studio-smiles cv-field"
          placeholder="Paste or type a SMILES string, e.g. CCO or c1ccccc1"
          spellCheck={false}
        />
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={loading}
            className="cv-btn cv-primary"
          >
            {loading ? 'Loading' : 'Load SMILES'}
          </button>
          <button
            type="button"
            onClick={() => {
              updateDraft('');
              onClear();
            }}
            className="cv-btn"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => onCopy?.(draft)}
            disabled={!draft.trim()}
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
              onClick={() => updateDraft(example.value)}
              className="cv-btn"
            >
              {example.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
