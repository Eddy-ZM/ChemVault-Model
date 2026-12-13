'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { canReachConfiguredUserApi, useAuth } from '@/components/auth/AuthProvider';
import { UserMenu } from '@/components/auth/UserMenu';
import { buildRegisterUrl } from '@/lib/auth/chemvaultUserLinks';

export function AuthButton() {
  const { ready, user, userOrigin } = useAuth();
  const current = usePathname().replace(/\/$/, '');
  if (!ready) return <span className="studio-session-loading" role="status" aria-label="Checking account" />;
  if (user) return <UserMenu user={user} />;
  if (current === '/login') return <span className="studio-session-label">Sign in</span>;
  const callbackPath = ['/settings', '/profile', '/molecules'].includes(current) ? current : '/molecule';
  return (
    <>
      <Link
        href={callbackPath === '/molecule' ? '/login' : { pathname: '/login', query: { callbackUrl: callbackPath } }}
        prefetch={false}
        className="cv-btn"
      >
        Sign in
      </Link>
      {canReachConfiguredUserApi() && (
        <a className="studio-register" href={buildRegisterUrl({ userOrigin, callbackPath })}>Create account</a>
      )}
    </>
  );
}
