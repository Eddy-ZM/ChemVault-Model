'use client';

import { ForwardedRef, ReactNode, forwardRef } from 'react';
import { MoleculeViewer3D, MoleculeViewerHandle } from '@/components/molecule/MoleculeViewer3D';
import { Representation } from '@/components/molecule/DisplayControls';

type Props = {
  loading?: boolean;
  hasStructure?: boolean;
  sourceLabel?: string;
  initialRepresentation: Representation;
  onReady?: () => void;
  children?: ReactNode;
};

export const ViewerPanel = forwardRef(function ViewerPanel(
  { loading, hasStructure, sourceLabel, initialRepresentation, onReady, children }: Props,
  ref: ForwardedRef<MoleculeViewerHandle>
) {
  return (
    <section className="studio-viewer" aria-label="Molecular structure">
      <div className="studio-source" role="status">
        <strong data-loaded={Boolean(hasStructure)}>{hasStructure ? 'Structure loaded' : 'No structure'}</strong>
        {hasStructure && <span title={sourceLabel}>{sourceLabel}</span>}
      </div>
      {children}
      <MoleculeViewer3D
        ref={ref}
        loading={loading}
        empty={!hasStructure}
        initialRepresentation={initialRepresentation}
        onReady={onReady}
        showHeader={false}
      />
    </section>
  );
});

ViewerPanel.displayName = 'ViewerPanel';
