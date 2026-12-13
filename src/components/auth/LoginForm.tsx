'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { canReachConfiguredUserApi, useAuth } from '@/components/auth/AuthProvider';
import { OAuthProvider, buildOAuthUrl, buildRegisterUrl } from '@/lib/auth/chemvaultUserLinks';

const oauthProviders: Array<{ id: OAuthProvider; label: string }> = [
  { id: 'apple', label: 'Apple' },
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' }
];

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, loading, user, ready, userOrigin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [oauthOpening, setOauthOpening] = useState<OAuthProvider | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const callbackUrl = safeCallbackUrl(searchParams.get('callbackUrl'));
  const oauthLinks = useMemo(
    () =>
      oauthProviders.map((provider) => ({
        ...provider,
        href: buildOAuthUrl(provider.id, { userOrigin, callbackPath: callbackUrl })
      })),
    [callbackUrl, userOrigin]
  );
  const registerUrl = useMemo(() => buildRegisterUrl({ userOrigin, callbackPath: callbackUrl }), [callbackUrl, userOrigin]);
  const busy = loading || submitting;
  const unavailable = ready && !canReachConfiguredUserApi();

  useEffect(() => {
    if (ready && user) router.replace(callbackUrl);
  }, [callbackUrl, ready, router, user]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(nextEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your ChemVault password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await login({ email: nextEmail, password });
      router.push(callbackUrl);
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="studio-login">
      <h1>Sign in to ChemVault</h1>
      <p>Access your profile, Molecule Studio permissions and account settings.</p>
      {unavailable && (
        <p className="cv-callout" role="status">
          Sign-in is unavailable in this static preview. You can still open molecular files without an account.
        </p>
      )}
      <form onSubmit={onSubmit} aria-busy={busy}>
        <label htmlFor="auth-email">Email</label>
        <input
          id="auth-email"
          type="email"
          value={email}
          onChange={(event) => { setEmail(event.target.value); setError(null); }}
          autoComplete="email"
          className="cv-field"
          disabled={!ready || busy || unavailable}
          aria-describedby={error ? 'login-error' : undefined}
          required
        />
        <label htmlFor="auth-password">Password</label>
        <input
          id="auth-password"
          type="password"
          value={password}
          onChange={(event) => { setPassword(event.target.value); setError(null); }}
          autoComplete="current-password"
          className="cv-field"
          disabled={!ready || busy || unavailable}
          aria-describedby={error ? 'login-error' : undefined}
          required
        />
        {error && <p role="alert" id="login-error" className="cv-callout" data-state="error">{error}</p>}
        <button type="submit" className="cv-btn cv-primary" disabled={!ready || busy || unavailable}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="studio-divider">or</div>
      <div className="studio-providers">
        {oauthLinks.map((provider) => (
          <a
            key={provider.id}
            href={ready && !unavailable ? provider.href : undefined}
            aria-disabled={!ready || unavailable}
            onClick={() => { if (ready && !unavailable) setOauthOpening(provider.id); }}
            aria-busy={oauthOpening === provider.id}
            aria-label={`Continue with ${provider.label}`}
            className="cv-btn"
          >
            <OAuthProviderIcon provider={provider.id} />
            {oauthOpening === provider.id ? 'Opening…' : provider.label}
          </a>
        ))}
      </div>
      <div className="studio-login-links">
        {unavailable ? (
          <a href="https://user.chemvault.science/" data-cv-link="user">Open User Center</a>
        ) : (
          ready && <a href={registerUrl}>Create account</a>
        )}
        <Link href="/molecule">Back to Molecule Studio</Link>
      </div>
    </div>
  );
}

function safeCallbackUrl(value: string | null): Route {
  if (value === '/profile' || value === '/molecules' || value === '/settings' || value === '/molecule') return value;
  return '/molecule';
}

function OAuthProviderIcon({ provider }: { provider: OAuthProvider }) {
  if (provider === 'apple') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" focusable="false" aria-hidden="true">
        <path d="M16.36 1.43c.02 1.07-.39 2.1-1.12 2.88-.78.86-2.06 1.52-3.1 1.43-.12-1.02.42-2.13 1.13-2.88.79-.84 2.17-1.49 3.09-1.43ZM20.5 17.27c-.45 1.04-.67 1.5-1.25 2.42-.81 1.23-1.95 2.77-3.36 2.78-1.26.01-1.58-.82-3.28-.81-1.7.01-2.06.82-3.32.81-1.42-.01-2.5-1.4-3.31-2.64-2.27-3.49-2.51-7.58-1.1-9.76 1-1.55 2.58-2.46 4.07-2.46 1.52 0 2.48.83 3.73.83 1.22 0 1.96-.84 3.72-.84 1.33 0 2.74.72 3.74 1.97-3.28 1.8-2.75 6.48.36 7.7Z" />
      </svg>
    );
  }

  if (provider === 'google') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" focusable="false" aria-hidden="true">
        <path fill="#4285F4" d="M21.6 12.23c0-.76-.07-1.49-.2-2.19H12v4.14h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.25c1.9-1.75 2.97-4.33 2.97-7.48Z" />
        <path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.63-2.43l-3.25-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.75-5.59-4.11H3.06v2.59A10 10 0 0 0 12 22Z" />
        <path fill="#FBBC05" d="M6.41 13.91a6.02 6.02 0 0 1 0-3.82V7.5H3.06a10 10 0 0 0 0 9l3.35-2.59Z" />
        <path fill="#EA4335" d="M12 5.98c1.47 0 2.79.51 3.83 1.5l2.88-2.88C16.97 2.98 14.7 2 12 2a10 10 0 0 0-8.94 5.5l3.35 2.59C7.2 7.73 9.4 5.98 12 5.98Z" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" focusable="false" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.24c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.63.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.9 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.31.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.96c.85 0 1.7.12 2.5.34 1.9-1.33 2.74-1.05 2.74-1.05.55 1.4.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.8 0 .27.18.59.69.49A10.1 10.1 0 0 0 22 12.24C22 6.58 17.52 2 12 2Z" />
    </svg>
  );
}
