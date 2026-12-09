import React, { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { DependencyItem, ParsedProject } from "../types/archive";

interface DependenciesViewProps {
  project: ParsedProject;
}

type ScopeFilter = "all" | "runtime" | "dev" | "other";

const SCOPE_LABELS: Record<DependencyItem["scope"], string> = {
  runtime: "Runtime",
  dev: "Development",
  peer: "Peer",
  python: "Python",
  rust: "Cargo",
  go: "Go Module",
};

export const DependenciesView: React.FC<DependenciesViewProps> = ({ project }) => {
  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");

  const filteredDeps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.dependencies.filter((dep) => {
      const matchesQuery = !q || dep.name.toLowerCase().includes(q) || dep.sourceFile.toLowerCase().includes(q);
      const matchesScope =
        scopeFilter === "all" ||
        (scopeFilter === "runtime" && dep.scope === "runtime") ||
        (scopeFilter === "dev" && dep.scope === "dev") ||
        (scopeFilter === "other" && dep.scope !== "runtime" && dep.scope !== "dev");
      return matchesQuery && matchesScope;
    });
  }, [project.dependencies, query, scopeFilter]);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Dependencies & Configuration
        </h1>
        <p className="mt-1 text-sm text-slate-600 tabular-nums">
          {project.dependencies.length.toLocaleString()} packages · {project.scripts.length.toLocaleString()} scripts · {project.envVars.length.toLocaleString()} environment keys
        </p>
      </div>

      {/* Dependencies Table */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
          <h2 className="text-base font-semibold text-slate-900">
            Package Inventory
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter packages..."
                aria-label="Filter packages"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear package filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "runtime", label: "Runtime" },
                  { id: "dev", label: "Dev" },
                  { id: "other", label: "Other" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScopeFilter(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeFilter === tab.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredDeps.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-4">Package</th>
                  <th className="py-2.5 px-4">Version</th>
                  <th className="py-2.5 px-4">Scope</th>
                  <th className="py-2.5 pl-4 pr-5">Source Manifest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDeps.map((dep, idx) => (
                  <tr key={`${dep.sourceFile}-${dep.name}-${dep.scope}-${idx}`} className="h-10 hover:bg-slate-50/70">
                    <td className="pl-5 pr-4 font-mono text-xs font-medium text-slate-900">
                      {dep.name}
                    </td>
                    <td className="px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {dep.version}
                    </td>
                    <td className="px-4 text-xs text-slate-600">
                      {SCOPE_LABELS[dep.scope]}
                    </td>
                    <td className="pl-4 pr-5 font-mono text-xs text-slate-500">
                      {dep.sourceFile}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            {project.dependencies.length === 0
              ? "No package manifest (package.json, requirements.txt, Cargo.toml, or go.mod) was found in this archive."
              : "No packages match your current search or scope filter."}
          </div>
        )}
      </section>

      {/* Scripts and Environment Keys */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Project Scripts
            </h2>
          </div>
          {project.scripts.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {project.scripts.map((script) => (
                <div key={script.name} className="px-5 py-3">
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {script.name}
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-600 break-all">
                    {script.command}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-sm text-slate-500">
              No npm scripts defined in this archive.
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Environment Variables
            </h2>
          </div>
          {project.envVars.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {project.envVars.map((env, idx) => (
                <div key={`${env.key}-${idx}`} className="flex items-baseline justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                      {env.key}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs text-slate-500">
                      {env.sampleValue || "(empty)"}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">
                    {env.sourceFile}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-sm text-slate-500">
              No .env.example or template configuration files detected.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
