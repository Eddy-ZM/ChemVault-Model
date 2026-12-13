import Image from 'next/image';
import Link from 'next/link';
import { DesktopQuantumWelcome } from '@/components/home/DesktopQuantumWelcome';
import { studioMetadata } from './studioMetadata';

export const metadata = studioMetadata('/', '', 'Search PubChem, draw structures and inspect molecular files in 3D. Open the web workspace without an account or configure local quantum engines on Windows.');

const workflows = [
  { mode: 'upload', action: 'Open a file', detail: 'Read MOL, SDF, XYZ, PDB or CIF coordinates on this device.' },
  { mode: 'draw', action: 'Draw a molecule', detail: 'Build a 2D structure with atoms, bonds and ring templates.' },
  { mode: 'smiles', action: 'Enter SMILES', detail: 'Send a line notation to the 3D generation service.' },
  { mode: 'search', action: 'Search PubChem', detail: 'Find a compound by name or CID and check the match.' },
  { mode: 'pdb', action: 'Look up a PDB ID', detail: 'Load a protein or nucleic acid structure from RCSB PDB.' }
];

export default function HomePage() {
  return (
    <main className="studio-home" id="main">
      <section className="studio-intro" aria-label="Overview">
        <div>
          <h1>ChemVault Molecule Studio</h1>
          <p>Draw a structure, find a compound or open a molecular file. Inspect it in 3D and export the coordinates or a PNG image.</p>
          <div className="studio-actions">
            <Link href="/molecule" className="cv-btn cv-primary">Explore molecules</Link>
            <a href="https://docs.chemvault.science/manual/molecule-studio/" data-cv-link="docs" data-cv-path="/manual/molecule-studio/" className="cv-btn">Read the guide</a>
          </div>
          <p className="studio-note">No account required. Coordinate files open locally. Searches and 3D generation use online services.</p>
        </div>
        <figure className="studio-preview">
          <Image src="/assets/studio-caffeine.png" alt="Ball-and-stick view of caffeine from a PubChem 3D structure" width={948} height={796} priority />
          <figcaption>
            <span>3D viewer preview · Caffeine</span>
            <a href="https://pubchem.ncbi.nlm.nih.gov/compound/2519">PubChem CID 2519</a>
          </figcaption>
        </figure>
      </section>
      <section className="studio-start" aria-labelledby="start-title">
        <div>
          <h2 id="start-title">Start with a structure</h2>
          <p>Choose how to bring a molecule into the workspace.</p>
        </div>
        <nav aria-label="Start a workflow">
          {workflows.map(({ mode, action, detail }) => (
            <Link key={mode} href={{ pathname: '/molecule', query: { mode } }}>
              <strong>{action}</strong>
              <span>{detail}</span>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </nav>
      </section>
      <section className="studio-desktop" aria-labelledby="quantum-title">
        <h2 id="quantum-title">Quantum calculations on Windows</h2>
        <div>
          <p>Review structure details in your browser. To run a calculation, use the Windows desktop app with a configured local engine and any required licence.</p>
          <div className="studio-actions">
            <Link href="/molecule?workflow=quantum">Open structure details</Link>
            <a href="https://download.chemvault.science/" data-cv-link="download">Download Center</a>
          </div>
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
