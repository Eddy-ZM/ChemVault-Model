'use client';

export function DataProcessingNotice() {
  return (
    <details
      className="studio-data"
      onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.open = false; }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
    >
      <summary>Local files and online services</summary>
      <div>
        <p><strong>On this device</strong> · The viewer opens MOL, SDF, XYZ, PDB and CIF coordinates locally. Desktop engines run on your computer.</p>
        <p><strong>Online</strong> · Searches, property calculations and 3D generation use web services. This includes SMILES read from SMI, SMILES or TXT files.</p>
        <p>Only send structures you are authorised to share.</p>
      </div>
    </details>
  );
}
