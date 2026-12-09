import React, { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileMinus2,
  FilePlus2,
  FilePenLine,
  FolderSync,
  Wrench,
} from "lucide-react";
import type { AiAnalysisResult, ParsedProject, PatchOperation } from "../types/archive";
import { buildDeterministicHygienePatches, buildPatchedZipBlob, computeLineDiff } from "../utils/zipParser";

interface PatchPanelProps {
  project: ParsedProject;
  analysis: AiAnalysisResult;
  patches: PatchOperation[] | null;
  isGenerating: boolean;
  patchError: string | null;
  onGeneratePatches: () => void;
  onLoadPatchedArchive: (blob: Blob, filename: string) => Promise<void>;
}

function ActionLabel({ action }: { action: PatchOperation["action"] }) {
  if (action === "delete") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
        <FileMinus2 className="h-3.5 w-3.5" aria-hidden="true" />
        Delete
      </span>
    );
  }
  if (action === "create") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
        Create
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
      <FilePenLine className="h-3.5 w-3.5" aria-hidden="true" />
      Update
    </span>
  );
}

const PatchDiffViewer: React.FC<{ patch: PatchOperation }> = ({ patch }) => {
  const diffLines = useMemo(() => {
    if (patch.action === "delete") return [];
    const original = patch.originalContent ?? "";
    return computeLineDiff(original, patch.updatedContent);
  }, [patch]);

  if (patch.action === "delete") {
    return (
      <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        This file will be removed from the exported <span className="font-mono">.zip</span> archive.
      </div>
    );
  }

  return (
    <div className="mt-3 max-h-80 overflow-auto rounded-md border border-slate-800 bg-slate-950 font-mono text-xs leading-5 text-slate-100">
      <table className="w-full border-collapse">
        <tbody>
          {diffLines.map((line, idx) => {
            const rowClass =
              line.type === "add"
                ? "bg-emerald-950/60 text-emerald-200"
                : line.type === "remove"
                  ? "bg-red-950/60 text-red-200"
                  : "text-slate-300";
            const prefix = line.type === "add" ? "+" : line.type === "remove" ? "-" : " ";
            return (
              <tr key={idx} className={rowClass}>
                <td className="w-10 select-none border-r border-slate-800 px-2 text-right text-[11px] text-slate-500 tabular-nums">
                  {line.oldLine ?? ""}
                </td>
                <td className="w-10 select-none border-r border-slate-800 px-2 text-right text-[11px] text-slate-500 tabular-nums">
                  {line.newLine ?? ""}
                </td>
                <td className="w-5 select-none px-2 text-center font-semibold">
                  {prefix}
                </td>
                <td className="whitespace-pre pr-4">{line.text || " "}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export const PatchPanel: React.FC<PatchPanelProps> = ({
  project,
  analysis,
  patches,
  isGenerating,
  patchError,
  onGeneratePatches,
  onLoadPatchedArchive,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [expandedDiffs, setExpandedDiffs] = useState<Set<string>>(new Set());
  const [isBuildingZip, setIsBuildingZip] = useState(false);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);

  React.useEffect(() => {
    setSelectedIds(null);
    setExpandedDiffs(new Set());
    setDownloadedName(null);
  }, [patches]);

  const hygienePreviewCount = useMemo(
    () => buildDeterministicHygienePatches(project).length,
    [project]
  );

  // Default all patches selected whenever a new patch batch arrives
  const activeSelectedIds = useMemo(() => {
    if (!patches) return new Set<string>();
    if (selectedIds) return selectedIds;
    return new Set(patches.map((p) => p.id));
  }, [patches, selectedIds]);

  const selectedPatches = useMemo(
    () => (patches || []).filter((p) => activeSelectedIds.has(p.id)),
    [patches, activeSelectedIds]
  );

  const togglePatch = (id: string) => {
    const next = new Set(activeSelectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const toggleDiff = (id: string) => {
    setExpandedDiffs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleGenerate = () => {
    setSelectedIds(null);
    setDownloadedName(null);
    onGeneratePatches();
  };

  const handleDownloadPatchedZip = async () => {
    if (selectedPatches.length === 0 || isBuildingZip) return;
    setIsBuildingZip(true);
    try {
      const { blob, filename } = await buildPatchedZipBlob(project, selectedPatches);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setDownloadedName(filename);
    } finally {
      setIsBuildingZip(false);
    }
  };

  const handleInspectPatchedZip = async () => {
    if (selectedPatches.length === 0 || isBuildingZip) return;
    setIsBuildingZip(true);
    try {
      const { blob, filename } = await buildPatchedZipBlob(project, selectedPatches);
      await onLoadPatchedArchive(blob, filename);
    } finally {
      setIsBuildingZip(false);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Auto-Patch & Download Fixed Archive
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Automatically remediate findings from {analysis.findings.length} review items
            {hygienePreviewCount > 0
              ? ` plus ${hygienePreviewCount} repository hygiene fixes`
              : ""}
            , inspect line diffs, and export a patched `.zip`.
          </p>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleGenerate}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
          {isGenerating ? "Generating patches..." : patches ? "Regenerate Patches" : "Generate Auto-Patches"}
        </button>
      </div>

      {patchError && (
        <div role="alert" className="mx-5 mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <strong className="font-semibold">Patch generation error: </strong>
          {patchError}
        </div>
      )}

      {isGenerating && !patches && (
        <div className="space-y-3 p-5">
          <div className="h-4 w-56 animate-pulse rounded bg-slate-200" />
          <div className="h-16 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-16 w-full animate-pulse rounded bg-slate-100" />
        </div>
      )}

      {!patches && !isGenerating && !patchError && (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-slate-600">
            Click <strong className="font-semibold text-slate-900">Generate Auto-Patches</strong> to prepare concrete fixes for the findings above and package a clean `.zip` archive.
          </p>
        </div>
      )}

      {patches && (
        <div>
          {patches.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-500">
              No automated file changes were required for the current findings.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
                <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
                  <span>
                    <strong className="font-semibold text-slate-900">{selectedPatches.length}</strong> of{" "}
                    {patches.length} patches selected
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        selectedPatches.length === patches.length
                          ? new Set()
                          : new Set(patches.map((p) => p.id))
                      )
                    }
                    className="font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    {selectedPatches.length === patches.length ? "Deselect all" : "Select all"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={selectedPatches.length === 0 || isBuildingZip}
                    onClick={handleInspectPatchedZip}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderSync className="h-3.5 w-3.5" aria-hidden="true" />
                    Load Patched Zip in Workspace
                  </button>
                  <button
                    type="button"
                    disabled={selectedPatches.length === 0 || isBuildingZip}
                    onClick={handleDownloadPatchedZip}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {downloadedName ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Downloaded {downloadedName}
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {isBuildingZip ? "Packaging..." : "Download Patched .zip"}
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {patches.map((patch) => {
                  const isChecked = activeSelectedIds.has(patch.id);
                  const isDiffOpen = expandedDiffs.has(patch.id);
                  return (
                    <div key={patch.id} className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => togglePatch(patch.id)}
                          aria-label={`Apply patch for ${patch.path}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <ActionLabel action={patch.action} />
                              <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                              <span className="font-mono text-xs font-semibold text-slate-900 break-all">
                                {patch.path}
                              </span>
                              <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                              <span className="text-xs text-slate-500">{patch.severity}</span>
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleDiff(patch.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isDiffOpen ? (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {isDiffOpen ? "Hide Diff" : "View Diff"}
                            </button>
                          </div>

                          <div className="mt-1 text-xs font-medium text-slate-800">
                            {patch.findingTitle}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                            {patch.summary}
                          </p>

                          {isDiffOpen && <PatchDiffViewer patch={patch} />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
