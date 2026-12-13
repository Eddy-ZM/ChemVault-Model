import { UserAccountPage } from '@/components/account/UserAccountPage';
import { studioMetadata } from '../studioMetadata';

export const metadata = studioMetadata('/profile/', 'Profile', 'Review your ChemVault account and access to Molecule Studio.');

export default function ProfilePage() {
  return <UserAccountPage page="profile" />;
}
