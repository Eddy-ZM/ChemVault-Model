'use client';

import { StudioDialog } from '@/components/ui/StudioDialog';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MoleculeApiPayload, MoleculeGenerationResponse, MoleculeProperties, PdbRecord } from '@/lib/chem/types';
import { downloadText, fileNameForFormat, safeFileBaseName } from '@/lib/chem/fileExport';
import { createBrandedPngDataUrl } from '@/lib/chem/exportBranding';
import { emptyProperties } from '@/lib/chem/moleculeUtils';
import { normalizeSmiles } from '@/lib/chem/smiles';
import { buildLocalStructure, exportedDraft, type LocalInput } from '@/lib/chem/localStructure';
import type { StereoPreview } from '@/lib/chem/generate';
import { isCompoundRecord, linkedCompound, matchingCids, normalizeCompoundQuery } from '@/lib/chem/compoundNames';
import { fetchWithTimeout } from '@/lib/chem/http';
import { checkUploadCoordinates, load3dmolScript, MoleculeViewerHandle } from '@/components/molecule/MoleculeViewer3D';
import { MOLECULE_MODES, MoleculeMode, MoleculeModeTabs } from '@/components/molecule/MoleculeModeTabs';
import { SearchMode } from '@/components/molecule/SearchMode';
import { SmilesMode } from '@/components/molecule/SmilesMode';
import { UploadMode, UploadPayload } from '@/components/molecule/UploadMode';
import { PdbMode } from '@/components/molecule/PdbMode';
import { ViewerPanel } from '@/components/molecule/ViewerPanel';
import { MoleculePropertiesPanel } from '@/components/molecule/MoleculePropertiesPanel';
import { DisplayControls, Representation } from '@/components/molecule/DisplayControls';
import { ExportNameSource, ExportPanel } from '@/components/molecule/ExportPanel';
import { GlobalLoadingOverlay } from '@/components/ui/LoadingState';
import { DataProcessingNotice } from '@/components/molecule/DataProcessingNotice';
import { durationBucket, trackProductEvent } from '@/lib/productTelemetry';

type StructureFormat = 'sdf' | 'mol' | 'xyz' | 'pdb' | 'cif';
const DrawMode = dynamic(() => import('./DrawMode').then(module => module.DrawMode), {
  ssr: false,
  loading: () => <p role="status" className="studio-form">Loading the drawing tools…</p>
});

type MoleculeSource = 'search' | 'smiles' | 'draw' | 'upload' | 'pdb' | 'local';
type Toast = { id: number; text: string; level: 'error' | 'success' | 'info' };
type SearchCandidate = MoleculeApiPayload;
type SearchCandidateState = { query: string; candidates: SearchCandidate[] };
type SearchCacheEntry = { candidates: SearchCandidate[]; needsSelection: boolean };

type CurrentMolecule = {
  name?: string;
  source: MoleculeSource;
  smiles?: string | null;
  cid?: string | null;
  formula?: string | null;
  molecularWeight?: number | null;
  inchi?: string | null;
  inchikey?: string | null;
  iupacName?: string | null;
  structureData?: string | null;
  structureFormat?: StructureFormat | null;
  pdbId?: string | null;
  fileName?: string | null;
  method?: string;
  warning?: string;
  stereo?: StereoPreview;
};

type StructureState = {
  data: string | null;
  format: StructureFormat;
};

const INITIAL_SMILES = '';
const initialModeErrors: Record<MoleculeMode, string | null> = {
  search: null,
  smiles: null,
  draw: null,
  upload: null,
  pdb: null
};

export function MoleculeStudio() {
  const viewerRef = useRef<MoleculeViewerHandle>(null);
  const undoStack = useRef<string[]>([INITIAL_SMILES]);
  const redoStack = useRef<string[]>([]);
  const output = useRef<HTMLElement>(null);
  const propertyCache = useRef(new Map<string, MoleculeProperties>());
  const searchResultCache = useRef(new Map<string, SearchCacheEntry>());
  const structureCache = useRef(new Map<string, { data: string; method: string }>());
  const openedLink = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [activeMode, setActiveMode] = useState<MoleculeMode>('search');
  const [smiles, setSmiles] = useState(INITIAL_SMILES);
  const [currentMolecule, setCurrentMolecule] = useState<CurrentMolecule>({
    source: 'smiles',
    smiles: null
  });
  const [properties, setProperties] = useState<MoleculeProperties>(emptyProperties());
  const [structure, setStructure] = useState<StructureState>({ data: null, format: 'sdf' });
  const [modeErrors, setModeErrors] = useState<Record<MoleculeMode, string | null>>(initialModeErrors);
  const [toastMessages, setToastMessages] = useState<Toast[]>([]);
  const [searchCandidateState, setSearchCandidateState] = useState<SearchCandidateState | null>(null);

  const [loadingSearch, setLoadingSearch] = useState(false);
  const [loading3D, setLoading3D] = useState(false);
  const [loadingProperties, setLoadingProperties] = useState(false);
  const [loadingPdb, setLoadingPdb] = useState(false);
  const [loadingUpload, setLoadingUpload] = useState(false);
  const localTask = useRef<AbortController | null>(null);
  const [building, setBuilding] = useState(false);
  const [localName, setLocalName] = useState('');
  const [planar, setPlanar] = useState(false);
  const [loadingExport, setLoadingExport] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [representation, setRepresentation] = useState<Representation>('ball-and-stick');
  const [background, setBackground] = useState('white');
  const [showHydrogens, setShowHydrogens] = useState(true);
  const [showAtomLabels, setShowAtomLabels] = useState(false);
  const [exportNameSource, setExportNameSource] = useState<ExportNameSource>('auto');
  const [customExportName, setCustomExportName] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [pdbMeta, setPdbMeta] = useState<{ pdbId?: string; title?: string | null; resolution?: number | null; experimentalMethod?: string | null } | undefined>(undefined);
  const allowCartoonRepresentation = activeMode === 'pdb' || structure.format === 'pdb' || structure.format === 'cif';
  const effectiveRepresentation = allowCartoonRepresentation || representation !== 'cartoon' ? representation : 'ball-and-stick';

  const toast = useCallback((text: string, level: Toast['level'] = 'info') => {
    const id = Date.now() + Math.random();
    setToastMessages((prev) => [...prev, { id, text, level }]);
    window.setTimeout(() => {
      setToastMessages((prev) => prev.filter((item) => item.id !== id));
    }, 3500);
  }, []);

  const setModeError = useCallback((mode: MoleculeMode, message: string | null) => {
    setModeErrors((prev) => ({ ...prev, [mode]: message }));
  }, []);

  const clearModeError = useCallback(
    (mode: MoleculeMode) => {
      setModeError(mode, null);
    },
    [setModeError]
  );

  const syncViewer = useCallback((nextData: string | null, nextFormat: StructureFormat) => {
    setExportNotice(null);
    setStructure({ data: nextData, format: nextFormat });
    setCurrentMolecule((prev) => ({ ...prev, structureData: nextData, structureFormat: nextFormat }));
    try {
      viewerRef.current?.loadModel(nextData, nextFormat);
    } catch {
      toast('3D viewer could not load this structure.', 'error');
    }
  }, [toast]);

  const pushSmilesHistory = useCallback((value: string) => {
    const last = undoStack.current[undoStack.current.length - 1];
    if (value !== last) {
      undoStack.current.push(value);
      redoStack.current = [];
    }
  }, []);

  // Editing and undo stay local. A draft should not replace the identity of
  // the model on screen or cause a properties request before submission.
  const updateSmilesDraft = useCallback(
    (value: string) => {
      setSmiles(value);
      clearModeError(activeMode);
      pushSmilesHistory(value);
    },
    [activeMode, clearModeError, pushSmilesHistory]
  );

  const loadProperties = useCallback(
    async (value: string): Promise<MoleculeProperties | null> => {
      const normalized = normalizeSmiles(value);
      if (!normalized.trim()) return null;

      const cached = propertyCache.current.get(normalized);
      if (cached) return cached;

      setLoadingProperties(true);
      try {
        const response = await fetch('/api/chem/properties', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ smiles: normalized })
        });
        const payload = await readApiResponse<Partial<MoleculeProperties> & { error?: string }>(response, 'Property calculation failed');
        if (!response.ok) {
          throw new Error(apiErrorMessage(payload.error, 'Property calculation failed'));
        }

        const nextProperties: MoleculeProperties = {
          formula: payload.formula ?? null,
          molecularWeight: payload.molecularWeight ?? null,
          exactMass: payload.exactMass ?? null,
          logP: payload.logP ?? null,
          tpsa: payload.tpsa ?? null,
          hbd: payload.hbd ?? null,
          hba: payload.hba ?? null,
          rotatableBonds: payload.rotatableBonds ?? null,
          ringCount: payload.ringCount ?? null,
          heavyAtomCount: payload.heavyAtomCount ?? null,
          formalCharge: payload.formalCharge ?? null
        };

        propertyCache.current.set(normalized, nextProperties);
        return nextProperties;
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Property API failed', 'error');
        return null;
      } finally {
        setLoadingProperties(false);
      }
    },
    [toast]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.current.length <= 1) return;
    const current = undoStack.current.pop();
    const previous = undoStack.current[undoStack.current.length - 1];
    if (current) redoStack.current.push(current);
    if (previous !== undefined) {
      setSmiles(previous);

    }
  }, []);

  const handleRedo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(next);
    setSmiles(next);

  }, []);

  const clearStudio = useCallback(() => {
    undoStack.current = [''];
    redoStack.current = [];
    setSmiles('');
    setLocalName('');
    setPlanar(false);
    clearModeError(activeMode);
    setCurrentMolecule({ source: activeMode === 'pdb' ? 'pdb' : 'smiles', smiles: null, structureData: null, structureFormat: 'sdf' });
    setProperties(emptyProperties());
    setPdbMeta(undefined);
    syncViewer(null, 'sdf');
  }, [activeMode, clearModeError, syncViewer]);

  const focusEditor = () => {
    setActiveMode('smiles');
    requestAnimationFrame(() => {
      document.getElementById('smiles-entry')?.focus({ preventScroll: true });
      document.getElementById('structure-input')?.scrollIntoView({ block: 'nearest' });
    });
  };

  useEffect(() => {
    const cancel = () => localTask.current?.abort();
    window.addEventListener('pagehide', cancel);
    return () => {
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, []);

  const buildLocal = useCallback(async (input: LocalInput, mode: MoleculeMode, fileName?: string, previewOnly = false) => {
    localTask.current?.abort();
    const controller = new AbortController();
    localTask.current = controller;
    if (!previewOnly) clearModeError(mode);
    setBuilding(true);
    try {
      const result = await buildLocalStructure(input, controller.signal);
      if (previewOnly && (result.dimension !== 3 || !result.stereo || result.stereo.index !== input.stereoIndex)) {
        throw new Error('This isomer could not be built in 3D. The previous preview is unchanged.');
      }
      await load3dmolScript();
      controller.signal.throwIfAborted();
      checkUploadCoordinates(result.sdf, 'sdf');
      const name = result.sdf.split(/\r?\n/, 1)[0];
      // Replace identity, coordinates and exports together. Deliberately
      // discard any public CID or properties of the previously loaded model.
      // Switching previews is independent of the text/sketch draft and its undo history.
      if (!previewOnly) {
        setSmiles(result.smiles);
        pushSmilesHistory(result.smiles);
        setLocalName(name === 'Custom molecule' ? '' : name);
        if (mode === 'upload') setPlanar(false);
      }
      setProperties(result.properties);
      setPdbMeta(undefined);
      syncViewer(result.sdf, 'sdf');
      setCurrentMolecule({
        source: 'local', name, fileName, smiles: result.smiles, formula: result.formula,
        method: input.verifySdf ? `Imported ${result.dimension}D SDF` :
          result.dimension === 3 ? 'Estimated 3D · OpenChemLib' : '2D diagram · OpenChemLib',
        warning: result.dimension === 2 ? result.warning : undefined,
        stereo: result.stereo,
        structureData: result.sdf, structureFormat: 'sdf'
      });
    } catch (error) {
      if (controller.signal.aborted) {
        if (localTask.current === controller) toast('Build cancelled. The current model is unchanged.');
      } else {
        const message = error instanceof Error ? error.message : 'Local generation failed. Check the structure.';
        if (previewOnly) toast(message, 'error');
        else setModeError(mode, message);
      }
    } finally {
      if (localTask.current === controller) {
        localTask.current = null;
        setBuilding(false);
      }
    }
  }, [clearModeError, pushSmilesHistory, setModeError, syncViewer, toast]);

  const createLocal = (target: 'smiles' | 'draw' | 'build', value?: string) => {
    const mode = target === 'draw' ? 'draw' : 'smiles';
    const name = value === undefined ? searchQuery.trim().slice(0, 160) : '';
    const draft = value ?? '';
    const savedName = currentMolecule.source === 'local' && currentMolecule.name !== 'Custom molecule'
      ? currentMolecule.name : '';
    const replacingDraft = (smiles.trim() && smiles !== currentMolecule.smiles && smiles !== draft) ||
      (localName !== savedName && localName !== name);
    if (replacingDraft && !window.confirm('Start a new local draft? Cancel to keep your edits.')) return;

    setLocalName(name);
    setPlanar(false);
    updateSmilesDraft(draft);
    clearModeError(mode);
    if (mode === 'draw') setActiveMode(mode);
    else focusEditor();
    if (target === 'build') {
      if (!draft) setModeError(mode, 'Enter a SMILES string to build a model.');
      else void buildLocal({ smiles: draft, name, dimension: 'auto' }, mode);
    }
  };

  const localControls = {
    name: localName, onNameChange: setLocalName, planar, onPlanarChange: setPlanar,
    onBuild: (value: string) => buildLocal({
      name: localName, smiles: value, dimension: planar ? '2d' : 'auto',
      stereoIndex: !planar && value.trim() === currentMolecule.smiles ? currentMolecule.stereo?.index : undefined
    }, activeMode)
  };

  const preview = currentMolecule.stereo;
  const switchIsomer = (index: number) => {
    if (!preview || !currentMolecule.smiles || index === preview.index) return;
    void buildLocal({
      name: currentMolecule.name ?? '', smiles: currentMolecule.smiles, dimension: 'auto', stereoIndex: index
    }, activeMode, currentMolecule.fileName ?? undefined, true);
  };

  const generate3DFromSmiles = useCallback(
    async (rawValue: string, source: MoleculeSource, metadata: Partial<CurrentMolecule> = {}, modeForError: MoleculeMode = 'smiles') => {
      const operationStartedAt = performance.now();
      const nextSmiles = normalizeSmiles(rawValue);
      if (!nextSmiles) {
        const message = 'SMILES is empty.';
        setModeError(modeForError, message);
        toast(message, 'error');
        return;
      }

      clearModeError(modeForError);
      setLoading3D(true);

      try {
        const generationPromise = fetch('/api/chem/generate-3d', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ smiles: nextSmiles })
        }).then(async (response) => {
          const payload = await readApiResponse<MoleculeGenerationResponse & { error?: string; cid?: string | null }>(response, '3D generation failed');
          if (!response.ok || !payload.success) {
            throw new Error(apiErrorMessage(payload.error, '3D generation failed'));
          }
          return payload;
        });
        const propertiesPromise = loadProperties(nextSmiles);
        const [payload, nextProperties] = await Promise.all([generationPromise, propertiesPromise]);

        await validateOnlineModel(payload.data, payload.cid);
        setLocalName('');
        setSmiles(nextSmiles);
        pushSmilesHistory(nextSmiles);
        syncViewer(payload.data, 'sdf');
        setProperties(nextProperties ?? emptyProperties());
        setCurrentMolecule({
          ...metadata,
          source,
          name: metadata.name || (source === 'draw' ? 'Drawn molecule' : source === 'upload' ? 'Imported SMILES' : 'SMILES molecule'),
          smiles: nextSmiles,
          cid: metadata.cid ?? payload.cid ?? null,
          method: payload.method,
          formula: nextProperties?.formula ?? metadata.formula ?? null,
          molecularWeight: nextProperties?.molecularWeight ?? metadata.molecularWeight ?? null,
          structureData: payload.data,
          structureFormat: 'sdf',
          pdbId: null
        });
        setPdbMeta(undefined);
        toast(`Structure loaded (${payload.method})`, 'success');
        void trackProductEvent('structure_generation_completed', {
          source,
          status: 'completed',
          duration: durationBucket(performance.now() - operationStartedAt)
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '3D generation failed';
        setModeError(modeForError, message);
        toast(message, 'error');
        void trackProductEvent('structure_generation_failed', {
          source,
          status: 'failed',
          duration: durationBucket(performance.now() - operationStartedAt)
        });
      } finally {
        setLoading3D(false);
      }
    },
    [clearModeError, loadProperties, pushSmilesHistory, setModeError, syncViewer, toast]
  );

  const fetchStructureForCid = useCallback(async (cid: string) => {
    const cached = structureCache.current.get(cid);
    if (cached) return cached;

    const structureResp = await fetchWithTimeout(`/api/chem/pubchem/structure?cid=${encodeURIComponent(cid)}&format=sdf3d`, { timeoutMs: 25000 });
    const payload = await readApiResponse<{ error?: string; cid?: string; data?: string; method?: string }>(structureResp, 'PubChem structure fetch failed');
    if (!structureResp.ok || !payload.data) {
      throw new Error(apiErrorMessage(payload.error, 'PubChem structure fetch failed. Try again.'));
    }
    if (payload.cid !== cid) throw new Error('The returned CID did not match the selected compound. Please retry.');
    await validateOnlineModel(payload.data, cid);
    const structure = { data: payload.data, method: payload.method || 'PubChem SDF' };
    structureCache.current.set(cid, structure);
    return structure;
  }, []);

  const loadSearchResult = useCallback(
    async (result: SearchCandidate, fallbackName: string) => {
      const nextSmiles = result.smiles || result.canonicalSmiles || '';
      if (!nextSmiles) {
        throw new Error('PubChem did not return a SMILES string for this query.');
      }

      if (smiles.trim() && smiles !== currentMolecule.smiles && nextSmiles !== smiles &&
          !window.confirm('Replace your edited SMILES with this compound? Cancel to keep the draft.')) return;
      const record: CurrentMolecule = {
        source: 'search',
        name: result.name || result.matchedName || fallbackName,
        smiles: nextSmiles,
        inchi: result.inchi ?? null,
        inchikey: result.inchikey ?? null,
        iupacName: result.iupacName,
        formula: result.formula ?? null,
        molecularWeight: result.molecularWeight ?? null,
        cid: result.cid ?? null,
        structureData: null,
        structureFormat: 'sdf'
      };

      if (result.cid) {
        const [nextProperties, model] = await Promise.all([loadProperties(nextSmiles), fetchStructureForCid(result.cid)]);
        // Commit the editor, active identity and exports together only after
        // verifying the CID and parsing the coordinates of the new model.
        setLocalName('');
        setPlanar(false);
        setSmiles(nextSmiles);
        pushSmilesHistory(nextSmiles);
        syncViewer(model.data, 'sdf');
        setProperties(nextProperties ?? emptyProperties());
        setCurrentMolecule({
          ...record,
          formula: record.formula ?? nextProperties?.formula ?? null,
          molecularWeight: record.molecularWeight ?? nextProperties?.molecularWeight ?? null,
          method: model.method,
          structureData: model.data
        });
        setPdbMeta(undefined);
      } else {
        await generate3DFromSmiles(nextSmiles, 'search', record, 'search');
      }
    },
    [currentMolecule.smiles, fetchStructureForCid, generate3DFromSmiles, loadProperties, pushSmilesHistory, smiles, syncViewer]
  );

  const loadByQuery = useCallback(
    async (query: string) => {
      const operationStartedAt = performance.now();
      const trimmed = normalizeCompoundQuery(query);
      if (!trimmed) {
        const message = 'Enter a compound name, synonym, PubChem CID or SMILES.';
        setModeError('search', message);
        return;
      }

      clearModeError('search');
      setLoadingSearch(true);
      try {
        const matching = matchingCids(trimmed);
        const cacheKey = matching.length === 1 ? matching[0] : trimmed;
        let cached = searchResultCache.current.get(cacheKey);
        const cacheHit = Boolean(cached);
        if (!cached) {
          const response = await fetchWithTimeout(`/api/chem/pubchem/search?query=${encodeURIComponent(cacheKey)}&limit=8`, { timeoutMs: 20000 });
          const payload = await readApiResponse<SearchCandidate & {
            error?: string;
            result?: SearchCandidate;
            results?: SearchCandidate[];
            needsSelection?: boolean;
          }>(response, 'Search failed');
          if (response.status === 404) {
            throw new Error('No PubChem match. Choose Create locally to enter SMILES or Draw structure to sketch the molecule. Both keep the compound name.');
          }
          if (!response.ok) {
            throw new Error(apiErrorMessage(payload.error, 'Search failed'));
          }

          const candidates = (payload.results?.length ? payload.results : payload.result ? [payload.result] : [payload]).filter(
            (candidate) => candidate && (candidate.smiles || candidate.canonicalSmiles || candidate.cid)
          );
          if (/^\d+$/.test(cacheKey) && (candidates.length !== 1 || candidates[0].cid !== cacheKey)) {
            throw new Error('The result did not match the requested CID. Your current model has not changed.');
          }
          cached = {
            candidates,
            needsSelection: Boolean(payload.needsSelection)
          };
          searchResultCache.current.set(cacheKey, cached);
        }

        const { candidates, needsSelection } = cached;
        void trackProductEvent('molecule_search_completed', {
          source: 'pubchem',
          status: needsSelection || candidates.length > 1 ? 'selection' : 'completed',
          cached: cacheHit,
          duration: durationBucket(performance.now() - operationStartedAt)
        });
        if (candidates.length === 0) {
          throw new Error('PubChem did not return a usable molecule for this query.');
        }
        if (needsSelection || candidates.length > 1) {
          setSearchCandidateState({ query: trimmed, candidates });
          toast(`${candidates.length} possible PubChem matches found. Choose one to load.`, 'info');
          return;
        }

        await loadSearchResult(candidates[0], trimmed);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Search failed';
        setModeError('search', message);
        toast(message, 'error');
        void trackProductEvent('molecule_search_failed', {
          source: 'pubchem',
          status: 'failed',
          duration: durationBucket(performance.now() - operationStartedAt)
        });
      } finally {
        setLoadingSearch(false);
      }
    },
    [clearModeError, loadSearchResult, setModeError, toast]
  );

  const selectSearchCandidate = useCallback(
    async (candidate: SearchCandidate) => {
      const query = searchCandidateState?.query || candidate.name || candidate.matchedName || 'PubChem result';
      setSearchCandidateState(null);
      clearModeError('search');
      setLoadingSearch(true);
      try {
        await loadSearchResult(candidate, query);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Search failed';
        setModeError('search', message);
        toast(message, 'error');
      } finally {
        setLoadingSearch(false);
      }
    },
    [clearModeError, loadSearchResult, searchCandidateState?.query, setModeError, toast]
  );

  const loadSmiles = useCallback(
    async (value: string) => {
      await generate3DFromSmiles(value, 'smiles', {}, 'smiles');
    },
    [generate3DFromSmiles]
  );

  const loadDrawnSmiles = useCallback(
    async (value: string) => {
      await generate3DFromSmiles(value, 'draw', {}, 'draw');
    },
    [generate3DFromSmiles]
  );

  const loadUploadedFile = useCallback(
    async ({ content, format, fileName, fileSize, local }: UploadPayload) => {
      clearModeError('upload');
      setLoadingUpload(true);
      try {
        if (!content.trim()) {
          throw new Error('The file is empty. Your view is unchanged. Choose a file with coordinates or SMILES.');
        }
        if (fileSize > 8 * 1024 * 1024) {
          throw new Error('File is too large. Choose a file up to 8 MiB.');
        }

        if (format === 'smi' || format === 'smiles' || format === 'txt') {
          const firstSmiles = content
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find(Boolean)
            ?.split(/\s+/)[0];
          if (!firstSmiles) {
            throw new Error('No SMILES string found in this text file.');
          }
          if (local) {
            await buildLocal({ smiles: firstSmiles, name: stripFileExtension(fileName), dimension: 'auto' }, 'upload', fileName);
          } else {
            await generate3DFromSmiles(firstSmiles, 'upload', { name: 'Imported SMILES', fileName }, 'upload');
          }
          return;
        }

        if (format === 'sdf' || format === 'mol' || format === 'xyz' || format === 'pdb' || format === 'cif') {
          const structureFormat = format;
          checkUploadCoordinates(content, structureFormat);
          const draft = format === 'sdf' ? exportedDraft(content) : null;
          if (draft) {
            await buildLocal(draft, 'upload', fileName);
            return;
          }
          setProperties(emptyProperties());
          setPdbMeta(undefined);
          setCurrentMolecule({
            source: 'upload',
            name: fileName,
            fileName,
            smiles: null,
            cid: null,
            structureData: content,
            structureFormat
          });
          syncViewer(content, structureFormat);
          if (structureFormat === 'pdb') {
            setRepresentation('cartoon');
          }
          return;
        }

        throw new Error(`Unsupported file format: ${format}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'File import failed';
        setModeError('upload', message);
      } finally {
        setLoadingUpload(false);
      }
    },
    [buildLocal, clearModeError, generate3DFromSmiles, setModeError, syncViewer]
  );

  const loadPdb = useCallback(
    async (id: string) => {
      const pdbId = id.trim().toUpperCase();
      if (!/^[0-9A-Z]{4}$/.test(pdbId)) {
        const message = 'Enter a valid four-character PDB ID, such as 1CRN.';
        setModeError('pdb', message);
        return;
      }

      clearModeError('pdb');
      setLoadingPdb(true);
      setPdbMeta(undefined);
      try {
        const response = await fetch(`/api/chem/pdb/${encodeURIComponent(pdbId)}`);
        const payload = await readApiResponse<PdbRecord & { error?: string }>(response, 'PDB load failed');
        if (!response.ok) {
          throw new Error(apiErrorMessage(payload.error, 'PDB load failed'));
        }

        setProperties(emptyProperties());
        setRepresentation('cartoon');
        syncViewer(payload.data, 'pdb');
        const metadata = {
          pdbId: payload.pdbId,
          title: payload.title,
          resolution: payload.resolution,
          experimentalMethod: payload.experimentalMethod
        };
        setPdbMeta(metadata);
        setCurrentMolecule({
          source: 'pdb',
          name: payload.title || `PDB ${payload.pdbId}`,
          pdbId: payload.pdbId,
          smiles: null,
          cid: null,
          structureData: payload.data,
          structureFormat: 'pdb'
        });
        toast(`PDB ${payload.pdbId} loaded.`, 'success');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'PDB load failed';
        setModeError('pdb', message);
        toast(message, 'error');
      } finally {
        setLoadingPdb(false);
      }
    },
    [clearModeError, setModeError, syncViewer, toast]
  );

  const exportBaseName = useMemo(() => {
    const identifier = currentMolecule.pdbId
      ? `PDB_${currentMolecule.pdbId}`
      : currentMolecule.cid
        ? `CID_${currentMolecule.cid}`
        : currentMolecule.inchikey || '';
    const sourceFileBaseName = stripFileExtension(currentMolecule.fileName);
    const name = currentMolecule.name === currentMolecule.fileName ? sourceFileBaseName : currentMolecule.name;
    const autoName = firstExportValue(name, identifier, currentMolecule.smiles, smiles, sourceFileBaseName) || 'molecule';

    if (exportNameSource === 'custom') {
      return safeFileBaseName(customExportName.trim() || autoName);
    }
    if (exportNameSource === 'name') {
      return safeFileBaseName(currentMolecule.name || autoName);
    }
    if (exportNameSource === 'smiles') {
      return safeFileBaseName(currentMolecule.smiles || smiles || autoName);
    }
    if (exportNameSource === 'identifier') {
      return safeFileBaseName(identifier || autoName);
    }
    if (exportNameSource === 'source-file') {
      return safeFileBaseName(sourceFileBaseName || autoName);
    }
    return safeFileBaseName(autoName);
  }, [
    currentMolecule.cid,
    currentMolecule.fileName,
    currentMolecule.inchikey,
    currentMolecule.name,
    currentMolecule.pdbId,
    currentMolecule.smiles,
    customExportName,
    exportNameSource,
    smiles
  ]);

  const exportFile = useCallback(
    (content: string | null | undefined, format: 'smi' | StructureFormat) => {
      if (!content) {
        toast('No data available for this export format.', 'error');
        return;
      }
      try {
        const filename = fileNameForFormat(format, exportBaseName);
        downloadText(filename, content, mimeForFormat(format));
        setExportNotice(`${format.toUpperCase()} download requested. Check your browser’s Downloads for ${filename}.`);
      } catch {
        setExportNotice('Could not start the download. Check browser permissions and try again.');
        return;
      }
      void trackProductEvent('export_completed', { source: 'structure', format, status: 'completed' });
    },
    [exportBaseName, toast]
  );

  const exportSmiles = useCallback(() => exportFile(smiles, 'smi'), [exportFile, smiles]);
  // The viewer stores source coordinates, not a cross-format conversion.
  const exportStructure = useCallback(
    () => exportFile(structure.data, structure.format),
    [exportFile, structure]
  );

  const exportPng = useCallback(async () => {
    setLoadingExport(true);
    try {
      const uri = viewerRef.current?.exportPng();
      if (!uri) {
        setExportNotice('The 3D viewer has no image yet. Wait for the model or download the coordinates.');
      } else {
        const brandedUri = await createBrandedPngDataUrl(uri);
        const response = await fetch(brandedUri);
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileNameForFormat('png', exportBaseName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportNotice(`PNG download requested. Check your browser’s Downloads for ${link.download}.`);
        void trackProductEvent('export_completed', { source: 'viewer', format: 'png', status: 'completed' });
      }
    } catch {
      setExportNotice('PNG export failed. Retry with a visible model or download the coordinates.');
    } finally {
      setLoadingExport(false);
    }
  }, [exportBaseName]);

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (localTask.current) {
        if (event.key === 'Escape') localTask.current.abort();
        return;
      }
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || event.altKey) return;
      if (document.querySelector('dialog[open]') || event.composedPath().some((node) => node instanceof HTMLDialogElement)) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select, [role=textbox]'))) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && event.shiftKey) {
        event.preventDefault();
        handleRedo();
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (activeMode === 'upload' && structure.data) exportStructure();
        else exportSmiles();
      }
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [activeMode, exportSmiles, exportStructure, handleRedo, handleUndo, structure.data]);

  useEffect(() => {
    viewerRef.current?.setStyleConfig({
      representation: effectiveRepresentation,
      backgroundColor: background,
      showHydrogens,
      showAtomLabels
    });
    if (structure.data) {
      viewerRef.current?.loadModel(structure.data, structure.format);
    }
  }, [background, effectiveRepresentation, showAtomLabels, showHydrogens, structure.data, structure.format]);

  useEffect(() => {
    if (openedLink.current) return;
    openedLink.current = true;
    const params = new URLSearchParams(window.location.search);
    const mode = MOLECULE_MODES.find(({ id }) => id === params.get('mode'));
    if (mode) setActiveMode(mode.id);
    const cid = linkedCompound(params);
    if (cid) {
      setSearchQuery(cid);
      void loadByQuery(cid);
    } else if (mode?.id === 'search' && params.has('cid')) {
      setModeError('search', 'Invalid compound link. Enter a compound name or a single PubChem CID to continue.');
    } else if (params.get('workflow') === 'quantum') {
      setDetailsOpen(true);
    }
  }, [loadByQuery, setModeError]);

  useEffect(() => {
    if (!allowCartoonRepresentation && representation === 'cartoon') {
      setRepresentation('ball-and-stick');
    }
  }, [allowCartoonRepresentation, representation]);

  useEffect(() => {
    if (structure.data && window.matchMedia('(max-width: 899px)').matches) {
      output.current?.scrollIntoView({ block: 'start' });
    }
  }, [structure]);

  const sourceLabel = useMemo(() => {
    if (currentMolecule.source === 'local') {
      return [currentMolecule.name, currentMolecule.formula, currentMolecule.method, currentMolecule.warning].filter(Boolean).join(' · ');
    }
    if (currentMolecule.source === 'pdb') return currentMolecule.pdbId ? `Loaded PDB ${currentMolecule.pdbId}` : 'Protein structure workflow';
    if (currentMolecule.source === 'upload') return currentMolecule.fileName ? `Imported ${currentMolecule.fileName}` : 'Uploaded structure workflow';
    if (currentMolecule.cid) {
      return [currentMolecule.name, 'PubChem CID ' + currentMolecule.cid, currentMolecule.method].filter(Boolean).join(' · ');
    }
    if (currentMolecule.smiles) return `Current SMILES: ${currentMolecule.smiles}`;
    return 'No structure loaded.';
  }, [currentMolecule]);

  const exportAvailability = useMemo(
    () => ({
      smiles: Boolean(smiles.trim()),
      structure: structure.data ? structure.format : null,
      image: viewerReady && Boolean(structure.data),
      transfer: structure.data ? transferOption(structure.data, structure.format) : null
    }),
    [smiles, structure.data, structure.format, viewerReady]
  );

  const globalLoading = useMemo(() => {
    if (building) return { label: 'Building on this device', description: 'Checking the structure and preparing coordinates.' };
    if (loadingSearch) return { label: 'Searching molecule', description: 'Querying molecular records and preparing the selected structure.' };
    if (loadingPdb) return { label: 'Loading PDB structure', description: 'Fetching the structure file and metadata.' };
    if (loadingUpload) return { label: 'Loading structure file', description: 'Reading and validating the selected molecular structure.' };
    if (loading3D) return { label: 'Rendering structure', description: 'Generating the current molecular model view.' };
    if (loadingExport) return { label: 'Exporting file', description: 'Preparing the requested output file.' };
    if (detailsOpen && loadingProperties) return { label: 'Updating structure details', description: 'Calculating molecular properties for the current structure.' };
    return null;
  }, [building, detailsOpen, loading3D, loadingExport, loadingPdb, loadingProperties, loadingSearch, loadingUpload]);

  const toastClass = useCallback((level: Toast['level']) => {
    if (level === 'error') return 'border-rose-200 text-rose-700';
    if (level === 'success') return 'border-emerald-200 text-emerald-700';
    return 'border-sky-200 text-sky-700';
  }, []);

  return (
    <div className="studio-workspace">
      <main id="main" inert={loadingSearch || loading3D || building}>
        <div className="studio-toolstrip">
          <h1 className="sr-only">Molecule Studio workspace</h1>
          <MoleculeModeTabs activeMode={activeMode} onChange={setActiveMode} />
          <DataProcessingNotice />
        </div>

        <div className="studio-panes" data-mode={activeMode}>
          <div className="studio-input" id="structure-input">
            {activeMode === 'search' ? (
              <SearchMode
                query={searchQuery}
                setQuery={value => {
                  setSearchQuery(value);
                  clearModeError('search');
                }}
                onSearch={loadByQuery}
                onCreate={createLocal}
                loading={loadingSearch}
                error={modeErrors.search}
              />
            ) : null}
            {activeMode === 'smiles' ? (
              <SmilesMode
                local={localControls}
                value={smiles}
                onValueChange={updateSmilesDraft}
                onLoad={loadSmiles}
                onClear={clearStudio}
                onCopy={(value) => navigator.clipboard?.writeText(value).catch(() => {})}
                loading={loading3D}
                error={modeErrors.smiles}
              />
            ) : null}
            {activeMode === 'draw' ? (
              <DrawMode
                local={localControls}
                value={smiles}
                onValueChange={updateSmilesDraft}
                onGenerate3D={loadDrawnSmiles}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onClear={clearStudio}
                loading={loading3D}
                error={modeErrors.draw}
              />
            ) : null}
            <div hidden={activeMode !== 'upload'}>
              <UploadMode onLoadFile={loadUploadedFile} onSelectionChange={() => clearModeError('upload')}
                loading={loadingUpload || loading3D} error={modeErrors.upload} />
            </div>
            {activeMode === 'pdb' ? <PdbMode onLoadPdb={loadPdb} loading={loadingPdb} error={modeErrors.pdb} metadata={pdbMeta} /> : null}
          </div>

          <section ref={output} className="studio-output" aria-labelledby="viewer-title">
            <div className="studio-output-heading">
              <h2 id="viewer-title">{currentMolecule.method?.includes('2D') ? '2D viewer' : '3D viewer'}</h2>
              {currentMolecule.smiles && activeMode !== 'smiles' && (
                <button
                  type="button"
                  className="cv-btn cv-primary"
                  onClick={focusEditor}
                >
                  {smiles === currentMolecule.smiles ? 'Edit SMILES' : 'Resume SMILES draft'}
                </button>
              )}
              <button type="button" onClick={() => setDetailsOpen(true)} className="cv-btn" aria-haspopup="dialog">
                Structure Details
              </button>
            </div>
            {structure.data && (activeMode === 'smiles' || activeMode === 'draw') &&
              (smiles !== currentMolecule.smiles || (currentMolecule.source === 'local' &&
                (localName.trim() || 'Custom molecule') !== currentMolecule.name)) && (
              <p className="studio-pending" role="status">The viewer and coordinate download still use the last model. Build to apply your edits.</p>
            )}
            <ViewerPanel
              ref={viewerRef}
              loading={loading3D || loadingSearch || loadingPdb || loadingUpload}
              hasStructure={Boolean(structure.data)}
              sourceLabel={sourceLabel}
              initialRepresentation={effectiveRepresentation}
              onReady={() => {
                setViewerReady(true);
                if (structure.data) {
                  viewerRef.current?.loadModel(structure.data, structure.format);
                }
              }}
            >
              {preview && (
                <section className="studio-stereo" aria-label="Stereoisomer preview">
                  <div className="studio-stereo-actions">
                    <strong>Assumed stereochemistry</strong>
                    <select
                      className="cv-field"
                      aria-label="Preview stereoisomer"
                      value={preview.index}
                      disabled={Boolean(globalLoading) || preview.count < 2}
                      onChange={event => switchIsomer(Number(event.target.value))}
                    >
                      {Array.from({ length: preview.count }, (_, index) => (
                        <option key={index} value={index}>Isomer {index + 1} of {preview.count}</option>
                      ))}
                    </select>
                    <button
                      className="cv-btn" type="button"
                      disabled={Boolean(globalLoading) || smiles !== currentMolecule.smiles}
                      onClick={() => {
                        updateSmilesDraft(preview.smiles);
                        focusEditor();
                      }}
                    >Edit this isomer</button>
                  </div>
                  <p>The input leaves stereochemistry open. Switching changes only the 3D preview and its coordinates.
                    {preview.truncated && ' More combinations exist than are shown here.'}
                  </p>
                  <p aria-live="polite">Preview {preview.index + 1}{preview.label && ' · ' + preview.label} · <code>{preview.smiles}</code></p>
                </section>
              )}
              <DisplayControls
                disabled={!viewerReady}
                representation={representation}
                background={background}
                showHydrogens={showHydrogens}
                showAtomLabels={showAtomLabels}
                allowCartoonRepresentation={allowCartoonRepresentation}
                onRepresentationChange={setRepresentation}
                onBackgroundChange={setBackground}
                onToggleHydrogens={() => setShowHydrogens((value) => !value)}
                onToggleAtomLabels={() => setShowAtomLabels((value) => !value)}
                onResetView={() => viewerRef.current?.resetView()}
              />
            </ViewerPanel>
            <ExportPanel
              available={exportAvailability}
              notice={exportNotice}
              customName={customExportName}
              namePreview={exportBaseName}
              nameSource={exportNameSource}
              loadingExport={loadingExport}
              onCustomNameChange={setCustomExportName}
              onExportSmiles={exportSmiles}
              onExportStructure={exportStructure}
              onExportPng={exportPng}
              onNameSourceChange={setExportNameSource}
            />
          </section>
        </div>
      </main>

      {detailsOpen ? (
        <StudioDialog titleId="structure-title" onDismiss={() => setDetailsOpen(false)}>
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3">
              <h2 id="structure-title" className="text-lg font-bold text-slate-950">Structure Details</h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto p-4">
              <MoleculePropertiesPanel
                metadata={currentMolecule}
                properties={properties}
                loading={loadingProperties}
                onCopy={(value) => navigator.clipboard?.writeText(value).catch(() => {})}
              />
            </div>
          </div>
        </StudioDialog>
      ) : null}

      {searchCandidateState ? (
        <StudioDialog titleId="search-candidates-title" onDismiss={() => setSearchCandidateState(null)}>
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="search-candidates-title" className="text-lg font-bold text-slate-950">Choose a PubChem compound</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Check the compound and CID for{' '}
                  <span className="font-semibold text-slate-800">{searchCandidateState.query}</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchCandidateState(null)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto p-4">
              <div className="grid gap-3">
                {searchCandidateState.candidates.map((candidate, index) => (
                  <button
                    key={`${candidate.cid || candidate.inchikey || candidate.name || index}-${index}`}
                    type="button"
                    onClick={() => selectSearchCandidate(candidate)}
                    disabled={loadingSearch}
                    className="group rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-sky-300 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-950">{candidate.name || candidate.matchedName || `CID ${candidate.cid}`}</h3>
                          {candidate.matchType ? (
                            <span className="rounded-full bg-sky-100 px-2 py-1 text-xs font-semibold text-sky-700">{matchTypeLabel(candidate.matchType)}</span>
                          ) : null}
                        </div>
                        {candidate.iupacName && candidate.iupacName !== candidate.name ? (
                          <p className="mt-1 line-clamp-2 text-sm text-slate-600">{candidate.iupacName}</p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
                          {candidate.cid ? <span className="rounded-md bg-slate-100 px-2 py-1">CID {candidate.cid}</span> : null}
                          {candidate.formula ? <span className="rounded-md bg-slate-100 px-2 py-1">{candidate.formula}</span> : null}
                          {candidate.molecularWeight ? <span className="rounded-md bg-slate-100 px-2 py-1">{candidate.molecularWeight.toFixed(2)} g/mol</span> : null}
                        </div>
                      </div>
                      <span className="rounded-xl bg-slate-950 px-3 py-2 text-sm font-semibold text-white group-hover:bg-sky-700">
                        Load
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </StudioDialog>
      ) : null}

      <div className="studio-toasts" role="status">
        {toastMessages.map((item) => (
          <div key={item.id} className={`toast ${toastClass(item.level)}`}>
            <span>{item.text}</span>
          </div>
        ))}
      </div>

      <GlobalLoadingOverlay
        visible={Boolean(globalLoading)}
        label={globalLoading?.label || 'Loading'}
        description={globalLoading?.description}
      >
        {building && (
          <button type="button" className="cv-btn mt-4" onClick={() => localTask.current?.abort()}>Cancel build</button>
        )}
      </GlobalLoadingOverlay>
    </div>
  );
}

// A hint for the next step. Workbench validates the entire file when it opens.
function transferOption(data: string, format: StructureFormat) {
  if (format !== 'mol' && format !== 'sdf') return 'other' as const;
  if (data.length > 2 * 1024 * 1024 || new Blob([data]).size > 2 * 1024 * 1024) return 'large' as const;
  if (!/V2000\s*$/.test(data.split(/\r?\n/, 4)[3] || '')) return 'other' as const;
  return 'structure' as const;
}

function mimeForFormat(format: 'smi' | StructureFormat) {
  if (format === 'smi') return 'text/plain';
  if (format === 'mol') return 'chemical/x-mdl-molfile';
  if (format === 'sdf') return 'chemical/x-mdl-sdfile';
  if (format === 'xyz') return 'chemical/x-xyz';
  if (format === 'pdb') return 'chemical/x-pdb';
  if (format === 'cif') return 'chemical/x-cif';
  return 'text/plain';
}

function firstExportValue(...values: Array<string | null | undefined>) {
  return values.find((value) => Boolean(value?.trim()))?.trim() || '';
}

function stripFileExtension(value?: string | null) {
  return value?.replace(/\.[a-zA-Z0-9]{1,8}$/u, '') || '';
}

async function readApiResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const text = await response.text();
  if (!text.trim()) return {} as T;

  try {
    return JSON.parse(text) as T;
  } catch {
    const normalized = text.trim().slice(0, 240);
    if (/fetch failed|network|failed to fetch|ECONNRESET|ENOTFOUND|ETIMEDOUT/iu.test(normalized)) {
      throw new Error('Cannot reach the ChemVault chemistry service. Check the network connection and try again.');
    }
    throw new Error(`${fallbackMessage}. The service returned an invalid response.`);
  }
}

function apiErrorMessage(value: string | undefined, fallbackMessage: string) {
  const message = value?.trim() || fallbackMessage;
  if (/fetch failed|network|failed to fetch|ECONNRESET|ENOTFOUND|ETIMEDOUT|CHEM_API_PROXY_FAILED/iu.test(message)) {
    return 'Cannot reach the ChemVault chemistry service. Check the network connection and try again.';
  }
  return message;
}

async function validateOnlineModel(data: string, expectedCid?: string | null) {
  if (!data?.trim()) throw new Error('No coordinates were returned. Your model is unchanged.');
  if (expectedCid && !isCompoundRecord(data, expectedCid)) throw new Error('The coordinates could not be verified for this CID. Your model is unchanged.');
  await load3dmolScript();
  checkUploadCoordinates(data, 'sdf');
}

function matchTypeLabel(type: SearchCandidate['matchType']) {
  if (type === 'cid') return 'CID';
  if (type === 'inchikey') return 'InChIKey';
  if (type === 'smiles') return 'SMILES';
  if (type === 'autocomplete') return 'Suggested';
  if (type === 'normalized-name') return 'Fuzzy';
  return 'Name match';
}
