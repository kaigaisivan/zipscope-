import React, { useState } from "react";
import { AlertCircle, AlertTriangle, ArrowUpRight, Info, RefreshCw, Send, Sparkles, X } from "lucide-react";
import type { AiAnalysisResult, AiFinding, AskMessage, ParsedProject, PatchOperation, ZipFileEntry } from "../types/archive";
import { buildProjectDigest } from "../utils/zipParser";
import { PatchPanel } from "./PatchPanel";

interface AnalysisViewProps {
  project: ParsedProject;
  analysis: AiAnalysisResult | null;
  isAnalyzing: boolean;
  analysisError: string | null;
  onRunAnalysis: () => void;
  onOpenFileByPath: (path: string) => void;
  focusedFile: ZipFileEntry | null;
  onClearFocusedFile: () => void;
  messages: AskMessage[];
  onAppendMessages: (msgs: AskMessage[]) => void;
  patches: PatchOperation[] | null;
  isPatching: boolean;
  patchError: string | null;
  onGeneratePatches: () => void;
  onLoadPatchedArchive: (blob: Blob, filename: string) => Promise<void>;
}

const STARTER_QUESTIONS = [
  "How do I install dependencies and run this project locally?",
  "Trace the main entry point and primary data flow.",
  "Are there any security risks, missing validations, or fragile areas?",
];

function SeverityIndicator({ severity }: { severity: AiFinding["severity"] }) {
  if (severity === "High") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        High Severity
      </span>
    );
  }
  if (severity === "Medium") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Medium Severity
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
      {severity === "Low" ? "Low Severity" : "Observation"}
    </span>
  );
}

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  project,
  analysis,
  isAnalyzing,
  analysisError,
  onRunAnalysis,
  onOpenFileByPath,
  focusedFile,
  onClearFocusedFile,
  messages,
  onAppendMessages,
  patches,
  isPatching,
  patchError,
  onGeneratePatches,
  onLoadPatchedArchive,
}) => {
  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const handleAsk = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isAsking) return;

    const userMessage: AskMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: trimmed,
      focusedPath: focusedFile?.path,
    };

    onAppendMessages([userMessage]);
    setQuestion("");
    setAskError(null);
    setIsAsking(true);

    try {
      const digest = buildProjectDigest(project);
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archiveName: digest.archiveName,
          fileTreeSummary: digest.fileTreeSummary,
          manifestFiles: digest.manifestFiles,
          keySourceFiles: digest.keySourceFiles,
          focusedFile: focusedFile?.content
            ? {
                path: focusedFile.path,
                size: focusedFile.size,
                lines: focusedFile.lines,
                content: focusedFile.content.slice(0, 14000),
              }
            : null,
          question: trimmed,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const rawText = await res.text();
      let data: { answer?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { answer?: string; error?: string };
      } catch {
        throw new Error(
          res.ok
            ? "Received an unexpected response format from the analysis server."
            : `Question request failed (HTTP ${res.status}). Please retry.`
        );
      }

      if (!res.ok) {
        throw new Error(data.error || `Unable to complete codebase question (HTTP ${res.status}).`);
      }

      onAppendMessages([
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          text: data.answer || "No response generated.",
        },
      ]);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "Failed to reach analysis server.");
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Architecture & Code Review
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Deep inspection of entry points, dependencies, architecture, and potential risks for {project.archiveName}.
          </p>
        </div>

        <button
          type="button"
          disabled={isAnalyzing}
          onClick={onRunAnalysis}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {analysis ? (
            <RefreshCw className={`h-3.5 w-3.5 ${isAnalyzing ? "animate-spin" : ""}`} aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {isAnalyzing ? "Analyzing archive..." : analysis ? "Re-run Analysis" : "Run AI Analysis"}
        </button>
      </div>

      {analysisError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <div className="font-semibold">Analysis Error</div>
          <p className="mt-1">{analysisError}</p>
        </div>
      )}

      {/* Loading skeleton */}
      {isAnalyzing && !analysis && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
          <div className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-2">
            <div className="h-28 animate-pulse rounded bg-slate-100" />
            <div className="h-28 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      )}

      {/* Empty state before first run */}
      {!analysis && !isAnalyzing && !analysisError && (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-14 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-blue-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Ready to review this codebase
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Run an automated architecture review to summarize the project purpose, inspect module boundaries, and surface security or configuration issues.
          </p>
          <button
            type="button"
            onClick={onRunAnalysis}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Generate Architecture Review
          </button>
        </div>
      )}

      {/* Populated Structured Analysis */}
      {analysis && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="text-xs font-medium text-blue-600">
              {analysis.projectType}
            </div>
            <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
              Executive Summary
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
              {analysis.executiveSummary}
            </p>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Architecture & Data Flow
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {analysis.architectureOverview}
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Tech Stack */}
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Identified Stack
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {analysis.techStack.map((item, idx) => (
                  <div key={`${item.name}-${idx}`} className="px-5 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                      <span className="text-xs text-slate-500">{item.category}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.role}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Key Modules */}
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Key Modules & Entry Points
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {analysis.keyModules.map((mod, idx) => (
                  <button
                    key={`${mod.path}-${idx}`}
                    type="button"
                    onClick={() => onOpenFileByPath(mod.path)}
                    className="flex w-full items-start justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-blue-600">
                        {mod.path}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {mod.responsibility}
                      </p>
                    </div>
                    <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Findings */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Findings & Review Notes
              </h2>
            </div>
            {analysis.findings.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {analysis.findings.map((finding, idx) => (
                  <div key={`${finding.title}-${idx}`} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <SeverityIndicator severity={finding.severity} />
                        <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                        <span className="text-xs font-medium text-slate-500">{finding.category}</span>
                      </div>
                      {finding.affectedPath && (
                        <button
                          type="button"
                          onClick={() => onOpenFileByPath(finding.affectedPath)}
                          className="font-mono text-xs text-blue-600 hover:underline cursor-pointer"
                        >
                          {finding.affectedPath}
                        </button>
                      )}
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-900">
                      {finding.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">
                      {finding.description}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">
                      <strong className="font-semibold text-slate-900">Recommendation: </strong>
                      {finding.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-sm text-slate-500">
                No critical findings reported.
              </div>
            )}
          </section>

          {/* Next Steps */}
          {analysis.nextSteps.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900">
                Recommended Next Steps
              </h2>
              <ol className="mt-3 space-y-2 text-sm text-slate-700">
                {analysis.nextSteps.map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums pt-0.5">
                      {String(i + 1).padStart(2, "0")}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Auto-Patch & Download Fixed Zip */}
          <PatchPanel
            project={project}
            analysis={analysis}
            patches={patches}
            isGenerating={isPatching}
            patchError={patchError}
            onGeneratePatches={onGeneratePatches}
            onLoadPatchedArchive={onLoadPatchedArchive}
          />
        </div>
      )}

      {/* Interactive Codebase Q&A */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Ask About This Codebase
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Ask specific questions about modules, routes, setup steps, or bugs in {project.archiveName}.
              </p>
            </div>

            {focusedFile && (
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <span>
                  Focused file: <span className="font-mono font-semibold text-blue-600">{focusedFile.path}</span>
                </span>
                <button
                  type="button"
                  onClick={onClearFocusedFile}
                  aria-label="Clear focused file"
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleAsk(q)}
                  disabled={isAsking}
                  className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {messages.length > 0 && (
            <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg border p-4 text-sm ${
                    msg.role === "user"
                      ? "border-slate-200 bg-slate-50 text-slate-900"
                      : "border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <span>{msg.role === "user" ? "You" : "Codebase Review"}</span>
                    {msg.focusedPath && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-normal">{msg.focusedPath}</span>
                      </>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                </div>
              ))}
              {isAsking && (
                <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-500">
                  Reviewing codebase context...
                </div>
              )}
            </div>
          )}

          {askError && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {askError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                focusedFile
                  ? `Ask about ${focusedFile.name} or the whole project...`
                  : "Ask a question about files, routes, dependencies, or logic..."
              }
              aria-label="Ask a question about the uploaded project"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAsking || !question.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Ask
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};
