import type { Metadata } from 'next';

const siteName = 'ChemVault Molecule Studio';

export function studioMetadata(path: string, title: string, description: string): Metadata {
  const name = title ? `${title} | ${siteName}` : siteName;
  const images = [{ url: '/assets/studio-caffeine.png', width: 948, height: 796, alt: 'Caffeine in the Molecule Studio 3D viewer' }];
  return {
    title: name,
    description,
    alternates: { canonical: path },
    robots: path === '/' || path === '/molecule/' ? undefined : { index: false },
    openGraph: { type: 'website', url: path, siteName, title: name, description, images },
    twitter: { card: 'summary', title: name, description, images }
  };
}
