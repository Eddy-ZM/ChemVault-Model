import { UserAccountPage } from '@/components/account/UserAccountPage';
import { studioMetadata } from '../studioMetadata';

export const metadata = studioMetadata('/settings/', 'Settings', 'Manage account preferences and local Molecule Studio settings.');

export default function SettingsPage() {
  return <UserAccountPage page="settings" />;
}
