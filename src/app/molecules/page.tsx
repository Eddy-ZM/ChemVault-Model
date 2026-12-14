import { UserAccountPage } from '@/components/account/UserAccountPage';
import { studioMetadata } from '../studioMetadata';

export const metadata = studioMetadata('/molecules/', 'My Molecules', 'Review Molecule Studio account access and local desktop records. Open My Vault for notes and workspaces saved in Molecular Workbench.');

export default function MoleculesPage() {
  return <UserAccountPage page="molecules" />;
}
