'use client';

export type Representation = 'ball-and-stick' | 'stick' | 'sphere' | 'line' | 'surface' | 'cartoon' | 'space-filling';

const REPRESENTATIONS: Array<{ value: Representation; label: string }> = [
  { value: 'ball-and-stick', label: 'Ball and stick' },
  { value: 'stick', label: 'Stick' },
  { value: 'sphere', label: 'Sphere' },
  { value: 'line', label: 'Line' },
  { value: 'cartoon', label: 'Cartoon for PDB' },
  { value: 'surface', label: 'Surface' },
  { value: 'space-filling', label: 'Space-filling' }
];

const BACKGROUNDS = [
  { value: 'white', label: 'Light' },
  { value: 'black', label: 'Dark' },
  { value: 'transparent', label: 'Transparent' }
];

type Props = {
  disabled?: boolean;
  representation: Representation;
  background: string;
  showHydrogens: boolean;
  showAtomLabels: boolean;
  allowCartoonRepresentation?: boolean;
  onRepresentationChange: (value: Representation) => void;
  onBackgroundChange: (value: string) => void;
  onToggleHydrogens: () => void;
  onToggleAtomLabels: () => void;
  onResetView: () => void;
};

export function DisplayControls({
  disabled,
  representation,
  background,
  showHydrogens,
  showAtomLabels,
  allowCartoonRepresentation = true,
  onRepresentationChange,
  onBackgroundChange,
  onToggleHydrogens,
  onToggleAtomLabels,
  onResetView
}: Props) {
  const representationOptions = allowCartoonRepresentation
    ? REPRESENTATIONS
    : REPRESENTATIONS.filter((entry) => entry.value !== 'cartoon');
  const selectedRepresentation = allowCartoonRepresentation || representation !== 'cartoon' ? representation : 'ball-and-stick';

  return (
    <section aria-label="Display Controls" className="studio-controls">
      <fieldset disabled={disabled} aria-label="Viewer settings">
        <label>
          <span>Mode</span>
          <select
            value={selectedRepresentation}
            onChange={(event) => onRepresentationChange(event.target.value as Representation)}
            className="cv-field"
          >
            {representationOptions.map((entry) => (
              <option key={entry.value} value={entry.value}>{entry.label}</option>
            ))}
          </select>
        </label>

        <label>
          <span>Background</span>
          <select
            value={background}
            onChange={(event) => onBackgroundChange(event.target.value)}
            className="cv-field"
          >
            {BACKGROUNDS.map((entry) => (
              <option key={entry.value} value={entry.value}>{entry.label}</option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={onToggleHydrogens}
          aria-pressed={showHydrogens}
          className="cv-btn"
        >
          {showHydrogens ? 'H shown' : 'H hidden'}
        </button>
        <button
          type="button"
          onClick={onToggleAtomLabels}
          aria-pressed={showAtomLabels}
          className="cv-btn"
        >
          {showAtomLabels ? 'Labels on' : 'Labels off'}
        </button>
        <button type="button" onClick={onResetView} className="cv-btn">
          Reset
        </button>
      </fieldset>
    </section>
  );
}
