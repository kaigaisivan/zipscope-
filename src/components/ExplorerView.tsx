import React, { useMemo, useState } from "react";
import { Check, Copy, FileText, Search, Sparkles, X } from "lucide-react";
import type { ParsedProject, ZipFileEntry } from "../types/archive";
import { formatBytes } from "../utils/zipParser";

interface ExplorerViewProps {
  project: ParsedProject;
  selectedFile: ZipFileEntry | null;
  onSelectFile: (file: ZipFileEntry) => void;
  onAskAboutFile: (file: ZipFileEntry) => void;
}

interface SearchMatch {
  file: ZipFileEntry;
  lineNumber: number;
  lineText: string;
}

export const ExplorerView: React.FC<ExplorerViewProps> = ({
  project,
  selectedFile,
  onSelectFile,
  onAskAboutFile,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [copied, setCopied] = useState(false);

  const searchMatches = useMemo<SearchMatch[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: SearchMatch[] = [];

    for (const file of project.files) {
      if (!file.content || file.language === "Lockfile") continue;
      const lines = file.content.split(/\r\n|\r|\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          results.push({
            file,
            lineNumber: i + 1,
            lineText: lines[i].trim().slice(0, 140),
          });
          if (results.length >= 60) return results;
        }
      }
    }
    return results;
  }, [project.files, searchTerm]);

  const handleCopy = async () => {
    if (!selectedFile?.content) return;
    await navigator.clipboard.writeText(selectedFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const lines = useMemo(() => {
    if (!selectedFile?.content) return [];
    return selectedFile.content.split(/\r\n|\r|\n/);
  }, [selectedFile]);

  return (
    <div className="space-y-5">
      {/* Global code search bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search text across all source files (min 2 characters)..."
              aria-label="Search across all source files"
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear global search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {searchTerm.trim().length >= 2 && (
            <span className="shrink-0 text-xs font-medium text-slate-500 tabular-nums">
              {searchMatches.length === 60
                ? "Showing first 60 matches"
                : `${searchMatches.length} ${searchMatches.length === 1 ? "match" : "matches"}`}
            </span>
          )}
        </div>

        {searchTerm.trim().length >= 2 && (
          <div className="mt-3 max-h-60 overflow-y-auto border-t border-slate-100 pt-2">
            {searchMatches.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {searchMatches.map((match, idx) => (
                  <button
                    key={`${match.file.path}:${match.lineNumber}:${idx}`}
                    type="button"
                    onClick={() => onSelectFile(match.file)}
                    className="flex w-full items-baseline justify-between gap-4 px-2 py-1.5 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="min-w-0 truncate font-mono text-xs text-slate-700">
                      <span className="font-semibold text-blue-600">{match.file.path}</span>
                      <span className="text-slate-400">:{match.lineNumber}</span>
                      <span className="ml-3 text-slate-600">{match.lineText}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-3 text-center text-xs text-slate-500">
                No occurrences of &ldquo;{searchTerm.trim()}&rdquo; found in readable source files.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Selected File Viewer */}
      {selectedFile ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-sm font-semibold text-slate-900">
                {selectedFile.path}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                <span>{selectedFile.language}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(selectedFile.size)}</span>
                {selectedFile.lines > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selectedFile.lines.toLocaleString()} lines</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {selectedFile.content !== null && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              )}
              {selectedFile.isText && (
                <button
                  type="button"
                  onClick={() => onAskAboutFile(selectedFile)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask AI About File
                </button>
              )}
            </div>
          </div>

          {selectedFile.isImage && selectedFile.blobUrl ? (
            <div className="flex min-h-[320px] items-center justify-center bg-slate-50 p-8">
              <img
                src={selectedFile.blobUrl}
                alt={selectedFile.name}
                referrerPolicy="no-referrer"
                className="max-h-[480px] max-w-full rounded border border-slate-200 bg-white object-contain p-2"
              />
            </div>
          ) : selectedFile.content !== null ? (
            <div className="max-h-[640px] overflow-auto bg-slate-950 text-slate-100">
              <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i} className="hover:bg-slate-900/70">
                      <td className="w-12 select-none border-r border-slate-800 px-3 text-right text-xs text-slate-500 tabular-nums align-top">
                        {i + 1}
                      </td>
                      <td className="whitespace-pre px-4 text-slate-100">
                        {line || " "}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <FileText className="h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                Preview unavailable for this file
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {selectedFile.isText
                  ? "This text file exceeds the 750 KB inline preview limit."
                  : `Binary asset (${selectedFile.mimeType}) · ${formatBytes(selectedFile.size)}`}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-20 text-center">
          <FileText className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Select a file from the tree
          </h2>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Choose any file in the left sidebar or search across the codebase above to inspect its contents.
          </p>
        </div>
      )}
    </div>
  );
};
