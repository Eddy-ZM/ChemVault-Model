'use client';

import { FormEvent, useState } from 'react';

const EXAMPLES = ['1CRN', '4HHB', '1BNA'];

type Props = {
  onLoadPdb: (pdbId: string) => Promise<void>;
  loading?: boolean;
  error?: string | null;
  metadata?: { pdbId?: string; title?: string | null; resolution?: number | null; experimentalMethod?: string | null };
};

export function PdbMode({ onLoadPdb, loading, error, metadata }: Props) {
  const [pdbId, setPdbId] = useState('1CRN');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onLoadPdb(pdbId);
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Load a PDB structure</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Look up protein or nucleic acid structures in RCSB PDB.
        </p>
      </div>

      <form onSubmit={submit} className="studio-query">
        <label htmlFor="pdb-id">PDB ID</label>
        <input
          id="pdb-id"
          value={pdbId}
          onChange={(event) => setPdbId(event.target.value.toUpperCase())}
          maxLength={4}
          className="cv-field"
          placeholder="1CRN"
        />
        <button
          type="submit"
          disabled={loading}
          className="cv-btn cv-primary"
        >
          {loading ? 'Loading' : 'Load PDB'}
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setPdbId(example);
              onLoadPdb(example);
            }}
            disabled={loading}
            className="cv-btn"
          >
            {example}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="cv-callout mt-3" data-state="error">{error}</p> : null}

      {metadata?.pdbId ? (
        <div className="mt-5 grid gap-3 rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm md:grid-cols-4">
          <p><span className="block text-xs text-slate-500">PDB ID</span><span className="font-semibold text-slate-950">{metadata.pdbId}</span></p>
          <p className="md:col-span-2"><span className="block text-xs text-slate-500">Title</span><span className="text-slate-800">{metadata.title || 'Not available'}</span></p>
          <p><span className="block text-xs text-slate-500">Resolution</span><span className="text-slate-800">{metadata.resolution ? `${metadata.resolution} Å` : 'Not available'}</span></p>
          <p className="md:col-span-4"><span className="block text-xs text-slate-500">Experimental method</span><span className="text-slate-800">{metadata.experimentalMethod || 'Not available'}</span></p>
        </div>
      ) : null}
    </section>
  );
}
