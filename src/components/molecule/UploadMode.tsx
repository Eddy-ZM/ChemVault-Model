'use client';

import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import { WorkbenchImport } from './DataProcessingNotice';
import { FileFormat, inferFormatFromFilename } from '@/lib/chem/fileExport';

export type UploadPayload = {
  content: string;
  format: FileFormat;
  fileName: string;
  fileSize: number;
};

type Props = {
  onLoadFile: (payload: UploadPayload) => Promise<void>;
  loading?: boolean;
  error?: string | null;
};

const SUPPORTED_FORMATS = ['.mol', '.sdf', '.xyz', '.pdb', '.cif', '.smi', '.smiles', '.txt'];
const MAX_FILE_SIZE = 8 * 1024 * 1024;

export function UploadMode({ onLoadFile, loading, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const fileFormat = useMemo(() => (selectedFile ? inferFormatFromFilename(selectedFile.name) : null), [selectedFile]);

  const chooseFile = (file: File | null) => {
    setLocalError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setLocalError('File is too large. Choose a file up to 8 MiB.');
      return;
    }
    const extension = `.${file.name.split('.').pop()?.toLowerCase() || ''}`;
    if (!SUPPORTED_FORMATS.includes(extension)) {
      setSelectedFile(null);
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

  const loadFile = async () => {
    if (!selectedFile) {
      setLocalError('Choose a structure file before loading.');
      return;
    }
    let content: string;
    try {
      content = await selectedFile.text();
    } catch {
      setLocalError('This file could not be read. Choose it again or try another file.');
      return;
    }
    await onLoadFile({ content, format: inferFormatFromFilename(selectedFile.name), fileName: selectedFile.name, fileSize: selectedFile.size });
  };

  return (
    <section className="studio-form">
      <div className="max-w-3xl">
        <h2 className="studio-input-title">Open a structure file</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">MOL, SDF, XYZ, PDB and CIF coordinates open locally. SMI, SMILES and TXT send the first SMILES string online for 3D generation and properties.</p>
        <p className="mt-2 text-sm leading-6 text-slate-600">From Workbench, choose the MOL or SDF download. Restoring a .cvault backup? <WorkbenchImport />.</p>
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

        <aside className="studio-selection">
          <h3 className="text-sm font-semibold text-slate-800">Selected file</h3>
          {selectedFile ? (
            <div className="mt-2 space-y-1 text-sm text-slate-700" role="status">
              <p className="break-all font-semibold text-slate-950">{selectedFile.name}</p>
              <p>Size: {(selectedFile.size / 1024).toFixed(1)} KiB</p>
              <p>Format: {fileFormat?.toUpperCase()}</p>
              {fileFormat === 'smi' && (
                <p className="cv-callout">Load File sends the first word on the first non-empty line online. Only continue if you can share this structure.</p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Choose a file, then select Load File.</p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={loadFile}
              disabled={!selectedFile || loading}
              className="cv-btn cv-primary"
            >
              {loading ? 'Loading' : 'Load File'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                setLocalError(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              className="cv-btn"
              disabled={!selectedFile || loading}
            >
              Clear File
            </button>
          </div>
        </aside>
      </div>

      {localError || error ? (
        <p role="alert" className="cv-callout mt-4" data-state="error">{localError || error}</p>
      ) : null}
    </section>
  );
}
