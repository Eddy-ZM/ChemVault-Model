'use client';

import { ReactNode, forwardRef, useCallback, useEffect, useLayoutEffect, useImperativeHandle, useRef, useState } from 'react';

type Representation = 'ball-and-stick' | 'stick' | 'sphere' | 'line' | 'surface' | 'cartoon' | 'space-filling';
type StructureFormat = 'sdf' | 'mol' | 'molfile' | 'xyz' | 'pdb' | 'cif';
type LabelOptions = { position: { x: number; y: number; z: number }; backgroundColor: string; fontColor: string; fontSize: number; inFront: boolean; alignment: string };
type SurfaceType = { VDW: number };
type ThreeDMolAtom = { elem: string; index?: number; serial?: number; x: number; y: number; z: number; bonds: number[] };
type ThreeDMolModel = { selectedAtoms: (query: unknown) => ThreeDMolAtom[] };
type ThreeDMolViewer = {
  divwatcher?: ResizeObserver;
  intwatcher?: IntersectionObserver;
  setViewChangeCallback: (callback: (() => void) | null) => void;
  config?: { backgroundAlpha?: number; backgroundColor?: string | number };
  setBackgroundColor: (color: string | number, alpha?: number) => void;
  addModel: (modelData: string, format: string) => ThreeDMolModel;
  removeAllSurfaces?: () => void;
  removeAllLabels?: () => void;
  setStyle: (selector: unknown, style: unknown) => void;
  zoomTo: () => void;
  render: () => void;
  clear: () => void;
  addLabel: (text: string, options: LabelOptions) => void;
  addSurface: (type: number, options: { opacity: number }) => void;
  pngURI: () => string;
  resize?: () => void;
};
type ThreeDMolApi = {
  createViewer: (element: HTMLElement, options: { backgroundAlpha?: number; backgroundColor?: string | number; defaultcolors: unknown }) => ThreeDMolViewer;
  Parsers: Record<string, (text: string, options: { assignBonds: boolean }) => ThreeDMolAtom[][]>;
  rasmolElementColors: unknown;
  SurfaceType: SurfaceType;
};
type QuantumVisualOverlay = {
  charges?: Array<{ charge: number; element: string; index: number }>;
  createdAt?: string;
  dipoleDebye?: { total: number; x: number; y: number; z: number } | null;
  engineLabel?: string;
  method?: string;
};

const THREE_DMOL_SOURCES = ['/vendor/3Dmol-min.js', 'https://unpkg.com/3dmol@2.5.5/build/3Dmol-min.js'];

export type MoleculeViewerHandle = {
  loadModel: (modelData: string | null, format?: StructureFormat) => Promise<void>;
  exportPng: () => string | null;
  setStyleConfig: (cfg: {
    representation?: Representation;
    backgroundColor?: string;
    showHydrogens?: boolean;
    showAtomLabels?: boolean;
  }) => void;
  resetView: () => void;
};

type Props = {
  loading?: boolean;
  empty?: boolean;
  children?: ReactNode;
  onReady?: () => void;
  initialRepresentation?: Representation;
  showHeader?: boolean;
};

export function load3dmolScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      resolve();
      return;
    }
    if ((window as { $3Dmol?: ThreeDMolApi }).$3Dmol) {
      resolve();
      return;
    }

    const existing = document.getElementById('threedmol-script') as HTMLScriptElement | null;
    if (existing) {
      if ((existing as HTMLScriptElement).dataset.loaded === '1') {
        resolve();
      } else {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            reject(new Error('Failed to load 3Dmol library.'));
          },
          { once: true }
        );
      }
      return;
    }

    const loadSource = (sourceIndex: number) => {
      const source = THREE_DMOL_SOURCES[sourceIndex];
      if (!source) {
        reject(new Error('Failed to load 3Dmol script.'));
        return;
      }

      const script = document.createElement('script');
      script.id = 'threedmol-script';
      script.src = source;
      script.async = true;
      script.onload = () => {
        script.dataset.loaded = '1';
        resolve();
      };
      script.onerror = () => {
        script.remove();
        loadSource(sourceIndex + 1);
      };
      document.head.appendChild(script);
    };

    loadSource(0);
  });
}

function createStudioViewer(api: ThreeDMolApi, element: HTMLElement) {
  // Check the context that this renderer will request. Without it, 3Dmol
  // logs a null dereference before its initialization fails.
  const canvas = document.createElement('canvas');
  const gl = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(1, 1).getContext('webgl2')
    : canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) throw new Error('WebGL is unavailable');
  gl.getExtension('WEBGL_lose_context')?.loseContext();

  // 3Dmol 2.5.5 reads OffscreenCanvas as a bare global in initGL. WebKit
  // builds without that binding would throw before the library can choose
  // its own HTMLCanvasElement path. Only define the missing name for initGL.
  const absent = !Reflect.has(window, 'OffscreenCanvas');
  if (absent) Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, value: undefined });
  try {
    return api.createViewer(element, {
      backgroundAlpha: 0,
      backgroundColor: 'white',
      defaultcolors: api.rasmolElementColors
    });
  } finally {
    if (absent) Reflect.deleteProperty(window, 'OffscreenCanvas');
  }
}

// On WebKit builds without OffscreenCanvas, resizing a WebGL canvas can
// stop its pixels reaching the compositor. The WebGL buffer remains valid.
// Mirror that buffer after a resize without intercepting input or exports.
function supportCanvasResize(viewer: ThreeDMolViewer, element: HTMLElement) {
  if (typeof OffscreenCanvas === 'function') return;
  const source = element.querySelector('canvas');
  if (!source) return;
  const { width, height } = source;
  let copy: CanvasRenderingContext2D | null = null;
  viewer.setViewChangeCallback(() => {
    if (!source.isConnected || !source.width || !source.height) return;
    if (!copy) {
      if (source.width === width && source.height === height) return;
      const canvas = document.createElement('canvas');
      copy = canvas.getContext('2d');
      if (!copy) return;
      canvas.className = 'absolute inset-0 h-full w-full pointer-events-none';
      canvas.setAttribute('aria-hidden', 'true');
      element.appendChild(canvas);
    }
    if (copy.canvas.width !== source.width) copy.canvas.width = source.width;
    if (copy.canvas.height !== source.height) copy.canvas.height = source.height;
    copy.globalCompositeOperation = 'copy';
    copy.drawImage(source, 0, 0);
    source.style.opacity = '0';
  });
  return () => {
    viewer.setViewChangeCallback(null);
    copy?.canvas.remove();
    source.style.opacity = '';
  };
}

function setViewerBackground(viewerInstance: ThreeDMolViewer | null, value: string) {
  if (!viewerInstance) return;
  if (value === 'transparent') {
    if (viewerInstance.config) {
      viewerInstance.config.backgroundAlpha = 0;
      viewerInstance.config.backgroundColor = 0x000000;
    }
    viewerInstance.setBackgroundColor(0x000000, 0);
    return;
  }

  const color = value === 'black' ? 'black' : 'white';
  if (viewerInstance.config) {
    viewerInstance.config.backgroundAlpha = 1;
    viewerInstance.config.backgroundColor = color;
  }
  viewerInstance.setBackgroundColor(color, 1);
}

export const MoleculeViewer3D = forwardRef<MoleculeViewerHandle, Props>(function MoleculeViewer3D(
  { initialRepresentation = 'stick', onReady, children, showHeader = true, empty, loading },
  ref
) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<ThreeDMolViewer | null>(null);
  const model = useRef<ThreeDMolModel | null>(null);
  const onReadyRef = useRef(onReady);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [representation, setRepresentation] = useState<Representation>(initialRepresentation);
  const [background, setBackground] = useState('white');
  const [showHydrogens, setShowHydrogens] = useState(true);
  const [showAtomLabels, setShowAtomLabels] = useState(false);
  const [quantumOverlay, setQuantumOverlay] = useState<QuantumVisualOverlay | null>(null);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useLayoutEffect(() => {
    let mounted = true;
    let stopMirror: (() => void) | undefined;
    const element = container.current;
    load3dmolScript()
      .then(() => {
        if (!mounted || !element) return;
        const threeDMol = (window as { $3Dmol?: ThreeDMolApi }).$3Dmol;
        if (!threeDMol) throw new Error('Missing 3Dmol library');
        viewer.current = createStudioViewer(threeDMol, element);
        stopMirror = supportCanvasResize(viewer.current, element);
        setReady(true);
        setViewerBackground(viewer.current, 'white');
        setError(null);
        onReadyRef.current?.();
      })
      .catch(() => {
        if (!mounted) return;
        viewer.current = null;
        setError('The 3D viewer is unavailable. Check WebGL support and reload the page. Structure details and coordinate downloads remain available.');
        setReady(false);
      });

    return () => {
      mounted = false;
      stopMirror?.();
      const instance = viewer.current;
      viewer.current = null;
      model.current = null;
      // 3Dmol's clear() renders. Stop its observers and clear before the
      // route unmounts the canvas, while it still has a drawing buffer.
      instance?.divwatcher?.disconnect();
      instance?.intwatcher?.disconnect();
      if (element?.isConnected && element.clientWidth && element.clientHeight) {
        instance?.clear();
      }
    };
  }, []);

  const applyStyle = useCallback(() => {
    if (!viewer.current || !model.current) return;

    try {
      setViewerBackground(viewer.current, background);
      viewer.current.removeAllSurfaces?.();
      if (viewer.current.removeAllLabels) viewer.current.removeAllLabels();

      const baseSelector = showHydrogens ? {} : { not: { elem: 'H' } };
      const repStyle = getStyleForRepresentation(representation);

      viewer.current.setStyle({}, {});
      viewer.current.setStyle(baseSelector, repStyle);
      if (!showHydrogens) {
        viewer.current.setStyle({ elem: 'H' }, {});
      }

      if (showAtomLabels && model.current?.selectedAtoms) {
        const atoms = model.current.selectedAtoms({});
        atoms.forEach((atom) => {
          if (!showHydrogens && atom.elem === 'H') return;
          if (!viewer.current) return;
          viewer.current.addLabel(atom.elem, {
            position: { x: atom.x, y: atom.y, z: atom.z },
            backgroundColor: 'rgba(255,255,255,0.7)',
            fontColor: 'black',
            fontSize: 10,
            inFront: true,
            alignment: 'center'
          });
        });
      }

      if (quantumOverlay?.charges?.length && model.current?.selectedAtoms) {
        const strongestCharges = [...quantumOverlay.charges]
          .sort((first, second) => Math.abs(second.charge) - Math.abs(first.charge))
          .slice(0, 6);
        const chargeByIndex = new Map(strongestCharges.map((charge) => [charge.index, charge]));
        const atoms = model.current.selectedAtoms({});
        atoms.forEach((atom, atomOffset) => {
          const atomIndex = atom.serial || atom.index || atomOffset + 1;
          const charge = chargeByIndex.get(atomIndex);
          if (!charge || !viewer.current) return;
          viewer.current.addLabel(`${charge.element}${charge.index} ${formatCharge(charge.charge)}`, {
            position: { x: atom.x, y: atom.y, z: atom.z },
            backgroundColor: charge.charge >= 0 ? 'rgba(254,226,226,0.88)' : 'rgba(219,234,254,0.88)',
            fontColor: charge.charge >= 0 ? '#991b1b' : '#1d4ed8',
            fontSize: 11,
            inFront: true,
            alignment: 'center'
          });
        });
      }

      if (representation === 'cartoon') {
        viewer.current.setStyle({}, { cartoon: { color: 'spectrum' } });
      }

      if (representation === 'space-filling') {
        viewer.current.setStyle({}, { spheres: { scale: 1.0 }, stick: {} });
      }

      if (representation === 'surface') {
        viewer.current.setStyle({}, { cartoon: { color: 'spectrum' } });
        const threeDMol = (window as { $3Dmol?: ThreeDMolApi }).$3Dmol;
        if (!threeDMol?.SurfaceType) return;
        viewer.current.addSurface(threeDMol.SurfaceType.VDW, {
          opacity: 0.65
        });
      }

      viewer.current.zoomTo();
      viewer.current.render();
      setError(null);
    } catch {
      setError('Cannot render this structure with current style.');
      // defensive: keep interface stable even if 3dmol API differs by version
    }
  }, [background, quantumOverlay, representation, showHydrogens, showAtomLabels]);

  const loadModel = useCallback(
    async (modelData: string | null, format: StructureFormat = 'sdf') => {
      if (!ready || !viewer.current) return;
      if (!modelData) {
        viewer.current.clear();
        setError(null);
        setQuantumOverlay(null);
        return;
      }

      try {
        viewer.current.clear();
        setQuantumOverlay(null);
        const normalized = normalizeFormat(format);
        model.current = viewer.current.addModel(modelData, normalized);
        applyStyle();
      } catch {
        setError('Unable to parse the loaded structure.');
      }
    },
    [applyStyle, ready]
  );

  useImperativeHandle(
    ref,
    () => ({
      loadModel: async (modelData: string | null, format: StructureFormat = 'sdf') => {
        if (!ready) return;
        await loadModel(modelData, format);
      },
      exportPng: () => {
        if (!viewer.current) return null;
        if (container.current) {
          const canvas = container.current.querySelector('canvas');
          if (canvas) {
            canvas.style.backgroundColor = background === 'transparent' ? 'transparent' : background === 'black' ? 'black' : 'white';
          }
        }
        setViewerBackground(viewer.current, background);
        viewer.current.render();
        return viewer.current.pngURI();
      },
      resetView: () => {
        if (!viewer.current) return;
        try {
          viewer.current.zoomTo();
          viewer.current.render();
          setError(null);
        } catch {
          setError('Reset view failed on current renderer.');
        }
      },
      setStyleConfig: ({ representation: nextRepresentation, backgroundColor, showHydrogens: showHs, showAtomLabels: labels }) => {
        if (typeof nextRepresentation === 'string') {
          setRepresentation(nextRepresentation);
        }
        if (typeof backgroundColor === 'string') {
          setBackground(backgroundColor);
          setViewerBackground(viewer.current, backgroundColor);
        }
        if (typeof showHs === 'boolean') {
          setShowHydrogens(showHs);
        }
        if (typeof labels === 'boolean') {
          setShowAtomLabels(labels);
        }
        requestAnimationFrame(() => {
          applyStyle();
        });
      }
    }),
    [applyStyle, background, loadModel, ready]
  );

  useEffect(() => {
    if (!ready) return;
    applyStyle();
  }, [ready, representation, background, showHydrogens, showAtomLabels, quantumOverlay, applyStyle]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<QuantumVisualOverlay>).detail;
      setQuantumOverlay(detail);
    };
    window.addEventListener('chemvault:quantum-result-overlay', handler);
    return () => window.removeEventListener('chemvault:quantum-result-overlay', handler);
  }, []);

  useEffect(() => {
    if (!ready || !container.current || typeof ResizeObserver === 'undefined') return;

    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const element = container.current;
        if (!viewer.current || !element?.isConnected || !element.clientWidth || !element.clientHeight) return;
        try {
          viewer.current.resize?.();
          if (model.current) viewer.current.zoomTo();
          viewer.current.render();
        } catch {
          setError('3D viewer resize failed.');
        }
      });
    });

    observer.observe(container.current);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [ready]);

  return (
    <div className="studio-renderer flex min-h-0 flex-1 flex-col gap-3">
      {showHeader ? <h2 className="text-lg font-semibold">3D Viewer</h2> : null}
      <div className={`relative min-h-[240px] flex-1 overflow-hidden rounded-xl border border-slate-200 ${
        background === 'transparent'
          ? 'bg-[linear-gradient(45deg,#f8fafc_25%,transparent_25%),linear-gradient(-45deg,#f8fafc_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f8fafc_75%),linear-gradient(-45deg,transparent_75%,#f8fafc_75%)] bg-[length:24px_24px] bg-[position:0_0,0_12px,12px_-12px,-12px_0] bg-white'
          : background === 'black'
            ? 'bg-black'
            : 'bg-white'
      }`}>
        <div ref={container} className="absolute inset-0" role="img" aria-label={empty ? "Empty 3D viewer" : "3D molecular structure"} />
        {!ready && !error && <div className="studio-viewer-note" role="status">Preparing viewer…</div>}
        {ready && empty && !loading && !error && <div className="studio-viewer-note">Open a structure to see it here.</div>}
        {error ? (
          <div role="alert" className="absolute inset-x-2 top-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
            {error}
          </div>
        ) : null}
        {quantumOverlay ? (
          <div className="absolute right-3 top-3 max-w-[260px] rounded-xl border border-slate-200 bg-white/90 p-3 text-xs shadow-lg backdrop-blur">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-950">Quantum overlay</p>
                <p className="mt-1 truncate text-[11px] text-slate-500">{quantumOverlay.engineLabel || 'Engine'} / {quantumOverlay.method || 'method'}</p>
              </div>
              <button
                type="button"
                onClick={() => setQuantumOverlay(null)}
                className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            </div>
            {quantumOverlay.dipoleDebye ? (
              <p className="mt-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-700">
                Dipole {quantumOverlay.dipoleDebye.total.toFixed(4)} D ({formatCharge(quantumOverlay.dipoleDebye.x)}, {formatCharge(quantumOverlay.dipoleDebye.y)}, {formatCharge(quantumOverlay.dipoleDebye.z)})
              </p>
            ) : null}
            {quantumOverlay.charges?.length ? (
              <p className="mt-2 text-[11px] leading-4 text-slate-500">
                Strongest parsed atom charges are labeled directly on the structure.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className={empty || !ready ? 'studio-gestures invisible' : 'studio-gestures'}>Drag to rotate · Scroll or pinch to zoom</div>
      {children}
    </div>
  );
});

MoleculeViewer3D.displayName = 'MoleculeViewer3D';

function normalizeFormat(format: StructureFormat): string {
  // 3Dmol uses its SDF parser for both MOL and SDF. A "mol" parser does
  // not exist in the bundled version and would invoke format guessing.
  if (format === 'xyz') return 'xyz';
  if (format === 'pdb') return 'pdb';
  if (format === 'cif') return 'cif';
  return 'sdf';
}

// Parse the same first model as the viewer, before clearing the existing
// model or changing export data. The parser works even without WebGL.
export function checkUploadCoordinates(data: string, format: StructureFormat) {
  const key = normalizeFormat(format);
  const parse = (window as { $3Dmol?: ThreeDMolApi }).$3Dmol?.Parsers?.[key];
  if (!parse) {
    throw new Error('The local structure reader is unavailable. Your current structure is unchanged. Wait a moment and retry Load File.');
  }
  try {
    const atoms = parse(data, { assignBonds: false })[0];
    if (!atoms?.length || atoms.some(atom => !atom.elem || ![atom.x, atom.y, atom.z].every(Number.isFinite))) {
      throw new Error('Missing coordinates');
    }
    if (key === 'sdf') {
      // The viewer tolerates a missing terminator and silently skips broken
      // bond references. Reject a partial first record instead.
      const end = data.search(/^\$\$\$\$[ \t]*$/m);
      const record = end < 0 ? data : data.slice(0, end);
      const counts = record.split(/\r?\n|\r/, 4)[3];
      const declared = /V3000\s*$/.test(counts)
        ? Number(/^M  V30 COUNTS\s+\d+\s+(\d+)/m.exec(record)?.[1])
        : Number(counts.slice(3, 6));
      const actual = atoms.reduce((count, atom) => count + atom.bonds.length, 0) / 2;
      if (!/^M  END[ \t]*$/m.test(record) || actual !== declared) throw new Error('Incomplete record');
    }
  } catch {
    throw new Error(`Could not read the ${format.toUpperCase()} structure. The previous view and downloads are unchanged. Check the file format and coordinates, then choose a complete file.`);
  }
}

function getStyleForRepresentation(representation: Representation) {
  if (representation === 'ball-and-stick') {
    return {
      stick: { radius: 0.2 },
      sphere: { scale: 0.3, color: 'spectrum' }
    };
  }

  if (representation === 'stick') {
    return {
      stick: { radius: 0.15 }
    };
  }

  if (representation === 'sphere') {
    return {
      sphere: { scale: 0.28 }
    };
  }

  if (representation === 'line') {
    return {
      line: { hidden: false, dashed: false }
    };
  }

  if (representation === 'cartoon') {
    return {
      cartoon: { color: 'spectrum' }
    };
  }

  if (representation === 'surface') {
    return {};
  }

  return {
    sphere: { scale: 1.0 },
    stick: { radius: 0.2 }
  };
}

function formatCharge(value: number) {
  if (!Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(4)}`;
}
