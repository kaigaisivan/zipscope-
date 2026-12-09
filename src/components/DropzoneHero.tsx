import React, { useRef, useState } from "react";
import { FileArchive, FolderSearch, Layers, ShieldAlert, Upload } from "lucide-react";

interface DropzoneHeroProps {
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  isLoading: boolean;
  error: string | null;
}

export const DropzoneHero: React.FC<DropzoneHeroProps> = ({
  onFileSelected,
  onLoadSample,
  isLoading,
  error,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = "";
  };

  return (
    <main className="mx-auto max-w-[1160px] px-6 py-12 md:py-16">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <p className="text-sm font-medium text-blue-600">
            Local Archive Inspection · Architecture Review
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl [text-wrap:balance]">
            Inspect any project zip archive in seconds
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            Drop a compressed codebase to unpack its directory tree, audit dependencies and environment keys, search across source files, and generate an architecture review.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {isLoading ? "Unpacking archive..." : "Select .zip file"}
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={onLoadSample}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileArchive className="h-4 w-4" aria-hidden="true" />
              Try Sample Project
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-500">
            Files unpack locally in your browser · Vendor directories like node_modules and .git are skipped automatically
          </p>
        </div>

        <div className="lg:col-span-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => !isLoading && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !isLoading) {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            aria-label="Upload project zip archive"
            className={`flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed p-8 text-center transition-colors cursor-pointer ${
              isDragging
                ? "border-blue-600 bg-blue-50/70"
                : "border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              onChange={handleChange}
              className="hidden"
            />

            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
              <FileArchive className="h-6 w-6" aria-hidden="true" />
            </div>

            <h2 className="mt-4 text-base font-semibold text-slate-900">
              {isLoading ? "Reading archive structure..." : "Drop your project .zip here"}
            </h2>
            <p className="mt-1.5 max-w-sm text-sm text-slate-500">
              Supports TypeScript, JavaScript, Python, Go, Rust, HTML/CSS, JSON, Markdown, and image assets.
            </p>
            <span className="mt-5 text-xs font-medium text-blue-600">
              Click to browse files
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <strong className="font-semibold">Unable to open archive: </strong>
              {error}
            </div>
          )}
        </div>
      </div>

      <section
        id="capabilities"
        className="mt-16 border-t border-slate-200 pt-10"
      >
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <FolderSearch className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Interactive Tree & Search</h3>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Navigate nested folders, inspect line-numbered source files and images, and grep across every text file in the archive.
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <Layers className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Dependencies & Manifests</h3>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Automatically extracts runtime and dev packages, scripts, and environment variable keys from package.json, requirements.txt, Cargo.toml, and go.mod.
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldAlert className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Architecture & Code Review</h3>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Generate a structured breakdown of entry points, module responsibilities, risks, and exportable Markdown reports, plus ask targeted codebase questions.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
};
