import React from "react";
import { ArrowUpRight, Download, Sparkles } from "lucide-react";
import type { AiAnalysisResult, ParsedProject, ZipFileEntry } from "../types/archive";
import { formatBytes, generateMarkdownReport } from "../utils/zipParser";

interface OverviewViewProps {
  project: ParsedProject;
  analysis: AiAnalysisResult | null;
  onOpenFile: (file: ZipFileEntry) => void;
  onGoToAnalysis: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  project,
  analysis,
  onOpenFile,
  onGoToAnalysis,
}) => {
  const handleDownloadReport = () => {
    const markdown = generateMarkdownReport(project, analysis);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.archiveName.replace(/\.zip$/i, "")}-report.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Project Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {project.frameworks.length > 0
              ? `Detected stack: ${project.frameworks.join(" · ")}`
              : "Static archive metrics and entry point summary"}
            {project.skippedVendorCount > 0
              ? ` · ${project.skippedVendorCount.toLocaleString()} vendor/hidden files skipped`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Report
          </button>
          <button
            type="button"
            onClick={onGoToAnalysis}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {analysis ? "View AI Analysis" : "Run AI Analysis"}
          </button>
        </div>
      </div>

      {/* 4-column summary KPI strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 lg:grid-cols-4">
        <div className="bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Total Files</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {project.totalFiles.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Across {project.totalDirectories.toLocaleString()} directories
          </div>
        </div>

        <div className="bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Lines of Code</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {project.totalLines.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Across text & source files
          </div>
        </div>

        <div className="bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Uncompressed Size</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatBytes(project.totalUncompressedBytes)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Archive file: {formatBytes(project.archiveSizeBytes)}
          </div>
        </div>

        <div className="bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Dependencies</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {project.dependencies.length.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {project.languages.length} file types detected
          </div>
        </div>
      </div>

      {/* Language Breakdown */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Language & File Type Distribution
          </h2>
        </div>

        {project.languages.length > 0 ? (
          <div className="p-5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              {project.languages.slice(0, 8).map((lang) => (
                <div
                  key={lang.language}
                  style={{ width: `${Math.max(lang.percent, 1)}%`, backgroundColor: lang.color }}
                  title={`${lang.language}: ${lang.percent}%`}
                />
              ))}
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="pb-2.5 pr-4">Language</th>
                    <th className="pb-2.5 px-4 text-right">Files</th>
                    <th className="pb-2.5 px-4 text-right">Lines</th>
                    <th className="pb-2.5 px-4 text-right">Size</th>
                    <th className="pb-2.5 pl-4 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {project.languages.slice(0, 12).map((lang) => (
                    <tr key={lang.language} className="h-10 hover:bg-slate-50/70">
                      <td className="pr-4 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: lang.color }}
                            aria-hidden="true"
                          />
                          {lang.language}
                        </span>
                      </td>
                      <td className="px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {lang.files.toLocaleString()}
                      </td>
                      <td className="px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {lang.lines.toLocaleString()}
                      </td>
                      <td className="px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatBytes(lang.bytes)}
                      </td>
                      <td className="pl-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                        {lang.percent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500">
            No language breakdown available for this archive.
          </div>
        )}
      </section>

      {/* Key Entry Points & Largest Files */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Key Entry Points & Manifests
            </h2>
          </div>
          {project.entryPoints.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {project.entryPoints.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => onOpenFile(file)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-medium text-slate-900">
                      {file.path}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {file.language} · {file.lines.toLocaleString()} lines · {formatBytes(file.size)}
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : (
            <div className="p-6 text-sm text-slate-500">
              No standard entry point files detected. Use the sidebar tree to browse files.
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Largest Files by Line Count
            </h2>
          </div>
          {project.largestFiles.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {project.largestFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => onOpenFile(file)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-medium text-slate-900">
                      {file.path}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {file.language}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-xs text-slate-700 tabular-nums">
                    {file.lines > 0 ? `${file.lines.toLocaleString()} lines` : formatBytes(file.size)}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-6 text-sm text-slate-500">No files found.</div>
          )}
        </section>
      </div>
    </div>
  );
};
