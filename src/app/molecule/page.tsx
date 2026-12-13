import { MoleculeStudio } from '@/components/molecule/MoleculeStudio';
import { studioMetadata } from '../studioMetadata';
import './workspace.css';

export const metadata = studioMetadata('/molecule/', 'Workspace', 'Search, draw and import molecular structures. Inspect conformations in 3D, review structure details and export files.');

export default function MoleculePage() {
  return <MoleculeStudio />;
}
