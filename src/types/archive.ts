export type FileCategory = "code" | "config" | "docs" | "asset" | "binary";

export interface ZipFileEntry {
  path: string;
  name: string;
  dir: string;
  size: number;
  compressedSize: number;
  extension: string;
  language: string;
  category: FileCategory;
  isText: boolean;
  isImage: boolean;
  lines: number;
  content: string | null;
  blobUrl: string | null;
  mimeType: string;
}

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
  file?: ZipFileEntry;
  totalFiles: number;
  totalSize: number;
}

export interface LanguageStat {
  language: string;
  files: number;
  lines: number;
  bytes: number;
  percent: number;
  color: string;
}

export interface DependencyItem {
  name: string;
  version: string;
  scope: "runtime" | "dev" | "peer" | "python" | "rust" | "go";
  sourceFile: string;
}

export interface NpmScript {
  name: string;
  command: string;
}

export interface EnvVarEntry {
  key: string;
  sampleValue: string;
  sourceFile: string;
}

export interface ParsedProject {
  archiveName: string;
  archiveSizeBytes: number;
  rawBuffer: ArrayBuffer;
  parsedAt: string;
  files: ZipFileEntry[];
  skippedVendorCount: number;
  tree: TreeNode;
  totalFiles: number;
  totalDirectories: number;
  totalLines: number;
  totalUncompressedBytes: number;
  languages: LanguageStat[];
  dependencies: DependencyItem[];
  scripts: NpmScript[];
  envVars: EnvVarEntry[];
  frameworks: string[];
  entryPoints: ZipFileEntry[];
  largestFiles: ZipFileEntry[];
}

export interface AiTechStackItem {
  name: string;
  category: string;
  role: string;
}

export interface AiKeyModule {
  path: string;
  responsibility: string;
}

export interface AiFinding {
  severity: "High" | "Medium" | "Low" | "Note";
  category: string;
  title: string;
  description: string;
  affectedPath: string;
  recommendation: string;
}

export interface AiAnalysisResult {
  projectType: string;
  executiveSummary: string;
  techStack: AiTechStackItem[];
  architectureOverview: string;
  keyModules: AiKeyModule[];
  findings: AiFinding[];
  nextSteps: string[];
}

export interface PatchOperation {
  id: string;
  action: "update" | "create" | "delete";
  path: string;
  findingTitle: string;
  severity: "High" | "Medium" | "Low" | "Note";
  summary: string;
  originalContent: string | null;
  updatedContent: string;
}

export interface DiffLine {
  type: "context" | "add" | "remove";
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface AskMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  focusedPath?: string;
}

export type WorkspaceTab = "overview" | "explorer" | "dependencies" | "analysis";
