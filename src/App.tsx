import React, { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { AnalysisView } from "./components/AnalysisView";
import { DependenciesView } from "./components/DependenciesView";
import { DropzoneHero } from "./components/DropzoneHero";
import { ExplorerView } from "./components/ExplorerView";
import { FileTreeSidebar } from "./components/FileTreeSidebar";
import { OverviewView } from "./components/OverviewView";
import type { AiAnalysisResult, AskMessage, ParsedProject, PatchOperation, WorkspaceTab, ZipFileEntry } from "./types/archive";
import {
  buildDeterministicHygienePatches,
  buildPatchRequestPayload,
  buildProjectDigest,
  createSampleProjectZip,
  parseZipArchive,
} from "./utils/zipParser";

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [project, setProject] = useState<ParsedProject | null>(null);
  const [isUnpacking, setIsUnpacking] = useState(false);
  const [unpackError, setUnpackError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [selectedFile, setSelectedFile] = useState<ZipFileEntry | null>(null);
  const [focusedAskFile, setFocusedAskFile] = useState<ZipFileEntry | null>(null);

  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [askMessages, setAskMessages] = useState<AskMessage[]>([]);

  const [patches, setPatches] = useState<PatchOperation[] | null>(null);
  const [isPatching, setIsPatching] = useState(false);
  const [patchError, setPatchError] = useState<string | null>(null);

  const analyzeAbortRef = useRef<AbortController | null>(null);
  const patchAbortRef = useRef<AbortController | null>(null);

  // Cleanup object URLs created for image previews
  useEffect(() => {
    return () => {
      if (project) {
        for (const f of project.files) {
          if (f.blobUrl) URL.revokeObjectURL(f.blobUrl);
        }
      }
    };
  }, [project]);

  const loadArchive = async (fileOrBlob: File | Blob, filename: string) => {
    analyzeAbortRef.current?.abort();
    patchAbortRef.current?.abort();
    setIsAnalyzing(false);
    setIsPatching(false);
    setIsUnpacking(true);
    setUnpackError(null);
    try {
      const parsed = await parseZipArchive(fileOrBlob, filename);
      if (parsed.totalFiles === 0) {
        throw new Error("The archive contains no inspectable files.");
      }

      setProject(parsed);
      setSelectedFile(parsed.entryPoints[0] || parsed.files[0] || null);
      setFocusedAskFile(null);
      setAnalysis(null);
      setAnalysisError(null);
      setAskMessages([]);
      setPatches(null);
      setPatchError(null);
      setActiveTab("overview");
    } catch (err) {
      setUnpackError(
        err instanceof Error ? err.message : "Could not read zip file. Make sure it is a valid .zip archive."
      );
    } finally {
      setIsUnpacking(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      loadArchive(file, file.name);
    }
    e.target.value = "";
  };

  const handleLoadSample = async () => {
    const { blob, filename } = await createSampleProjectZip();
    await loadArchive(blob, filename);
  };

  const postJsonWithRetry = async <T,>(
    url: string,
    payload: unknown,
    signal: AbortSignal
  ): Promise<T> => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      });

      const rawText = await res.text();
      let parsed: (T & { error?: string }) | null = null;
      let parseFailed = false;
      try {
        parsed = JSON.parse(rawText) as T & { error?: string };
      } catch {
        parseFailed = true;
      }

      if (parseFailed || !parsed) {
        // Retry once if proxy/dev server briefly returned HTML or empty body
        if (attempt === 1 && (res.status >= 500 || !rawText.trim() || rawText.trim().startsWith("<"))) {
          await new Promise((resolve) => setTimeout(resolve, 750));
          continue;
        }
        const contentType = res.headers.get("content-type") || "unknown";
        const snippet = rawText.trim().slice(0, 80);
        throw new Error(
          res.ok
            ? `Unexpected non-JSON response (${contentType}): ${snippet || "empty body"}`
            : `Server returned HTTP ${res.status} (${contentType}). Please retry.`
        );
      }

      if (!res.ok) {
        throw new Error(parsed.error || `Request failed (HTTP ${res.status}).`);
      }
      return parsed;
    }
    throw new Error("Request failed after retry.");
  };

  const handleRunAnalysis = async () => {
    if (!project || isAnalyzing) return;
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const digest = buildProjectDigest(project);
      const data = await postJsonWithRetry<{ analysis?: AiAnalysisResult }>(
        "/api/analyze",
        digest,
        controller.signal
      );

      if (!data.analysis) {
        throw new Error("Analysis response was missing structured output.");
      }
      setAnalysis(data.analysis);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setAnalysisError(err instanceof Error ? err.message : "Failed to analyze project.");
    } finally {
      if (analyzeAbortRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleGeneratePatches = async () => {
    if (!project || !analysis || isPatching) return;
    patchAbortRef.current?.abort();
    const controller = new AbortController();
    patchAbortRef.current = controller;

    setIsPatching(true);
    setPatchError(null);

    try {
      const hygienePatches = buildDeterministicHygienePatches(project);
      const payload = buildPatchRequestPayload(project, analysis);

      let aiPatches: PatchOperation[] = [];
      if (payload.hasTargetFiles && payload.findings.length > 0) {
        const data = await postJsonWithRetry<{
          patches?: Array<{
            action: "update" | "create" | "delete";
            path: string;
            findingTitle: string;
            severity: "High" | "Medium" | "Low" | "Note";
            summary: string;
            updatedContent: string;
          }>;
        }>("/api/patch", payload, controller.signal);

        const resolveProjectFile = (rawPath: string): ZipFileEntry | undefined => {
          const normalized = rawPath.replace(/^\.?\//, "").toLowerCase();
          return (
            project.files.find((f) => f.path.toLowerCase() === normalized) ||
            project.files.find((f) => f.path.toLowerCase().endsWith(`/${normalized}`))
          );
        };

        aiPatches = (data.patches || [])
          .filter((p) => {
            const existing = resolveProjectFile(p.path);
            if (p.action === "update" && existing?.content === p.updatedContent) return false;
            if ((p.action === "update" || p.action === "create") && !p.updatedContent?.trim()) return false;
            return true;
          })
          .map((p, idx) => {
            const existing = resolveProjectFile(p.path);
            const resolvedPath = existing?.path || p.path.replace(/^\.?\//, "");
            return {
              id: `ai-patch-${idx}-${resolvedPath}`,
              action: p.action,
              path: resolvedPath,
              findingTitle: p.findingTitle,
              severity: p.severity,
              summary: p.summary,
              originalContent: existing?.content ?? null,
              updatedContent: p.updatedContent,
            };
          });
      }

      // Merge hygiene patches first, then AI patches for non-conflicting paths
      const mergedMap = new Map<string, PatchOperation>();
      for (const hp of hygienePatches) {
        mergedMap.set(hp.path.toLowerCase(), hp);
      }
      for (const ap of aiPatches) {
        if (!mergedMap.has(ap.path.toLowerCase())) {
          mergedMap.set(ap.path.toLowerCase(), ap);
        }
      }

      setPatches(Array.from(mergedMap.values()));
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setPatchError(err instanceof Error ? err.message : "Failed to generate automated patches.");
    } finally {
      if (patchAbortRef.current === controller) {
        setIsPatching(false);
      }
    }
  };

  const handleSelectFileFromSidebar = (file: ZipFileEntry) => {
    setSelectedFile(file);
    setActiveTab("explorer");
  };

  const handleOpenFileByPath = (targetPath: string) => {
    if (!project) return;
    const normalized = targetPath.replace(/^\.?\//, "").toLowerCase();
    const exact =
      project.files.find((f) => f.path.toLowerCase() === normalized) ||
      project.files.find((f) => f.path.toLowerCase().endsWith(`/${normalized}`)) ||
      project.files.find((f) => f.name.toLowerCase() === normalized);
    if (exact) {
      setSelectedFile(exact);
      setActiveTab("explorer");
    }
  };

  const handleAskAboutFile = (file: ZipFileEntry) => {
    setFocusedAskFile(file);
    setActiveTab("analysis");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        onChange={handleFileInput}
        className="hidden"
      />

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => {
            if (project) setActiveTab("overview");
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          ZipScope
        </button>

        {/* Zone 2: 4 concise single-line nav links */}
        {project ? (
          <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "explorer", label: "Explorer" },
                { id: "dependencies", label: "Dependencies" },
                { id: "analysis", label: "Analysis" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? "border-b-2 border-blue-600 text-slate-900"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        ) : (
          <nav aria-label="Landing links" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <button
              type="button"
              onClick={handleLoadSample}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sample Project
            </button>
          </nav>
        )}

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={isUnpacking}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {project ? "Open New Zip" : "Upload Zip"}
          </button>
        </div>
      </header>

      {/* Mobile tab strip when project is loaded */}
      {project && (
        <div className="flex border-b border-slate-200 bg-white px-4 md:hidden overflow-x-auto">
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "explorer", label: "Explorer" },
              { id: "dependencies", label: "Dependencies" },
              { id: "analysis", label: "Analysis" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? "border-b-2 border-blue-600 text-slate-900"
                  : "text-slate-600"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {!project ? (
        <DropzoneHero
          onFileSelected={(file) => loadArchive(file, file.name)}
          onLoadSample={handleLoadSample}
          isLoading={isUnpacking}
          error={unpackError}
        />
      ) : (
        <div key={`${project.archiveName}-${project.parsedAt}`} className="flex flex-1 flex-col lg:flex-row">
          <FileTreeSidebar
            project={project}
            selectedPath={selectedFile?.path || null}
            onSelectFile={handleSelectFileFromSidebar}
          />

          <main className="flex-1 min-w-0 p-6 lg:p-8">
            <div className="mx-auto max-w-[1120px]">
              {activeTab === "overview" && (
                <OverviewView
                  project={project}
                  analysis={analysis}
                  onOpenFile={handleSelectFileFromSidebar}
                  onGoToAnalysis={() => {
                    setActiveTab("analysis");
                    if (!analysis && !isAnalyzing) {
                      handleRunAnalysis();
                    }
                  }}
                />
              )}

              {activeTab === "explorer" && (
                <ExplorerView
                  project={project}
                  selectedFile={selectedFile}
                  onSelectFile={setSelectedFile}
                  onAskAboutFile={handleAskAboutFile}
                />
              )}

              {activeTab === "dependencies" && (
                <DependenciesView project={project} />
              )}

              {activeTab === "analysis" && (
                <AnalysisView
                  project={project}
                  analysis={analysis}
                  isAnalyzing={isAnalyzing}
                  analysisError={analysisError}
                  onRunAnalysis={handleRunAnalysis}
                  onOpenFileByPath={handleOpenFileByPath}
                  focusedFile={focusedAskFile}
                  onClearFocusedFile={() => setFocusedAskFile(null)}
                  messages={askMessages}
                  onAppendMessages={(newMsgs) =>
                    setAskMessages((prev) => [...prev, ...newMsgs])
                  }
                  patches={patches}
                  isPatching={isPatching}
                  patchError={patchError}
                  onGeneratePatches={handleGeneratePatches}
                  onLoadPatchedArchive={loadArchive}
                />
              )}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
