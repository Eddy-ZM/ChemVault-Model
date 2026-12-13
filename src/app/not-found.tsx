import Link from 'next/link';

export const metadata = { title: 'Page not found | ChemVault Molecule Studio' };

export default function NotFound() {
  return (
    <main className="cv-auth-page" id="main">
      <div className="studio-login">
        <h1>Page not found</h1>
        <p>Check the address or return to Molecule Studio to open a structure.</p>
        <div className="studio-actions">
          <Link className="cv-btn cv-primary" href="/molecule">Open workspace</Link>
          <Link className="cv-btn" href="/">Overview</Link>
        </div>
      </div>
    </main>
  );
}
