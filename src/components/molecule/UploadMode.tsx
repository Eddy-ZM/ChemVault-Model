'use client';

import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { WorkbenchImport } from './DataProcessingNotice';
import { FileFormat, inferFormatFromFilename } from '@/lib/chem/fileExport';

export type UploadPayload = {
  content: string;
  format: FileFormat;
  fileName: string;
  fileSize: number;
  local?: boolean;
};

type Props = {
  onLoadFile: (payload: UploadPayload) => Promise<void>;
  onSelectionChange: () => void;
  loading?: boolean;
  error?: string | null;
};

const SUPPORTED_FORMATS = ['.mol', '.sdf', '.xyz', '.pdb', '.cif', '.smi', '.smiles', '.txt'];
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export function UploadMode({ onLoadFile, onSelectionChange, loading, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const selection = useRef<HTMLElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const busy = loading || reading;

  const fileFormat = useMemo(() => (selectedFile ? inferFormatFromFilename(selectedFile.name) : null), [selectedFile]);

  useEffect(() => {
    const target = alertRef.current;
    if (!target || !target.getClientRects().length) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }, [error, localError]);

  useEffect(() => {
    if (selectedFile) selection.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedFile]);

  const chooseFile = (file: File | null) => {
    if (!file || busy) return;
    if (error) setSelectedFile(null);
    onSelectionChange();
    setLocalError(null);
    if (file.size > MAX_FILE_SIZE) {
      setLocalError('File is too large. Choose a file up to 8 MiB.');
      return;
    }
    const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`;
    if (!SUPPORTED_FORMATS.includes(extension)) {
      setLocalError(extension === '.cvault'
        ? 'A .cvault backup belongs in Workbench. Choose MOL or SDF to open only the structure here.'
        : 'Unsupported file format. Choose a listed format or export a compatible structure.');
      return;
    }
    setSelectedFile(file);
  };

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFile(event.target.files?.[0] ?? null);
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files?.[0] ?? null);
  };

  const loadFile = async (local = false) => {
    if (busy || localError) return;
    if (!selectedFile) {
      setLocalError('Choose a structure file before loading.');
      return;
    }
    setReading(true);
    let content: string;
    try {
      content = await selectedFile.text();
    } catch {
      setLocalError('This file could not be read. Choose it again or try another file.');
      return;
    } finally {
      setReading(false);
    }
    await onLoadFile({ content, format: inferFormatFromFilename(selectedFile.name), fileName: selectedFile.name, fileSize: selectedFile.size, local });
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Open a structure file</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">Open coordinates on this device. For SMI, SMILES or TXT files, build locally or choose online generation.</p>
      </div>

      <div className="studio-import">
        <div
          onDrop={onDrop}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          className={`studio-dropzone ${
            dragging ? 'border-sky-500 bg-sky-50' : 'border-slate-300 bg-slate-50'
          }`}
        >
          <p className="text-base font-semibold text-slate-950">Drop a file here or choose one</p>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">{SUPPORTED_FORMATS.join(', ')} · Up to 8 MiB</p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="cv-btn mt-4"
          >
            Choose File
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={SUPPORTED_FORMATS.join(',')}
            onChange={onFileInput}
            aria-label="Structure file"
            hidden
          />
        </div>

        {localError || error ? (
          <div ref={alertRef} role="alert" tabIndex={-1} className="cv-callout mt-4" data-state="error">
            <p>{localError || error} {selectedFile && localError?.includes('.cvault') && <WorkbenchImport />}</p>
            {localError && selectedFile && (
              <button type="button" className="cv-btn mt-2" onClick={() => setLocalError(null)}>
                Keep previous selection
              </button>
            )}
          </div>
        ) : null}
        <aside className="studio-selection" ref={selection}>
          <h3 className="text-sm font-semibold text-slate-800">Selected file</h3>
          {selectedFile ? (
            <div className="mt-2 space-y-1 text-sm text-slate-700" role="status">
              <p className="break-all font-semibold text-slate-950">{selectedFile.name}</p>
              <p>Size: {selectedFile.size < 1024 ? `${selectedFile.size} bytes` : `${(selectedFile.size / 1024).toFixed(1)} KiB`}</p>
              <p>Format: {fileFormat?.toUpperCase()}</p>
              {fileFormat === 'smi' && (
                <p className="cv-callout">Build locally keeps the structure on this device. Load File sends the first SMILES string online for 3D generation and properties.</p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Choose a MOL or SDF from Workbench, then select Load File. Restoring a .cvault backup? <WorkbenchImport />.</p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {fileFormat === 'smi' && (
              <button type="button" className="cv-btn cv-primary" disabled={busy || !!localError} onClick={() => loadFile(true)}>
                Build locally
              </button>
            )}
            <button
              type="button"
              onClick={() => loadFile()}
              disabled={!selectedFile || busy || !!localError}
              className={fileFormat === 'smi' ? 'cv-btn' : 'cv-btn cv-primary'}
            >
              {busy ? 'Loading' : 'Load File'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                setLocalError(null);
                onSelectionChange();
                if (inputRef.current) inputRef.current.value = '';
              }}
              className="cv-btn"
              disabled={!selectedFile || busy}
            >
              Clear File
            </button>
          </div>
        </aside>
      </div>

    </section>
  );
}
