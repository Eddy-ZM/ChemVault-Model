'use client';

import Image from 'next/image';
import Link from 'next/link';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { createElement, useEffect, useState } from 'react';
import { AuthButton } from '@/components/auth/AuthButton';

const navigation = [
  { href: '/', label: 'Overview' },
  { href: '/molecule', label: 'Workspace' },
  { href: '/molecules', label: 'My Molecules' }
] as const;

export function Header() {
  const current = usePathname().replace(/\/$/, '') || '/';
  const [desktop, setDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    setDesktop(Boolean(window.chemVaultDesktop?.isDesktop));
  }, []);

  // Electron serves the export on a random loopback port. Public links must
  // open in the system browser, without the local web preview port mapping.
  return (
    <>
      {desktop === false && <Script src="/cv/suite.js?v=693edef40b51" strategy="afterInteractive" />}
      <a className="studio-skip" href="#main">Skip to content</a>
      <header className="cv-bar studio-header">
        {desktop ? (
          <a className="studio-desktop-brand" href="https://chemvault.science/">
            <Image src="/cv/mark.svg" alt="" width={26} height={28} />
            ChemVault
            <span>Molecule Studio</span>
          </a>
        ) : (
          createElement('cv-products', { site: 'model' },
            <a href="https://chemvault.science/" className="studio-fallback">ChemVault · Molecule Studio</a>
          )
        )}
        <nav aria-label="Molecule Studio">
          {navigation.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        <div className="studio-session">
          {desktop ? (
            <a href="https://docs.chemvault.science/manual/molecule-studio/" className="studio-help">Help</a>
          ) : (
            createElement('cv-tools', { site: 'model', 'help-only': '' },
              <a className="studio-fallback" href="https://docs.chemvault.science/manual/molecule-studio/">Help</a>
            )
          )}
          <AuthButton />
        </div>
      </header>
    </>
  );
}
