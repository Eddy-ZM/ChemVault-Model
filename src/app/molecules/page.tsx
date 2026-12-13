import { UserAccountPage } from '@/components/account/UserAccountPage';
import { studioMetadata } from '../studioMetadata';

export const metadata = studioMetadata('/molecules/', 'My Molecules', 'Review local projects, calculation history and account access for Molecule Studio.');

export default function MoleculesPage() {
  return <UserAccountPage page="molecules" />;
}
