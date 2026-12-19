'use client';

export function WorkbenchImport() {
  return <a href="https://chemvault.science/workbench?open=file" data-cv-link="main" data-cv-path="/workbench?open=file"
    className="font-semibold underline underline-offset-2" target="_blank" rel="noopener noreferrer">Open a file in Workbench (new tab)</a>;
}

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
        <p><strong>Local</strong> · Use Build locally in SMILES, Draw or Upload, or open MOL, SDF, XYZ, PDB or CIF coordinates up to 8 MiB. Download your work before leaving.</p>
        <p><strong>Online</strong> · PubChem and PDB searches, Load SMILES, Generate 3D Model and Load File for SMI, SMILES or TXT use online services. Only send structures you can share.</p>
        <p><strong>Measuring a model?</strong> Download a V2000 MOL or SDF file up to 2 MiB. Measurements need 3D coordinates. <WorkbenchImport />.</p>
      </div>
    </details>
  );
}
