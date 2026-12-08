import { useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, Trash2 } from 'lucide-react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_REPORT,
} from '@findora/shared';

export interface StagedImagePreview {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
  progress: number;
}

interface ImageUploadDropzoneProps {
  images: StagedImagePreview[];
  onChange: (next: StagedImagePreview[], addedFiles?: Array<{ id: string; file: File }>) => void;
  maxImages?: number;
  label?: string;
}

export function ImageUploadDropzone({
  images,
  onChange,
  maxImages = MAX_IMAGES_PER_REPORT,
  label = 'Upload Item Photographs',
}: ImageUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);

    const incoming = Array.from(fileList);
    if (images.length + incoming.length > maxImages) {
      setUploadError(`Maximum ${maxImages} photographs allowed per report.`);
      return;
    }

    const accepted: StagedImagePreview[] = [];
    const addedFiles: Array<{ id: string; file: File }> = [];
    for (const file of incoming) {
      if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
        setUploadError(
          `Rejected "${file.name}": only JPEG, PNG, and WebP images are permitted.`,
        );
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setUploadError(
          `Rejected "${file.name}": file exceeds the 5 MB upload limit (${(
            file.size /
            (1024 * 1024)
          ).toFixed(1)} MB).`,
        );
        return;
      }
      const previewUrl =
        typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
      const id = `STAGE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      accepted.push({
        id,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        previewUrl,
        progress: 100,
      });
      addedFiles.push({ id, file });
    }

    onChange([...images, ...accepted], addedFiles);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const removeImage = (id: string) => {
    const target = images.find((i) => i.id === id);
    if (target?.previewUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(target.previewUrl);
    }
    onChange(images.filter((i) => i.id !== id));
    setUploadError(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-200">{label}</span>
        <span className="font-mono-tabular text-[11px] text-slate-400">
          {images.length} / {maxImages} · JPEG/PNG/WebP · Max 5 MB each
        </span>
      </div>

      <div className="rounded-xl border border-dashed border-slate-700 bg-[#090E1A] p-4 text-center transition hover:border-cyan-400/50">
        <input
          ref={inputRef}
          id="report-image-upload"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label={label}
          onChange={(e) => handleFiles(e.target.files)}
          className="sr-only"
        />
        <div className="mx-auto flex max-w-sm flex-col items-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-[#0D1322] text-cyan-300">
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-xs font-medium text-slate-200">
            Select photos for visual matching &amp; color extraction
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Client-side MIME &amp; size validation active. EXIF stripping &amp; private signed storage run server-side in Phase 3.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-3 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-3.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
          >
            Choose Image File(s)
          </button>
        </div>
      </div>

      {uploadError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      ) : null}

      {images.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {images.map((img) => (
            <div
              key={img.id}
              className="flex items-center gap-3 rounded-lg border border-slate-800 bg-[#090E1A] p-2.5"
            >
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-slate-800 bg-[#070B14]">
                {img.previewUrl ? (
                  <img
                    src={img.previewUrl}
                    alt={`Staged upload ${img.fileName}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono-tabular text-[10px] text-slate-500">
                    IMG
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-200">{img.fileName}</p>
                <p className="font-mono-tabular text-[10px] text-slate-400">
                  {(img.sizeBytes / 1024).toFixed(0)} KB · Staged ({img.progress}%)
                </p>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full w-full rounded-full bg-emerald-400" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeImage(img.id)}
                aria-label={`Remove ${img.fileName}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-800 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
