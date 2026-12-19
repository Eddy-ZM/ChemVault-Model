'use client';

import { FormEvent, useState } from 'react';
import { suggestCompounds } from '@/lib/chem/compoundNames';

const EXAMPLES = ['Water', 'Ethanol', 'Benzene', 'Caffeine', 'Aspirin', 'Paracetamol', 'Ibuprofen', 'Glucose'];

type Props = {
  query: string;
  setQuery: (query: string) => void;
  onSearch: (query: string) => Promise<void>;
  onCreate: () => void;
  loading?: boolean;
  error?: string | null;
};

export function SearchMode({ query, setQuery, onSearch, onCreate, loading, error }: Props) {
  const [showMatches, setShowMatches] = useState(false);
  const suggestions = showMatches || error ? suggestCompounds(query) : [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setShowMatches(false);
    await onSearch(query);
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Search PubChem</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Enter an English or common Chinese name, synonym or CID. Check the compound before editing its SMILES.
        </p>
      </div>

      <form onSubmit={submit} className="studio-query">
        <label htmlFor="compound-search">Compound name or CID</label>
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
          {loading ? 'Searching' : 'Search PubChem'}
        </button>
      </form>

      {error ? <p role="alert" className="cv-callout mt-3" data-state="error">{error}</p> : null}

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

      <div className="studio-create">
        <button type="button" className="cv-btn" onClick={onCreate} disabled={loading}>Create locally</button>
        <p>Build from SMILES or a drawing without a database.</p>
      </div>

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
