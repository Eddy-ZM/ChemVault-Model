'use client';

import { FormEvent, useState } from 'react';
import { suggestCompounds } from '@/lib/chem/compoundNames';
import { searchSmiles } from '@/lib/chem/smiles';

const EXAMPLES = ['Water', 'Ethanol', 'Benzene', 'Caffeine', 'Aspirin', 'Paracetamol', 'Ibuprofen', 'Glucose'];

type Props = {
  query: string;
  setQuery: (query: string) => void;
  onSearch: (query: string) => Promise<void>;
  onCreate: (target: 'smiles' | 'draw' | 'build', smiles?: string) => void;
  loading?: boolean;
  error?: string | null;
};

export function SearchMode({ query, setQuery, onSearch, onCreate, loading, error }: Props) {
  const [showMatches, setShowMatches] = useState(false);
  const structure = searchSmiles(query);
  const localSmiles = structure?.automatic ? structure.value : undefined;
  const suggestions = localSmiles === undefined && (showMatches || error) ? suggestCompounds(query) : [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setShowMatches(false);
    if (localSmiles !== undefined) return onCreate('build', localSmiles);
    await onSearch(query);
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">{localSmiles !== undefined ? 'Build from SMILES' : 'Search PubChem'}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Search online by English or Chinese name, synonym or CID. To build privately, prefix your structure with <code>SMILES:</code> as in <code>SMILES: CCO</code>.
        </p>
      </div>

      <form onSubmit={submit} className="studio-query">
        <label htmlFor="compound-search">Compound name, CID or SMILES</label>
        <input
          id="compound-search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShowMatches(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) setShowMatches(false);
          }}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          className="cv-field"
          placeholder="Caffeine, 咖啡因 or 2519"
        />
        <button
          type="submit"
          disabled={loading}
          className="cv-btn cv-primary"
        >
          {loading ? 'Searching' : localSmiles !== undefined ? 'Build 3D locally' : 'Search PubChem'}
        </button>
      </form>

      {error ? <p role="alert" className="cv-callout mt-3" data-state="error">{error}</p> : null}

      <div className="studio-create">
        {structure && !structure.automatic && (
          <button type="button" className="cv-btn" onClick={() => onCreate('build', structure.value)} disabled={loading}>
            Use as SMILES
          </button>
        )}
        <button type="button" className="cv-btn" onClick={() => onCreate('smiles', localSmiles)} disabled={loading}>Create locally</button>
        <button type="button" className="cv-btn" onClick={() => onCreate('draw', localSmiles)} disabled={loading}>Draw structure</button>
        <p>{localSmiles !== undefined
          ? 'Edit this structure on your device. If 3D is unavailable, you can still edit the 2D diagram.'
          : structure
            ? 'Use as SMILES builds on this device. Search PubChem sends the query online.'
            : 'Use the name above as a label. Enter SMILES or draw the molecule to build it on this device.'}</p>
      </div>

      {suggestions.length > 0 && (
        <div className="studio-suggestions" role="group" aria-label="Matching compounds">
          <p>Local matches · choose one to load from PubChem</p>
          {suggestions.map(compound => (
            <button
              key={compound.cid}
              type="button"
              disabled={loading}
              onClick={() => {
                setShowMatches(false);
                setQuery(compound.name);
                void onSearch(String(compound.cid));
              }}
            >
              <span>{[compound.name, compound.aliases.find(alias => /\p{Script=Han}/u.test(alias))].filter(Boolean).join(' · ')}</span>
              <span>CID {compound.cid}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-5">
        <p className="text-sm font-semibold text-slate-700">Search examples</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setShowMatches(false);
                setQuery(example);
                void onSearch(example);
              }}
              disabled={loading}
              className="cv-btn"
            >
              {example}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
