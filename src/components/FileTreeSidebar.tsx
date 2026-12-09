import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, FileCode2, FileImage, FileText, Folder, FolderOpen, Search, X } from "lucide-react";
import type { FileCategory, ParsedProject, TreeNode, ZipFileEntry } from "../types/archive";
import { formatBytes } from "../utils/zipParser";

interface FileTreeSidebarProps {
  project: ParsedProject;
  selectedPath: string | null;
  onSelectFile: (file: ZipFileEntry) => void;
}

type CategoryFilter = "all" | FileCategory;

function filterTree(
  node: TreeNode,
  query: string,
  category: CategoryFilter
): TreeNode | null {
  if (!node.isDir && node.file) {
    const matchesQuery =
      !query ||
      node.file.path.toLowerCase().includes(query) ||
      node.file.name.toLowerCase().includes(query);
    const matchesCategory = category === "all" || node.file.category === category;
    return matchesQuery && matchesCategory ? node : null;
  }

  const filteredChildren = node.children
    .map((child) => filterTree(child, query, category))
    .filter((c): c is TreeNode => c !== null);

  if (filteredChildren.length === 0) return null;

  return {
    ...node,
    children: filteredChildren,
  };
}

export const FileTreeSidebar: React.FC<FileTreeSidebarProps> = ({
  project,
  selectedPath,
  onSelectFile,
}) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    // Auto-expand top-level directory and immediate src folder
    for (const child of project.tree.children) {
      if (child.isDir) {
        initial.add(child.path);
        for (const grand of child.children) {
          if (grand.isDir && (grand.name === "src" || child.children.length <= 4)) {
            initial.add(grand.path);
          }
        }
      }
    }
    return initial;
  });

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTree = useMemo(() => {
    if (!normalizedQuery && category === "all") return project.tree;
    return (
      filterTree(project.tree, normalizedQuery, category) || {
        name: "",
        path: "",
        isDir: true,
        children: [],
        totalFiles: 0,
        totalSize: 0,
      }
    );
  }, [project.tree, normalizedQuery, category]);

  const toggleDir = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    if (node.isDir) {
      const isOpen = Boolean(normalizedQuery || category !== "all" || expanded.has(node.path));
      return (
        <div key={node.path}>
          <button
            type="button"
            onClick={() => toggleDir(node.path)}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            className="flex w-full items-center gap-1.5 py-1.5 pr-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            {isOpen ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
          {isOpen && node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const file = node.file;
    if (!file) return null;
    const isSelected = selectedPath === file.path;

    return (
      <button
        key={file.path}
        type="button"
        onClick={() => onSelectFile(file)}
        style={{ paddingLeft: `${26 + depth * 14}px` }}
        className={`flex w-full items-center justify-between gap-2 py-1.5 pr-3 text-left text-xs transition-colors cursor-pointer ${
          isSelected
            ? "bg-blue-50 font-medium text-blue-700"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {file.isImage ? (
            <FileImage className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          ) : file.category === "code" ? (
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          )}
          <span className="truncate">{file.name}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
          {formatBytes(file.size)}
        </span>
      </button>
    );
  };

  return (
    <aside className="flex w-full flex-col border-b border-slate-200 bg-white lg:w-[276px] lg:shrink-0 lg:border-r lg:border-b-0">
      <div className="border-b border-slate-200 px-4 py-3.5">
        <div className="truncate text-sm font-semibold text-slate-900" title={project.archiveName}>
          {project.archiveName}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
          <span>{project.totalFiles.toLocaleString()} files</span>
          <span aria-hidden="true">·</span>
          <span>{project.totalLines.toLocaleString()} lines</span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes(project.totalUncompressedBytes)}</span>
        </div>
      </div>

      <div className="border-b border-slate-200 p-3 space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter file tree..."
            aria-label="Filter file tree"
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear file filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-0.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "code", label: "Code" },
              { id: "config", label: "Config" },
              { id: "asset", label: "Assets" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCategory(item.id)}
              className={`rounded py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === item.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[340px] flex-1 overflow-y-auto py-2 lg:max-h-[calc(100vh-190px)]">
        {visibleTree.children.length > 0 ? (
          visibleTree.children.map((node) => renderNode(node, 0))
        ) : (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            No files match this filter.
          </div>
        )}
      </div>
    </aside>
  );
};
