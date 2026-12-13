'use client';

import { FormEvent, useState } from 'react';

const EXAMPLES = ['Water', 'Ethanol', 'Benzene', 'Caffeine', 'Aspirin', 'Paracetamol', 'Ibuprofen', 'Glucose'];

type Props = {
  onSearch: (query: string) => Promise<void>;
  loading?: boolean;
  error?: string | null;
};

export function SearchMode({ onSearch, loading, error }: Props) {
  const [query, setQuery] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSearch(query);
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Search PubChem</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Search by compound name, synonym or CID. If several compounds match, check the name and CID before loading.
        </p>
      </div>

      <form onSubmit={submit} className="studio-query">
        <label htmlFor="compound-search">Compound name or CID</label>
        <input
          id="compound-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="cv-field"
          placeholder="Caffeine or 2519"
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

      <div className="mt-5">
        <p className="text-sm font-semibold text-slate-700">Search examples</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setQuery(example.toLowerCase());
                onSearch(example.toLowerCase());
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
