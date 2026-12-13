import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { LoadingState } from '@/components/ui/LoadingState';
import { studioMetadata } from '../studioMetadata';

export const metadata = studioMetadata('/login/', 'Sign in', 'Sign in to access your ChemVault profile and settings. You can open the molecular workspace without signing in.');

export default function LoginPage() {
  return (
    <main className="cv-auth-page" id="main">
      <Suspense fallback={<LoadingState label="Loading sign in" description="Preparing ChemVault account options." />}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
