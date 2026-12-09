import JSZip from "jszip";
import type {
  AiAnalysisResult,
  DependencyItem,
  DiffLine,
  EnvVarEntry,
  FileCategory,
  LanguageStat,
  NpmScript,
  ParsedProject,
  PatchOperation,
  TreeNode,
  ZipFileEntry,
} from "../types/archive";

const TEXT_EXTENSIONS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "swift",
  "c",
  "cc",
  "cpp",
  "h",
  "hpp",
  "cs",
  "php",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "toml",
  "xml",
  "svg",
  "md",
  "mdx",
  "txt",
  "csv",
  "sql",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "env",
  "example",
  "gitignore",
  "dockerignore",
  "editorconfig",
  "prisma",
  "graphql",
  "gql",
  "vue",
  "svelte",
  "astro",
  "ini",
  "conf",
  "cfg",
  "lock",
  "rules",
]);

const TEXT_FILENAMES = new Set([
  "dockerfile",
  "makefile",
  "procfile",
  "readme",
  "license",
  "changelog",
  ".gitignore",
  ".dockerignore",
  ".env",
  ".env.example",
  ".env.local",
  ".env.template",
  ".eslintrc",
  ".prettierrc",
  "requirements.txt",
  "go.mod",
  "go.sum",
  "cargo.toml",
  "gemfile",
]);

const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
};

const LANGUAGE_MAP: Record<string, { label: string; color: string; category: FileCategory }> = {
  ts: { label: "TypeScript", color: "#2563EB", category: "code" },
  tsx: { label: "TypeScript (JSX)", color: "#3B82F6", category: "code" },
  js: { label: "JavaScript", color: "#D97706", category: "code" },
  jsx: { label: "JavaScript (JSX)", color: "#F59E0B", category: "code" },
  mjs: { label: "JavaScript", color: "#D97706", category: "code" },
  cjs: { label: "JavaScript", color: "#D97706", category: "code" },
  py: { label: "Python", color: "#0284C7", category: "code" },
  go: { label: "Go", color: "#0891B2", category: "code" },
  rs: { label: "Rust", color: "#B45309", category: "code" },
  java: { label: "Java", color: "#DC2626", category: "code" },
  kt: { label: "Kotlin", color: "#7C3AED", category: "code" },
  rb: { label: "Ruby", color: "#E11D48", category: "code" },
  php: { label: "PHP", color: "#4F46E5", category: "code" },
  c: { label: "C", color: "#475569", category: "code" },
  cpp: { label: "C++", color: "#334155", category: "code" },
  cs: { label: "C#", color: "#0D9488", category: "code" },
  swift: { label: "Swift", color: "#EA580C", category: "code" },
  vue: { label: "Vue", color: "#16A34A", category: "code" },
  svelte: { label: "Svelte", color: "#EA580C", category: "code" },
  html: { label: "HTML", color: "#E11D48", category: "code" },
  htm: { label: "HTML", color: "#E11D48", category: "code" },
  css: { label: "CSS", color: "#0284C7", category: "code" },
  scss: { label: "SCSS", color: "#DB2777", category: "code" },
  sql: { label: "SQL", color: "#0F766E", category: "code" },
  sh: { label: "Shell", color: "#475569", category: "code" },
  prisma: { label: "Prisma", color: "#0F172A", category: "code" },
  graphql: { label: "GraphQL", color: "#DB2777", category: "code" },
  json: { label: "JSON", color: "#64748B", category: "config" },
  yaml: { label: "YAML", color: "#64748B", category: "config" },
  yml: { label: "YAML", color: "#64748B", category: "config" },
  toml: { label: "TOML", color: "#64748B", category: "config" },
  xml: { label: "XML", color: "#64748B", category: "config" },
  env: { label: "Env Config", color: "#64748B", category: "config" },
  example: { label: "Env Config", color: "#64748B", category: "config" },
  md: { label: "Markdown", color: "#334155", category: "docs" },
  mdx: { label: "MDX", color: "#334155", category: "docs" },
  txt: { label: "Plain Text", color: "#94A3B8", category: "docs" },
  svg: { label: "SVG", color: "#0D9488", category: "asset" },
  png: { label: "Image", color: "#64748B", category: "asset" },
  jpg: { label: "Image", color: "#64748B", category: "asset" },
  jpeg: { label: "Image", color: "#64748B", category: "asset" },
  webp: { label: "Image", color: "#64748B", category: "asset" },
  gif: { label: "Image", color: "#64748B", category: "asset" },
  ico: { label: "Icon", color: "#64748B", category: "asset" },
  woff: { label: "Font", color: "#94A3B8", category: "asset" },
  woff2: { label: "Font", color: "#94A3B8", category: "asset" },
  ttf: { label: "Font", color: "#94A3B8", category: "asset" },
  pdf: { label: "PDF", color: "#DC2626", category: "binary" },
};

const MAX_TEXT_PREVIEW_BYTES = 750 * 1024;
const MAX_IMAGE_PREVIEW_BYTES = 4 * 1024 * 1024;

function isVendorOrJunkPath(path: string): boolean {
  const normalized = path.toLowerCase();
  if (normalized.startsWith("__macosx/") || normalized.endsWith("/.ds_store") || normalized === ".ds_store") {
    return true;
  }
  const parts = normalized.split("/");
  return parts.some(
    (part) =>
      part === "node_modules" ||
      part === ".git" ||
      part === "__pycache__" ||
      part === ".next" ||
      part === ".venv" ||
      part === "venv"
  );
}

function getExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.startsWith(".env")) return "env";
  const lastDot = lower.lastIndexOf(".");
  if (lastDot <= 0) return "";
  return lower.slice(lastDot + 1);
}

function classifyFile(filename: string, ext: string): {
  language: string;
  color: string;
  category: FileCategory;
  isText: boolean;
  isImage: boolean;
  mimeType: string;
} {
  const lowerName = filename.toLowerCase();
  if (lowerName === "dockerfile" || lowerName.startsWith("dockerfile.")) {
    return {
      language: "Dockerfile",
      color: "#0284C7",
      category: "config",
      isText: true,
      isImage: false,
      mimeType: "text/plain",
    };
  }
  if (lowerName === "package-lock.json" || lowerName === "yarn.lock" || lowerName === "bun.lock") {
    return {
      language: "Lockfile",
      color: "#94A3B8",
      category: "config",
      isText: true,
      isImage: false,
      mimeType: "text/plain",
    };
  }

  const mapped = LANGUAGE_MAP[ext];
  const isImage = ext in IMAGE_MIME;
  const isText = TEXT_EXTENSIONS.has(ext) || TEXT_FILENAMES.has(lowerName);

  if (mapped) {
    return {
      language: mapped.label,
      color: mapped.color,
      category: mapped.category,
      isText,
      isImage,
      mimeType: IMAGE_MIME[ext] || (isText ? "text/plain" : "application/octet-stream"),
    };
  }

  return {
    language: ext ? ext.toUpperCase() : isText ? "Text" : "Binary",
    color: "#94A3B8",
    category: isText ? "config" : "binary",
    isText,
    isImage,
    mimeType: isText ? "text/plain" : "application/octet-stream",
  };
}

function countLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

function buildTree(files: ZipFileEntry[]): { tree: TreeNode; dirCount: number } {
  const root: TreeNode = {
    name: "",
    path: "",
    isDir: true,
    children: [],
    totalFiles: 0,
    totalSize: 0,
  };
  let dirCount = 0;

  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let current = root;
    current.totalFiles += 1;
    current.totalSize += file.size;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const nodePath = parts.slice(0, i + 1).join("/");

      let child = current.children.find((c) => c.name === part && c.isDir === !isLast);
      if (!child) {
        child = {
          name: part,
          path: nodePath,
          isDir: !isLast,
          children: [],
          file: isLast ? file : undefined,
          totalFiles: 0,
          totalSize: 0,
        };
        if (!isLast) dirCount += 1;
        current.children.push(child);
      }

      child.totalFiles += 1;
      child.totalSize += file.size;
      current = child;
    }
  }

  const sortTree = (node: TreeNode) => {
    node.children.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const child of node.children) {
      if (child.isDir) sortTree(child);
    }
  };
  sortTree(root);

  return { tree: root, dirCount };
}

function extractManifestInsights(files: ZipFileEntry[]): {
  dependencies: DependencyItem[];
  scripts: NpmScript[];
  envVars: EnvVarEntry[];
  frameworks: string[];
} {
  const dependencies: DependencyItem[] = [];
  const scripts: NpmScript[] = [];
  const envVars: EnvVarEntry[] = [];
  const frameworkSet = new Set<string>();

  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    if (!file.content) continue;

    if (lowerName === "package.json") {
      try {
        const pkg = JSON.parse(file.content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          peerDependencies?: Record<string, string>;
          scripts?: Record<string, string>;
        };

        const addDeps = (record: Record<string, string> | undefined, scope: DependencyItem["scope"]) => {
          if (!record) return;
          for (const [name, version] of Object.entries(record)) {
            dependencies.push({ name, version, scope, sourceFile: file.path });
          }
        };

        addDeps(pkg.dependencies, "runtime");
        addDeps(pkg.devDependencies, "dev");
        addDeps(pkg.peerDependencies, "peer");

        if (pkg.scripts) {
          for (const [name, command] of Object.entries(pkg.scripts)) {
            scripts.push({ name, command });
          }
        }

        const allPkgNames = new Set([
          ...Object.keys(pkg.dependencies || {}),
          ...Object.keys(pkg.devDependencies || {}),
        ]);
        if (allPkgNames.has("react")) frameworkSet.add("React");
        if (allPkgNames.has("next")) frameworkSet.add("Next.js");
        if (allPkgNames.has("vite")) frameworkSet.add("Vite");
        if (allPkgNames.has("express")) frameworkSet.add("Express");
        if (allPkgNames.has("fastify")) frameworkSet.add("Fastify");
        if (allPkgNames.has("tailwindcss") || allPkgNames.has("@tailwindcss/vite")) {
          frameworkSet.add("Tailwind CSS");
        }
        if (allPkgNames.has("typescript")) frameworkSet.add("TypeScript");
        if (allPkgNames.has("vue")) frameworkSet.add("Vue");
        if (allPkgNames.has("svelte")) frameworkSet.add("Svelte");
        if (allPkgNames.has("prisma") || allPkgNames.has("@prisma/client")) frameworkSet.add("Prisma");
        if (allPkgNames.has("drizzle-orm")) frameworkSet.add("Drizzle ORM");
        if (allPkgNames.has("@google/genai")) frameworkSet.add("Google GenAI SDK");
      } catch {
        // Ignore malformed package.json during static inspection
      }
    }

    if (lowerName === "requirements.txt") {
      frameworkSet.add("Python");
      const lines = file.content.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const match = line.match(/^([A-Za-z0-9_.\-[\]]+)\s*(.*)$/);
        if (match) {
          const pkgName = match[1];
          dependencies.push({
            name: pkgName,
            version: match[2] || "*",
            scope: "python",
            sourceFile: file.path,
          });
          const lowerPkg = pkgName.toLowerCase();
          if (lowerPkg.includes("fastapi")) frameworkSet.add("FastAPI");
          if (lowerPkg.includes("django")) frameworkSet.add("Django");
          if (lowerPkg.includes("flask")) frameworkSet.add("Flask");
        }
      }
    }

    if (lowerName === "cargo.toml") {
      frameworkSet.add("Rust / Cargo");
      const depSection = file.content.match(/\[dependencies\]([\s\S]*?)(\n\[|$)/);
      if (depSection) {
        for (const line of depSection[1].split(/\r?\n/)) {
          const clean = line.trim();
          if (!clean || clean.startsWith("#")) continue;
          const eq = clean.indexOf("=");
          if (eq > 0) {
            dependencies.push({
              name: clean.slice(0, eq).trim(),
              version: clean.slice(eq + 1).trim().replace(/^["']|["']$/g, ""),
              scope: "rust",
              sourceFile: file.path,
            });
          }
        }
      }
    }

    if (lowerName === "go.mod") {
      frameworkSet.add("Go Modules");
      for (const line of file.content.split(/\r?\n/)) {
        const clean = line.trim();
        const match = clean.match(/^([a-zA-Z0-9.\-_/]+)\s+(v[0-9].*)$/);
        if (match && !clean.startsWith("module ") && !clean.startsWith("go ")) {
          dependencies.push({
            name: match[1],
            version: match[2],
            scope: "go",
            sourceFile: file.path,
          });
        }
      }
    }

    if (lowerName === ".env.example" || lowerName === ".env.template" || lowerName === ".env.local.example") {
      for (const rawLine of file.content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq > 0) {
          envVars.push({
            key: line.slice(0, eq).trim(),
            sampleValue: line.slice(eq + 1).trim().replace(/^["']|["']$/g, ""),
            sourceFile: file.path,
          });
        }
      }
    }

    if (lowerName === "dockerfile") frameworkSet.add("Docker");
  }

  return {
    dependencies,
    scripts,
    envVars,
    frameworks: Array.from(frameworkSet),
  };
}

export async function parseZipArchive(file: File | Blob, archiveName: string): Promise<ParsedProject> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const files: ZipFileEntry[] = [];
  let skippedVendorCount = 0;

  const entries = Object.values(zip.files);
  for (const entry of entries) {
    if (entry.dir) continue;
    if (isVendorOrJunkPath(entry.name)) {
      skippedVendorCount += 1;
      continue;
    }

    const parts = entry.name.split("/").filter(Boolean);
    const name = parts[parts.length - 1] || entry.name;
    const dir = parts.slice(0, -1).join("/");
    const ext = getExtension(name);
    const meta = classifyFile(name, ext);

    // JSZip internal metadata provides uncompressed size via _data if available, or we compute from extracted bytes
    let content: string | null = null;
    let blobUrl: string | null = null;
    let lines = 0;
    let byteLength = 0;

    if (meta.isText) {
      const uint8 = await entry.async("uint8array");
      byteLength = uint8.byteLength;
      if (byteLength <= MAX_TEXT_PREVIEW_BYTES) {
        content = new TextDecoder("utf-8", { fatal: false }).decode(uint8);
        lines = countLines(content);
      }
      if (meta.isImage && byteLength <= MAX_IMAGE_PREVIEW_BYTES) {
        blobUrl = URL.createObjectURL(new Blob([uint8.slice()], { type: meta.mimeType }));
      }
    } else if (meta.isImage) {
      const uint8 = await entry.async("uint8array");
      byteLength = uint8.byteLength;
      if (byteLength <= MAX_IMAGE_PREVIEW_BYTES) {
        blobUrl = URL.createObjectURL(new Blob([uint8.slice()], { type: meta.mimeType }));
      }
    } else {
      const uint8 = await entry.async("uint8array");
      byteLength = uint8.byteLength;
    }

    const compressedSize = (entry as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize ?? byteLength;

    files.push({
      path: entry.name,
      name,
      dir,
      size: byteLength,
      compressedSize,
      extension: ext,
      language: meta.language,
      category: meta.category,
      isText: meta.isText,
      isImage: meta.isImage,
      lines,
      content,
      blobUrl,
      mimeType: meta.mimeType,
    });
  }

  const { tree, dirCount } = buildTree(files);
  const totalLines = files.reduce((acc, f) => acc + f.lines, 0);
  const totalUncompressedBytes = files.reduce((acc, f) => acc + f.size, 0);

  // Language stats
  const langMap = new Map<string, LanguageStat>();
  for (const f of files) {
    if (f.language === "Lockfile") continue;
    const existing = langMap.get(f.language);
    const color = LANGUAGE_MAP[f.extension]?.color || "#64748B";
    if (existing) {
      existing.files += 1;
      existing.lines += f.lines;
      existing.bytes += f.size;
    } else {
      langMap.set(f.language, {
        language: f.language,
        files: 1,
        lines: f.lines,
        bytes: f.size,
        percent: 0,
        color,
      });
    }
  }

  const totalMetricBase = Math.max(
    Array.from(langMap.values()).reduce((sum, l) => sum + l.bytes, 0),
    1
  );
  const languages = Array.from(langMap.values())
    .map((l) => ({
      ...l,
      percent: Math.round((l.bytes / totalMetricBase) * 1000) / 10,
    }))
    .sort((a, b) => b.bytes - a.bytes || b.lines - a.lines);

  const { dependencies, scripts, envVars, frameworks } = extractManifestInsights(files);

  const entryPriority = [
    "readme.md",
    "package.json",
    "server.ts",
    "server.js",
    "index.html",
    "main.tsx",
    "main.ts",
    "app.tsx",
    "app.ts",
    "main.py",
    "app.py",
    "main.go",
    "main.rs",
  ];

  const entryPoints = files
    .filter((f) => entryPriority.includes(f.name.toLowerCase()) || f.name.toLowerCase().startsWith("dockerfile"))
    .sort((a, b) => {
      const idxA = entryPriority.indexOf(a.name.toLowerCase());
      const idxB = entryPriority.indexOf(b.name.toLowerCase());
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    })
    .slice(0, 10);

  const largestFiles = [...files]
    .filter((f) => f.language !== "Lockfile")
    .sort((a, b) => b.lines - a.lines || b.size - a.size)
    .slice(0, 10);

  return {
    archiveName,
    archiveSizeBytes: buffer.byteLength,
    rawBuffer: buffer,
    parsedAt: new Date().toISOString(),
    files,
    skippedVendorCount,
    tree,
    totalFiles: files.length,
    totalDirectories: dirCount,
    totalLines,
    totalUncompressedBytes,
    languages,
    dependencies,
    scripts,
    envVars,
    frameworks,
    entryPoints,
    largestFiles,
  };
}

export function buildProjectDigest(project: ParsedProject) {
  const maxTreeLines = 380;
  const fileTreeSummary = project.files
    .slice(0, maxTreeLines)
    .map((f) => `${f.path} (${f.lines > 0 ? `${f.lines}L` : formatBytes(f.size)})`)
    .join("\n")
    .concat(
      project.files.length > maxTreeLines
        ? `\n... and ${project.files.length - maxTreeLines} more files`
        : ""
    );

  const manifestNames = new Set([
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "vite.config.js",
    "next.config.js",
    "next.config.mjs",
    "requirements.txt",
    "pyproject.toml",
    "cargo.toml",
    "go.mod",
    "dockerfile",
    ".env.example",
  ]);

  const manifestFiles = project.files
    .filter((f) => manifestNames.has(f.name.toLowerCase()) && f.content)
    .slice(0, 12)
    .map((f) => ({
      path: f.path,
      size: f.size,
      lines: f.lines,
      content: (f.content || "").slice(0, 4500),
    }));

  const isPreferredSource = (f: ZipFileEntry) => {
    if (!f.content || f.language === "Lockfile") return false;
    if (manifestNames.has(f.name.toLowerCase())) return false;
    return f.category === "code" || f.name.toLowerCase() === "readme.md";
  };

  const candidateSources = [...project.files]
    .filter(isPreferredSource)
    .sort((a, b) => {
      const aReadme = a.name.toLowerCase() === "readme.md" ? -2 : 0;
      const bReadme = b.name.toLowerCase() === "readme.md" ? -2 : 0;
      if (aReadme !== bReadme) return aReadme - bReadme;
      const aDepth = a.path.split("/").length;
      const bDepth = b.path.split("/").length;
      if (aDepth !== bDepth) return aDepth - bDepth;
      return b.lines - a.lines;
    });

  const keySourceFiles: Array<{ path: string; size: number; lines: number; content: string }> = [];
  let charBudget = 36000;
  for (const file of candidateSources) {
    if (charBudget <= 0 || keySourceFiles.length >= 18) break;
    const snippet = (file.content || "").slice(0, 3500);
    keySourceFiles.push({
      path: file.path,
      size: file.size,
      lines: file.lines,
      content: snippet,
    });
    charBudget -= snippet.length;
  }

  return {
    archiveName: project.archiveName,
    totalFiles: project.totalFiles,
    totalLines: project.totalLines,
    totalBytes: project.totalUncompressedBytes,
    languages: project.languages.map((l) => ({
      language: l.language,
      files: l.files,
      lines: l.lines,
      bytes: l.bytes,
    })),
    fileTreeSummary,
    manifestFiles,
    keySourceFiles,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function generateMarkdownReport(project: ParsedProject, analysis: AiAnalysisResult | null): string {
  const lines: string[] = [];
  lines.push(`# Archive Analysis Report: ${project.archiveName}`);
  lines.push("");
  lines.push(`- **Generated**: ${new Date().toLocaleString()}`);
  lines.push(`- **Files**: ${project.totalFiles.toLocaleString()}`);
  lines.push(`- **Directories**: ${project.totalDirectories.toLocaleString()}`);
  lines.push(`- **Total Lines**: ${project.totalLines.toLocaleString()}`);
  lines.push(`- **Uncompressed Size**: ${formatBytes(project.totalUncompressedBytes)}`);
  if (project.frameworks.length) {
    lines.push(`- **Detected Stack**: ${project.frameworks.join(", ")}`);
  }
  lines.push("");
  lines.push("## Language Breakdown");
  lines.push("");
  lines.push("| Language | Files | Lines | Size | Share |");
  lines.push("| --- | ---: | ---: | ---: | ---: |");
  for (const lang of project.languages) {
    lines.push(
      `| ${lang.language} | ${lang.files} | ${lang.lines.toLocaleString()} | ${formatBytes(lang.bytes)} | ${lang.percent}% |`
    );
  }

  if (project.dependencies.length) {
    lines.push("");
    lines.push("## Dependencies");
    lines.push("");
    for (const dep of project.dependencies.slice(0, 60)) {
      lines.push(`- \`${dep.name}\` (${dep.version}) — ${dep.scope} (${dep.sourceFile})`);
    }
  }

  if (analysis) {
    lines.push("");
    lines.push("## AI Architecture Review");
    lines.push("");
    lines.push(`**Project Classification**: ${analysis.projectType}`);
    lines.push("");
    lines.push(analysis.executiveSummary);
    lines.push("");
    lines.push("### Architecture Overview");
    lines.push("");
    lines.push(analysis.architectureOverview);
    lines.push("");
    if (analysis.findings.length) {
      lines.push("### Findings");
      lines.push("");
      for (const f of analysis.findings) {
        lines.push(`- **[${f.severity}] ${f.title}** (\`${f.affectedPath}\`): ${f.description} Recommendation: ${f.recommendation}`);
      }
    }
    if (analysis.nextSteps.length) {
      lines.push("");
      lines.push("### Recommended Next Steps");
      lines.push("");
      for (const step of analysis.nextSteps) {
        lines.push(`- ${step}`);
      }
    }
  }

  return lines.join("\n");
}

export async function createSampleProjectZip(): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const root = zip.folder("invoice-ledger-api")!;

  root.file(
    "README.md",
    `# Invoice Ledger API

A lightweight TypeScript + Express REST service for creating, validating, and exporting client invoices.

## Getting Started

1. Copy \`.env.example\` to \`.env\`
2. Run \`npm install\`
3. Start development server with \`npm run dev\`
`
  );

  root.file(
    "package.json",
    JSON.stringify(
      {
        name: "invoice-ledger-api",
        version: "1.2.0",
        type: "module",
        scripts: {
          dev: "tsx watch src/server.ts",
          build: "tsc",
          start: "node dist/server.js",
          test: "vitest run",
        },
        dependencies: {
          express: "^4.21.2",
          zod: "^3.24.1",
          dotenv: "^16.4.7",
          cors: "^2.8.5",
        },
        devDependencies: {
          "@types/express": "^4.17.21",
          "@types/cors": "^2.8.17",
          tsx: "^4.19.2",
          typescript: "^5.7.2",
          vitest: "^2.1.8",
        },
      },
      null,
      2
    )
  );

  root.file(
    ".env.example",
    `PORT=4000
DATABASE_URL="postgres://user:pass@localhost:5432/ledger"
JWT_SECRET="replace-with-strong-secret"
`
  );

  root.file(
    "tsconfig.json",
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          outDir: "dist",
          strict: true,
        },
        include: ["src/**/*"],
      },
      null,
      2
    )
  );

  const src = root.folder("src")!;
  src.file(
    "server.ts",
    `import "dotenv/config";
import express from "express";
import cors from "cors";
import { invoiceRouter } from "./routes/invoices.js";

const app = express();
const port = Number(process.env.PORT) || 4000;

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "invoice-ledger-api" });
});

app.use("/api/invoices", invoiceRouter);

app.listen(port, () => {
  console.log(\`Ledger API listening on port \${port}\`);
});
`
  );

  const routes = src.folder("routes")!;
  routes.file(
    "invoices.ts",
    `import { Router } from "express";
import { z } from "zod";
import { createInvoice, listInvoices, markInvoicePaid } from "../services/ledger.js";

export const invoiceRouter = Router();

const CreateInvoiceSchema = z.object({
  clientName: z.string().min(2),
  amountCents: z.number().int().positive(),
  dueDate: z.string(),
});

invoiceRouter.get("/", (_req, res) => {
  res.json({ invoices: listInvoices() });
});

invoiceRouter.post("/", (req, res) => {
  const parsed = CreateInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const invoice = createInvoice(parsed.data);
  res.status(201).json({ invoice });
});

invoiceRouter.post("/:id/pay", (req, res) => {
  const updated = markInvoicePaid(req.params.id);
  if (!updated) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.json({ invoice: updated });
});
`
  );

  const services = src.folder("services")!;
  services.file(
    "ledger.ts",
    `export interface Invoice {
  id: string;
  clientName: string;
  amountCents: number;
  dueDate: string;
  status: "open" | "paid";
  createdAt: string;
}

const store: Invoice[] = [];

export function listInvoices(): Invoice[] {
  return [...store];
}

export function createInvoice(input: {
  clientName: string;
  amountCents: number;
  dueDate: string;
}): Invoice {
  const invoice: Invoice = {
    id: \`inv_\${Date.now()}\`,
    clientName: input.clientName,
    amountCents: input.amountCents,
    dueDate: input.dueDate,
    status: "open",
    createdAt: new Date().toISOString(),
  };
  store.push(invoice);
  return invoice;
}

export function markInvoicePaid(id: string): Invoice | null {
  const match = store.find((inv) => inv.id === id);
  if (!match) return null;
  match.status = "paid";
  return match;
}
`
  );

  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, filename: "invoice-ledger-api.zip" };
}

export function buildDeterministicHygienePatches(project: ParsedProject): PatchOperation[] {
  const patches: PatchOperation[] = [];
  const rootDir =
    project.tree.children.length === 1 && project.tree.children[0].isDir
      ? `${project.tree.children[0].path}/`
      : "";

  for (const file of project.files) {
    const lowerName = file.name.toLowerCase();

    // 1. Committed .env secrets (keep .env.example / .env.template / .env.sample)
    if (
      (lowerName === ".env" || lowerName.startsWith(".env.")) &&
      !lowerName.includes("example") &&
      !lowerName.includes("template") &&
      !lowerName.includes("sample")
    ) {
      patches.push({
        id: `hygiene-env-${file.path}`,
        action: "delete",
        path: file.path,
        findingTitle: "Remove committed .env secrets file",
        severity: "High",
        summary: `Delete ${file.path} from the archive so secrets are not tracked or distributed.`,
        originalContent: file.content,
        updatedContent: "",
      });
    }

    // 2. Nested .zip archives inside project
    if (file.extension === "zip") {
      patches.push({
        id: `hygiene-zip-${file.path}`,
        action: "delete",
        path: file.path,
        findingTitle: "Remove nested zip archive",
        severity: "Low",
        summary: `Delete nested archive ${file.path} (${formatBytes(file.size)}) to keep the repository clean.`,
        originalContent: null,
        updatedContent: "",
      });
    }

    // 3. Empty 0-byte source files
    if (file.size === 0 && file.category === "code") {
      patches.push({
        id: `hygiene-empty-${file.path}`,
        action: "delete",
        path: file.path,
        findingTitle: "Remove empty unused source file",
        severity: "Medium",
        summary: `Delete 0-byte empty file ${file.path}.`,
        originalContent: "",
        updatedContent: "",
      });
    }
  }

  // 4. Ensure .gitignore protects .env and *.zip
  const gitignorePath = `${rootDir}.gitignore`;
  const existingGitignore = project.files.find(
    (f) => f.path.toLowerCase() === gitignorePath.toLowerCase()
  );
  const currentContent = existingGitignore?.content ?? "";
  const existingLines = new Set(currentContent.split(/\r?\n/).map((l) => l.trim()));
  const additions: string[] = [];
  if (!existingLines.has(".env")) additions.push(".env");
  if (!existingLines.has(".env.*")) additions.push(".env.*");
  if (!existingLines.has("!.env.example")) additions.push("!.env.example");
  if (!existingLines.has("*.zip")) additions.push("*.zip");

  if (additions.length > 0) {
    const trimmed = currentContent.trimEnd();
    const updatedContent = trimmed
      ? `${trimmed}\n\n# Secrets and archives\n${additions.join("\n")}\n`
      : `# Dependencies & build\nnode_modules/\ndist/\n\n# Secrets and archives\n${additions.join("\n")}\n`;

    patches.push({
      id: `hygiene-gitignore`,
      action: existingGitignore ? "update" : "create",
      path: existingGitignore?.path || gitignorePath,
      findingTitle: "Harden .gitignore rules",
      severity: "Medium",
      summary: `Add ${additions.join(", ")} to ${existingGitignore?.path || gitignorePath} so secrets and zip archives stay untracked.`,
      originalContent: existingGitignore?.content ?? null,
      updatedContent,
    });
  }

  return patches;
}

export function buildPatchRequestPayload(project: ParsedProject, analysis: AiAnalysisResult) {
  const actionableFindings = analysis.findings.filter(
    (f) => f.severity === "High" || f.severity === "Medium"
  );
  const findingsToUse = actionableFindings.length > 0 ? actionableFindings : analysis.findings;

  const targetPaths = new Set<string>();
  for (const finding of findingsToUse) {
    if (finding.affectedPath) {
      targetPaths.add(finding.affectedPath.toLowerCase());
    }
  }

  const isTargetFile = (file: ZipFileEntry): boolean => {
    if (!file.content || file.language === "Lockfile") return false;
    const lowerName = file.name.toLowerCase();
    // Hygiene handles .env, .env.*, .gitignore, and nested .zip deterministically
    if (
      lowerName === ".env" ||
      lowerName.startsWith(".env.") ||
      lowerName === ".gitignore" ||
      file.extension === "zip" ||
      file.size === 0
    ) {
      return false;
    }

    const lowerPath = file.path.toLowerCase();
    if (targetPaths.has(lowerPath)) return true;
    for (const tp of targetPaths) {
      if (lowerPath.endsWith(`/${tp}`) || tp.endsWith(`/${lowerName}`)) return true;
    }
    return false;
  };

  const targetFiles = project.files.filter(isTargetFile).slice(0, 6);

  // Include core wiring files as read-only context
  const contextNames = new Set([
    "package.json",
    "server.js",
    "server.ts",
    "app.js",
    "app.ts",
    "api.js",
    "api.ts",
    ".env.example",
  ]);
  const supportingFiles = project.files
    .filter(
      (f) =>
        f.content &&
        !targetFiles.includes(f) &&
        (contextNames.has(f.name.toLowerCase()) ||
          f.path.toLowerCase().includes("middleware/auth") ||
          f.path.toLowerCase().includes("context/auth"))
    )
    .slice(0, 6);

  const selectedFiles: Array<{ path: string; size: number; lines: number; content: string; isTarget?: boolean }> = [];
  let charBudget = 44000;
  for (const f of targetFiles) {
    if (charBudget <= 0) break;
    const text = (f.content || "").slice(0, 14000);
    selectedFiles.push({
      path: f.path,
      size: f.size,
      lines: f.lines,
      content: text,
      isTarget: true,
    });
    charBudget -= text.length;
  }
  for (const f of supportingFiles) {
    if (charBudget <= 0) break;
    const text = (f.content || "").slice(0, 6000);
    selectedFiles.push({
      path: f.path,
      size: f.size,
      lines: f.lines,
      content: text,
      isTarget: false,
    });
    charBudget -= text.length;
  }

  return {
    archiveName: project.archiveName,
    findings: findingsToUse,
    fileTreeSummary: project.files
      .slice(0, 200)
      .map((f) => f.path)
      .join("\n"),
    files: selectedFiles,
    hasTargetFiles: targetFiles.length > 0,
  };
}

export function computeLineDiff(original: string, updated: string): DiffLine[] {
  const oldLines = original.split(/\r\n|\r|\n/);
  const newLines = updated.split(/\r\n|\r|\n/);

  // Guard against O(N*M) memory blowup on very large files
  if (oldLines.length * newLines.length > 350000) {
    return [
      ...oldLines.slice(0, 80).map((text, idx) => ({ type: "remove" as const, text, oldLine: idx + 1 })),
      ...newLines.slice(0, 80).map((text, idx) => ({ type: "add" as const, text, newLine: idx + 1 })),
    ];
  }

  const m = oldLines.length;
  const n = newLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({ type: "context", text: oldLines[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: "remove", text: oldLines[i], oldLine: i + 1 });
      i++;
    } else {
      result.push({ type: "add", text: newLines[j], newLine: j + 1 });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: "remove", text: oldLines[i], oldLine: i + 1 });
    i++;
  }
  while (j < n) {
    result.push({ type: "add", text: newLines[j], newLine: j + 1 });
    j++;
  }

  return result;
}

export async function buildPatchedZipBlob(
  project: ParsedProject,
  patchesToApply: PatchOperation[]
): Promise<{ blob: Blob; filename: string }> {
  const zip = await JSZip.loadAsync(project.rawBuffer);

  for (const patch of patchesToApply) {
    if (patch.action === "delete") {
      zip.remove(patch.path);
    } else {
      zip.file(patch.path, patch.updatedContent);
    }
  }

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const baseName = project.archiveName.replace(/\.zip$/i, "");
  return { blob, filename: `${baseName}-patched.zip` };
}
