'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthUser, canReachConfiguredUserApi, useAuth, userApiUrl } from '@/components/auth/AuthProvider';
import { LoadingState } from '@/components/ui/LoadingState';
import { UserPortalSection, buildRegisterUrl, buildUserPortalUrl } from '@/lib/auth/chemvaultUserLinks';
import { downloadText } from '@/lib/chem/fileExport';
import { loadQuantumHistory, type QuantumHistoryEntry } from '@/lib/chem/quantumWorkflow';
import { loadQuantumProjects, type QuantumProjectRecord } from '@/lib/chem/quantumProjectWorkspace';
import { isProductTelemetryEnabled, setProductTelemetryEnabled } from '@/lib/productTelemetry';

export type AccountPage = 'profile' | 'molecules' | 'settings';

type AccountPageMeta = {
  title: string;
  eyebrow: string;
  description: string;
  path: Route;
  portalSection: UserPortalSection;
};

type MoleculeEntitlements = {
  authenticated?: boolean;
  membershipTier?: string | null;
  permissions?: string[];
  featureFlags?: Record<string, boolean | null | undefined> | null;
  quota?: {
    searchesRemaining?: number | null;
    exportsRemaining?: number | null;
    savedProjectsRemaining?: number | null;
  } | null;
};

const pageMeta: Record<AccountPage, AccountPageMeta> = {
  profile: {
    title: 'Profile',
    eyebrow: 'User Center profile',
    description: 'View the identity, role, services and page access currently synced from User Center.',
    path: '/profile',
    portalSection: 'profile'
  },
  molecules: {
    title: 'My Molecules',
    eyebrow: 'Molecule Studio account',
    description: 'Check your account access. Projects and calculations from ChemVault Molecular Model (Windows) stay on the PC that created them.',
    path: '/molecules',
    portalSection: 'account'
  },
  settings: {
    title: 'Settings',
    eyebrow: 'Account settings',
    description: 'Manage Molecule Studio account access through User Center and review local web app configuration.',
    path: '/settings',
    portalSection: 'settings'
  }
};

const accountTabs: Array<{ page: AccountPage; label: string; href: Route }> = [
  { page: 'profile', label: 'Profile', href: '/profile' },
  { page: 'molecules', label: 'My Molecules', href: '/molecules' },
  { page: 'settings', label: 'Settings', href: '/settings' }
];

export function UserAccountPage({ page }: { page: AccountPage }) {
  const meta = pageMeta[page];
  const { ready, loading, refresh, signOut, user, userOrigin } = useAuth();
  const [entitlements, setEntitlements] = useState<MoleculeEntitlements | null>(null);
  const [entitlementsLoading, setEntitlementsLoading] = useState(false);
  const [entitlementsError, setEntitlementsError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [localQuantumHistory, setLocalQuantumHistory] = useState<QuantumHistoryEntry[]>([]);
  const [localQuantumProjects, setLocalQuantumProjects] = useState<QuantumProjectRecord[]>([]);

  const fetchEntitlements = useCallback(async () => {
    if (!user) {
      setEntitlements(null);
      setEntitlementsError(null);
      return;
    }

    setEntitlementsLoading(true);
    try {
      const response = await fetch(userApiUrl('/api/apps/molecule/permissions'), {
        credentials: 'include'
      });
      if (!response.ok) throw new Error(`Permissions sync failed with ${response.status}.`);
      const payload = (await response.json()) as MoleculeEntitlements;
      setEntitlements({
        ...payload,
        permissions: normalizePermissions(payload.permissions)
      });
      setEntitlementsError(null);
      setLastSyncedAt(new Date());
    } catch (error) {
      setEntitlements(null);
      setEntitlementsError(error instanceof Error ? error.message : 'Permissions sync is unavailable.');
    } finally {
      setEntitlementsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setEntitlements(null);
      setEntitlementsError(null);
      setLastSyncedAt(null);
      return;
    }

    setLastSyncedAt((current) => current ?? new Date());
    void fetchEntitlements();
  }, [fetchEntitlements, ready, user]);

  useEffect(() => {
    setLocalQuantumHistory(loadQuantumHistory());
    setLocalQuantumProjects(loadQuantumProjects());
  }, [page]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await refresh();
      setLastSyncedAt(new Date());
      await fetchEntitlements();
    } finally {
      setSyncing(false);
    }
  };

  const registerUrl = buildRegisterUrl({ userOrigin, callbackPath: meta.path });
  const userPortalUrl = buildUserPortalUrl(meta.portalSection, { userOrigin, callbackPath: meta.path });
  const securityUrl = buildUserPortalUrl('security', { userOrigin, callbackPath: meta.path });
  const settingsUrl = buildUserPortalUrl('settings', { userOrigin, callbackPath: meta.path });
  const profileUrl = buildUserPortalUrl('profile', { userOrigin, callbackPath: meta.path });
  const loginHref = `/login?callbackUrl=${meta.path}` as Route;

  const permissions = useMemo(() => {
    const fromEntitlements = normalizePermissions(entitlements?.permissions);
    return fromEntitlements.length ? fromEntitlements : normalizePermissions(user?.permissions);
  }, [entitlements?.permissions, user?.permissions]);

  const membershipTier = entitlements?.membershipTier || user?.membershipTier || user?.role || 'Free';
  const services = normalizeList(user?.services);
  const pages = normalizeList(user?.pages);
  const syncStatus = entitlementsLoading || syncing || loading ? 'Syncing' : entitlementsError ? 'Partial sync' : user ? 'Synced' : 'Signed out';

  if (!ready) {
    return <AccountSkeleton title={meta.title} />;
  }

  return (
    <main id="main" className="studio-account">
      <section className="mb-6 border-b border-slate-200 pb-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold text-sky-700">{meta.eyebrow}</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{meta.title}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{meta.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge tone={syncStatus === 'Synced' ? 'success' : syncStatus === 'Partial sync' ? 'warning' : 'neutral'}>{user && page === 'molecules' ? 'Account · ' : ''}{syncStatus}</StatusBadge>
            {user ? (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || loading || entitlementsLoading}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {syncing || entitlementsLoading ? 'Refreshing' : 'Refresh from User Center'}
              </button>
            ) : null}
            {user && <a href={userPortalUrl} className="cv-btn cv-primary">Open in User Center</a>}
          </div>
        </div>
      </section>

      <nav className="studio-account-tabs" aria-label="Account navigation">
        {accountTabs.map((item) => (
          <Link
            key={item.page}
            href={item.href}
            aria-current={item.page === page ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {page === 'molecules' && (
        <aside className="studio-vault-note" aria-label="Workbench storage">
          <p>Looking for notes and measurements from <a href="https://chemvault.science/workbench" data-cv-link="main" data-cv-path="/workbench">Molecular Workbench</a>? Open <a href="https://chemvault.science/vault" data-cv-link="main" data-cv-path="/vault">My Vault</a> in the same browser profile.</p>
          <p>My Molecules is separate. Signing in does not sync local workspaces or send notes to Files.</p>
        </aside>
      )}

      {!user ? (
        <SignedOutState meta={meta} loginHref={loginHref} registerUrl={registerUrl} />
      ) : (
        <>
          <AccountSummary
            entitlementsError={entitlementsError}
            lastSyncedAt={lastSyncedAt}
            membershipTier={membershipTier}
            permissions={permissions}
            services={services}
            signOut={signOut}
            user={user}
            userPortalUrl={userPortalUrl}
          />
          {page === 'profile' ? (
            <ProfileContent
              membershipTier={membershipTier}
              pages={pages}
              permissions={permissions}
              profileUrl={profileUrl}
              services={services}
              user={user}
            />
          ) : null}
          {page === 'molecules' ? (
            <MoleculesContent
              entitlements={entitlements}
              localQuantumHistory={localQuantumHistory}
              localQuantumProjects={localQuantumProjects}
            />
          ) : null}
          {page === 'settings' ? (
            <SettingsContent
              permissions={permissions}
              profileUrl={profileUrl}
              securityUrl={securityUrl}
              services={services}
              settingsUrl={settingsUrl}
              userOrigin={userOrigin}
            />
          ) : null}
        </>
      )}
    </main>
  );
}

function AccountSummary({
  entitlementsError,
  lastSyncedAt,
  membershipTier,
  permissions,
  services,
  signOut,
  user,
  userPortalUrl
}: {
  entitlementsError: string | null;
  lastSyncedAt: Date | null;
  membershipTier: string;
  permissions: string[];
  services: string[];
  signOut: () => Promise<void>;
  user: AuthUser;
  userPortalUrl: string;
}) {
  return (
    <section className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <Panel title="User Center Identity" subtitle="This panel reflects the current User Center session.">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-slate-950 text-xl font-bold uppercase text-white shadow-sm">
            {initials(user)}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold text-slate-950">{user.name || user.email}</h2>
            <p className="mt-1 truncate text-sm text-slate-600">{user.email}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <StatusBadge tone="neutral">{membershipTier}</StatusBadge>
              <StatusBadge tone={entitlementsError ? 'warning' : 'success'}>{entitlementsError ? 'Profile synced, permissions pending' : 'Profile and permissions synced'}</StatusBadge>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Metric label="Services" value={services.length ? String(services.length) : '0'} />
          <Metric label="Permissions" value={permissions.length ? String(permissions.length) : 'N/A'} />
          <Metric label="Last sync" value={lastSyncedAt ? formatDateTime(lastSyncedAt) : 'Not synced'} />
        </div>
      </Panel>

      <Panel title="Account Actions" subtitle="Account changes are managed in User Center.">
        <div className="grid gap-3">
          <a href={userPortalUrl} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-300 hover:text-sky-700">
            Open current page in User Center
          </a>
          <Link href="/molecule" className="rounded-xl bg-slate-950 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-slate-800">
            Open Molecule Studio
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100"
          >
            Sign out
          </button>
        </div>
      </Panel>
    </section>
  );
}

function ProfileContent({
  membershipTier,
  pages,
  permissions,
  profileUrl,
  services,
  user
}: {
  membershipTier: string;
  pages: string[];
  permissions: string[];
  profileUrl: string;
  services: string[];
  user: AuthUser;
}) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <Panel title="Profile Details" subtitle="Identity fields returned by User Center.">
        <InfoRow label="Display name" value={user.name || 'Not set'} />
        <InfoRow label="Email" value={user.email} />
        <InfoRow label="User ID" value={user.id} mono />
        <InfoRow label="Role" value={user.role || user.systemRole || 'User'} />
        <InfoRow label="Membership" value={membershipTier} />
        <InfoRow label="Provider" value={user.provider || 'User Center'} />
        <InfoRow label="Last login" value={formatOptionalDate(user.lastLoginAt)} />
        <a href={profileUrl} className="mt-5 inline-flex rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800">
          Edit profile in User Center
        </a>
      </Panel>

      <Panel title="Access Scope" subtitle="Services, pages and permissions synchronized for this account.">
        <TagList title="Services" values={services} empty="Molecule Studio" />
        <TagList title="Pages" values={pages} empty="No page list returned" />
        <TagList title="Molecule permissions" values={permissions} empty="No explicit molecule permissions returned" />
      </Panel>
    </section>
  );
}

function MoleculesContent({
  entitlements,
  localQuantumHistory,
  localQuantumProjects
}: {
  entitlements: MoleculeEntitlements | null;
  localQuantumHistory: QuantumHistoryEntry[];
  localQuantumProjects: QuantumProjectRecord[];
}) {
  const quota = entitlements?.quota;
  const cloudSyncEnabled = Boolean(entitlements?.featureFlags?.cloudLibrarySyncEnabled);

  return (
    <section className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <Panel title="Storage and account capabilities" subtitle="Current projects remain on this device unless the user exports them.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Metric label="Project storage" value="Local device" />
            <Metric label="Cloud library entitlement" value={cloudSyncEnabled ? 'Available to account' : 'Not enabled'} />
            <Metric label="Project slots remaining" value={formatQuota(quota?.savedProjectsRemaining)} />
            <Metric label="Searches remaining" value={formatQuota(quota?.searchesRemaining)} />
            <Metric label="Exports remaining" value={formatQuota(quota?.exportsRemaining)} />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            User Center reports account capabilities and quotas. This version does not upload or synchronize local molecule projects or calculation
            records automatically.
          </p>
        </Panel>

        <Panel title="Workspace Actions" subtitle="Continue molecule work from the web app.">
          <div className="grid gap-3 md:grid-cols-2">
            <ActionLink href="/molecule?mode=search" title="Search PubChem online" description="Search by compound name or PubChem CID, then inspect 3D structure and properties." />
            <ActionLink href="/molecule?mode=draw" title="Draw a molecule" description="Sketch locally and generate 3D coordinates online." />
            <ActionLink href="/molecule?mode=upload" title="Open a file" description="MOL, SDF, XYZ, PDB and CIF open locally. SMILES text uses online services." />
            <ActionLink href="/molecule?mode=smiles" title="Enter SMILES" description="Generate a 3D structure online and export coordinates or an image." />
          </div>
        </Panel>
      </div>

      <Panel title="Local ChemVault Projects" subtitle="Molecule-level project records saved by the desktop quantum workspace.">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm leading-6 text-slate-600">
            Projects group repeated calculations for the same molecule, including engine, quality review, energy and dipole summaries.
          </p>
          <button
            type="button"
            onClick={() => exportLocalQuantumProjects(localQuantumProjects)}
            disabled={!localQuantumProjects.length}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export Projects
          </button>
        </div>
        {localQuantumProjects.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {localQuantumProjects.slice(0, 6).map((project) => (
              <article key={project.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-950">{project.moleculeName}</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {project.latestEngineLabel} / {project.calculationCount} run{project.calculationCount === 1 ? '' : 's'} / {formatDateTime(new Date(project.updatedAt))}
                    </p>
                  </div>
                  <StatusBadge tone={project.latestStatus === 'completed' ? 'success' : project.latestStatus === 'failed' ? 'warning' : 'neutral'}>
                    {project.latestStatus}
                  </StatusBadge>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Metric label="Energy" value={project.latestEnergyHartree === null ? 'N/A' : `${project.latestEnergyHartree.toFixed(4)} Eh`} />
                  <Metric label="Dipole" value={project.latestDipoleDebye === null ? 'N/A' : `${project.latestDipoleDebye.toFixed(4)} D`} />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">
            No local projects here. Open ChemVault Molecular Model (Windows) on the PC where you ran the calculation.
          </p>
        )}
      </Panel>

      <Panel title="Local Quantum Calculation Records" subtitle="Saved automatically after desktop quantum calculations on this computer.">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm leading-6 text-slate-600">
            These records keep the ChemVault preparation, engine, result summary, and quality review for completed desktop calculations.
          </p>
          <button
            type="button"
            onClick={() => exportLocalQuantumHistory(localQuantumHistory)}
            disabled={!localQuantumHistory.length}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export JSON
          </button>
        </div>
        {localQuantumHistory.length ? (
          <div className="grid gap-3">
            {localQuantumHistory.slice(0, 8).map((entry) => (
              <article key={entry.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-950">{entry.moleculeName}</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {entry.engineLabel} / {entry.mode} / {formatDateTime(new Date(entry.createdAt))}
                    </p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{entry.diagnosisTitle}</p>
                  </div>
                  <StatusBadge tone={entry.status === 'completed' ? 'success' : entry.status === 'failed' ? 'warning' : 'neutral'}>
                    {entry.status}
                  </StatusBadge>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                  <Metric label="Atoms" value={String(entry.atomCount)} />
                  <Metric label="Energy" value={entry.energyHartree === null ? 'N/A' : `${entry.energyHartree.toFixed(4)} Eh`} />
                  <Metric label="Dipole" value={entry.dipoleDebye === null ? 'N/A' : `${entry.dipoleDebye.toFixed(4)} D`} />
                  <Metric label="Completeness" value={typeof entry.completenessScore === 'number' ? `${entry.completenessScore}/100` : 'N/A'} />
                  <Metric label="Charge / spin" value={`${entry.charge} / ${entry.unpairedElectrons}`} />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">
            No local calculation records here. ChemVault Molecular Model (Windows) saves calculations in its own desktop workspace.
          </p>
        )}
      </Panel>
    </section>
  );
}

function SettingsContent({
  permissions,
  profileUrl,
  securityUrl,
  services,
  settingsUrl,
  userOrigin
}: {
  permissions: string[];
  profileUrl: string;
  securityUrl: string;
  services: string[];
  settingsUrl: string;
  userOrigin: string;
}) {
  const [diagnosticsEnabled, setDiagnosticsEnabled] = useState(false);

  useEffect(() => {
    setDiagnosticsEnabled(isProductTelemetryEnabled());
  }, []);

  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <Panel title="Managed in User Center" subtitle="Security and account preferences remain centralized in the user system.">
        <div className="grid gap-3">
          <ExternalAction href={profileUrl} title="Profile information" description="Name, email identity and account profile fields." />
          <ExternalAction href={securityUrl} title="Security and sign-in" description="Password, linked providers and account security controls." />
          <ExternalAction href={settingsUrl} title="Account preferences" description="User-system level preferences for ChemVault apps." />
        </div>
      </Panel>

      <Panel title="Molecule Studio Settings" subtitle="Current web app configuration and synced access controls.">
        <InfoRow label="User system" value={normalizeOrigin(userOrigin)} mono />
        <InfoRow label="App source" value="model" />
        <InfoRow label="Primary service" value={services[0] || 'Molecule Studio'} />
        <TagList title="Enabled permissions" values={permissions} empty="No explicit molecule permissions returned" />
      </Panel>

      <Panel title="Optional product diagnostics" subtitle="Help identify slow or failing workflows without sharing molecular or account data.">
        <label className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <span>
            <span className="block text-sm font-semibold text-slate-950">Share anonymous workflow events</span>
            <span className="mt-1 block text-xs leading-5 text-slate-600">
              Sends operation type, broad duration, engine type, and success state only. Structures, search terms, paths, logs, and identity are excluded.
            </span>
          </span>
          <input
            type="checkbox"
            checked={diagnosticsEnabled}
            onChange={(event) => {
              setDiagnosticsEnabled(event.target.checked);
              setProductTelemetryEnabled(event.target.checked);
            }}
            className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-sky-700"
          />
        </label>
      </Panel>
    </section>
  );
}

function SignedOutState({ loginHref, meta, registerUrl }: { loginHref: Route; meta: AccountPageMeta; registerUrl: string }) {
  return (
    <section className="studio-guest">
      <div>
        <h2>Sign in to open {meta.title}</h2>
        <p>Your ChemVault account controls your profile and permissions. Export any structure you want to keep before leaving the workspace.</p>
        <div className="studio-actions">
          <Link href={loginHref} className="cv-btn cv-primary">Sign in</Link>
          {canReachConfiguredUserApi() && <a href={registerUrl} className="cv-btn">Create account</a>}
        </div>
      </div>
      <div>
        <h2>Continue without an account</h2>
        <p>Open files, draw structures and inspect molecules in 3D in the workspace.</p>
        <Link href="/molecule">Open Molecule Studio</Link>
      </div>
    </section>
  );
}

function AccountSkeleton({ title }: { title: string }) {
  return (
    <main id="main" className="studio-account" aria-label={`Loading ${title}`}>
      <div className="mb-6 h-32 rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm">
        <LoadingState
          compact
          label={`Loading ${title}`}
          description="Syncing account state from User Center."
        />
      </div>
    </main>
  );
}

function Panel({ children, subtitle, title }: { children: React.ReactNode; subtitle?: string; title: string }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5">
        <h2 className="text-base font-bold text-slate-950">{title}</h2>
        {subtitle ? <p className="mt-1 text-sm leading-6 text-slate-500">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className="mt-2 truncate text-lg font-bold text-slate-950" title={value}>
        {value}
      </p>
    </div>
  );
}

function InfoRow({ label, mono, value }: { label: string; mono?: boolean; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-slate-100 py-3 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
      <span className="text-sm font-medium text-slate-500">{label}</span>
      <span className={`max-w-full break-words text-sm font-semibold text-slate-900 sm:text-right ${mono ? 'font-mono text-xs' : ''}`}>{value}</span>
    </div>
  );
}

function TagList({ empty, title, values }: { empty: string; title: string; values: string[] }) {
  return (
    <div className="mb-5 last:mb-0">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{title}</p>
      {values.length ? (
        <div className="flex flex-wrap gap-2">
          {values.map((value) => (
            <span key={value} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
              {value}
            </span>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
}

function ActionLink({ description, href, title }: { description: string; href: Route; title: string }) {
  return (
    <Link href={href} className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-300 hover:bg-white">
      <h3 className="text-sm font-bold text-slate-950">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
    </Link>
  );
}

function ExternalAction({ description, href, title }: { description: string; href: string; title: string }) {
  return (
    <a href={href} className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-300 hover:bg-white">
      <h3 className="text-sm font-bold text-slate-950">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
    </a>
  );
}

function StatusBadge({ children, tone }: { children: React.ReactNode; tone: 'success' | 'warning' | 'neutral' }) {
  const className =
    tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : tone === 'warning'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-slate-200 bg-white text-slate-600';

  return <span className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] ${className}`}>{children}</span>;
}

function initials(user: AuthUser) {
  const source = user.name || user.email || 'User Center';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`;
  return source.slice(0, 2);
}

function normalizeList(value?: string[]) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function normalizePermissions(value?: string[] | null) {
  return Array.isArray(value) ? value.filter(Boolean).sort((a, b) => a.localeCompare(b)) : [];
}

function normalizeOrigin(origin: string) {
  return origin.endsWith('/') ? origin.slice(0, -1) : origin;
}

function formatQuota(value: number | null | undefined) {
  return typeof value === 'number' ? String(value) : 'N/A';
}

function exportLocalQuantumHistory(entries: QuantumHistoryEntry[]) {
  const generatedAt = new Date().toISOString();
  downloadText(
    `chemvault-quantum-history-${generatedAt.replace(/[:.]/g, '-')}.json`,
    JSON.stringify({
      generatedAt,
      source: 'ChemVault Model local quantum history',
      records: entries
    }, null, 2),
    'application/json'
  );
}

function exportLocalQuantumProjects(projects: QuantumProjectRecord[]) {
  const generatedAt = new Date().toISOString();
  downloadText(
    `chemvault-quantum-projects-${generatedAt.replace(/[:.]/g, '-')}.json`,
    JSON.stringify({
      generatedAt,
      source: 'ChemVault Model local project workspace',
      projects
    }, null, 2),
    'application/json'
  );
}

function formatDateTime(value: Date) {
  return value.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatOptionalDate(value?: string | null) {
  if (!value) return 'Not returned';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDateTime(date);
}
