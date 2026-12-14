'use client';

export function DataProcessingNotice() {
  return (
    <details
      className="studio-data"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
    >
      <summary>Local files and online services</summary>
      <div>
        <p><strong>Local</strong> · Draw in 2D or open MOL, SDF, XYZ, PDB or CIF coordinates up to 8 MiB. Download your work before leaving.</p>
        <p><strong>Online</strong> · Name and PDB ID searches, properties and 3D generation use online services. This includes SMILES from SMI, SMILES and TXT files. Only send structures you can share.</p>
        <p><strong>Measuring a model?</strong> Save a compatible V2000 MOL or SDF file up to 2 MiB and import it in <a href="https://chemvault.science/workbench" data-cv-link="main" data-cv-path="/workbench" tabIndex={0} target="_blank" rel="noopener noreferrer">Molecular Workbench (new tab)</a>. Measurements need 3D coordinates.</p>
      </div>
    </details>
  );
}
