import Image from 'next/image';
import Link from 'next/link';
import { DesktopQuantumWelcome } from '@/components/home/DesktopQuantumWelcome';
import { studioMetadata } from './studioMetadata';

export const metadata = studioMetadata('/', '', 'Draw molecules or open MOL, SDF, XYZ, PDB and CIF files in your browser. Look up compounds, inspect structures in 3D and export coordinates or images.');

const workflows = [
  { mode: 'upload', action: 'Open a file', detail: 'View MOL, SDF, XYZ, PDB or CIF locally, up to 8 MiB.' },
  { mode: 'draw', action: 'Draw a molecule', detail: 'Sketch in 2D on this device. Generate 3D online.' },
  { mode: 'smiles', action: 'Enter SMILES', detail: 'Send a SMILES string to the online 3D service.' },
  { mode: 'search', action: 'Search PubChem', detail: 'Look up a name or compound ID online.' },
  { mode: 'pdb', action: 'Look up a PDB ID', detail: 'Retrieve a structure online from RCSB PDB.' }
];

export default function HomePage() {
  return (
    <main className="studio-home" id="main">
      <section className="studio-intro" aria-labelledby="start-title">
        <div className="studio-start">
          <h1 id="start-title">Molecule Studio</h1>
          <p>Draw or import a structure, inspect it in 3D and export your work. You can start without an account.</p>
          <nav aria-label="Start a workflow">
            {workflows.map(({ mode, action, detail }) => (
              <Link key={mode} href={{ pathname: '/molecule', query: { mode } }}>
                <strong>{action}</strong>
                <span>{detail}</span>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </nav>
          <div className="studio-actions">
            <Link href="/molecule" className="cv-btn cv-primary">Open workspace</Link>
            <a href="#tools" className="cv-btn">Compare tools</a>
          </div>
        </div>
        <figure className="studio-preview">
          <Image src="/assets/studio-caffeine.png" alt="Ball-and-stick view of caffeine from a PubChem 3D structure" width={948} height={796} priority />
          <figcaption>
            <span>3D viewer preview · Caffeine</span>
            <a href="https://pubchem.ncbi.nlm.nih.gov/compound/2519">PubChem CID 2519</a>
          </figcaption>
        </figure>
      </section>

      <section className="studio-tools" id="tools" aria-labelledby="tools-title">
        <h2 id="tools-title">Choose a tool for your next step</h2>
        <div>
          <h3><a href="https://chemvault.science/workbench" data-cv-link="main" data-cv-path="/workbench">Molecular Workbench</a></h3>
          <p>Open a model from a knowledge entry or import a V2000 MOL or SDF file up to 2 MiB. Measure a 3D structure, add notes and save the workspace in <a href="https://chemvault.science/vault" data-cv-link="main" data-cv-path="/vault">My Vault</a> in this browser.</p>
        </div>
        <div>
          <h3><Link href="/molecule">Molecule Studio</Link></h3>
          <p>Draw, import and export structures in your browser. Download the coordinates in their original format before leaving. SMILES captures the editor text and PNG captures the viewer image.</p>
        </div>
        <div>
          <h3 id="quantum-title"><a href="https://download.chemvault.science/apps/chemvault-molecular-model/" data-cv-link="download" data-cv-path="/apps/chemvault-molecular-model/">ChemVault Molecular Model (Windows)</a></h3>
          <p>Open coordinate files or use SMILES on Windows. Install and configure a local engine for calculations. Projects and results stay on that PC. In the browser you can <Link href="/molecule?workflow=quantum">review structure details</Link>.</p>
        </div>
      </section>

      <section className="studio-transfer" aria-labelledby="transfer-title">
        <h2 id="transfer-title">Moving a structure between tools</h2>
        <div>
          <p>Download a compatible V2000 MOL or SDF file and open it in the other tool. Workbench exports the selected record’s atoms, bonds and coordinates. Choose SDF to keep its data fields. Keep the original file for other records.</p>
          <p>For Workbench notes, selections, measurements and annotations, export a <code>.cvault</code> backup and import it through My Vault. <Link href="/molecules">My Molecules</Link> is separate from My Vault. Signing in does not sync local workspaces or send notes to Files.</p>
        </div>
      </section>
      <DesktopQuantumWelcome />
      <footer className="studio-footer">
        <a href="https://chemvault.science/" data-cv-link="main">ChemVault</a>
        <a href="https://chemvault.science/knowledge" data-cv-link="main" data-cv-path="/knowledge">Knowledge library</a>
        <a href="https://docs.chemvault.science/manual/molecule-studio/" data-cv-link="docs" data-cv-path="/manual/molecule-studio/">Molecule Studio guide</a>
      </footer>
    </main>
  );
}
