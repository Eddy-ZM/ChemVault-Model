'use client';

export type LocalBuild = {
  name: string;
  onNameChange: (name: string) => void;
  planar: boolean;
  onPlanarChange: (planar: boolean) => void;
  onBuild: (value: string) => Promise<void>;
};

export function LocalBuildControls({ local, value, disabled }: {
  local: LocalBuild;
  value: string;
  disabled?: boolean;
}) {
  return (
    <div className="studio-build">
      <label htmlFor="local-name">Molecule name <span>(optional)</span></label>
      <input
        id="local-name"
        className="cv-field"
        placeholder="Custom molecule"
        autoComplete="off"
        spellCheck={false}
        value={local.name}
        maxLength={160}
        onChange={event => local.onNameChange(event.target.value)}
      />
      <div>
        <button type="button" className="cv-btn cv-primary"
          onClick={() => local.onBuild(value)} disabled={disabled || !value.trim()}>
          Build locally
        </button>
        <label>
          <input type="checkbox" checked={local.planar} onChange={event => local.onPlanarChange(event.target.checked)} />
          2D only
        </label>
      </div>
      <p>Generate on this device without sending the structure or name. 3D coordinates are estimates.</p>
    </div>
  );
}
