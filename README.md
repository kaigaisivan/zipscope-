# ZipScope

ZipScope is a full-stack web application for inspecting zipped software projects directly in the browser. Drop any `.zip` codebase archive to explore its directory tree, search across files, audit dependencies and manifests, run an AI-powered architecture and security review, preview automated code patches, and download a cleaned archive.

## Features

- **Client-Side Archive Extraction**: Unpacks `.zip` archives in memory with `JSZip` while skipping generated or noisy directories (`node_modules`, `.git`, `__MACOSX`).
- **Project Overview & Language Breakdown**: Calculates file counts, line totals, byte-weighted language distribution, detected entry points, and configuration files.
- **Interactive Code Explorer**: Browse the file tree, inspect source files with line numbers, preview images, and search across file paths and contents.
- **Dependency & Manifest Inspector**: Parses `package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`, and `.env.example` manifests to surface dependencies, scripts, and environment keys.
- **AI Architecture & Security Review**: Analyzes project structure and key source files via server-side Gemini API endpoints (`/api/analyze`) to produce structured architecture summaries, key modules, and severity-calibrated findings.
- **Interactive Codebase Q&A**: Ask follow-up questions about the archive or a focused file (`/api/ask`).
- **Automated Hygiene & Security Patching**: Removes committed `.env` files, nested archives, and empty files, hardens `.gitignore`, generates per-file code fixes (`/api/patch`) with line-by-line diff previews, and exports a patched `.zip` archive or Markdown report.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons, Motion, JSZip
- **Backend**: Node.js, Express, `@google/genai`

## Project Structure

```text
├── server.ts                 # Express server, Vite dev middleware, and Gemini API routes
├── render.yaml               # Render web service Blueprint configuration
├── .env.example              # Environment variable template
└── src/
    ├── App.tsx               # Main workspace state and archive lifecycle
    ├── types/archive.ts      # Archive, analysis, and patch TypeScript types
    ├── utils/zipParser.ts    # Zip parsing, language stats, diffing, and patched zip export
    └── components/
        ├── DropzoneHero.tsx      # Drag-and-drop archive loader and sample project trigger
        ├── FileTreeSidebar.tsx   # Collapsible file tree and search sidebar
        ├── OverviewView.tsx      # Metrics, language chart, and entry point summary
        ├── ExplorerView.tsx      # File viewer and cross-file search
        ├── DependenciesView.tsx  # Parsed manifests, scripts, and package inventory
        ├── AnalysisView.tsx      # AI findings, Q&A chat, and Markdown export
        └── PatchPanel.tsx        # Diff review and patched .zip download
```

## Getting Started

### Prerequisites

- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`) for AI analysis, Q&A, and automated patching

### Environment Variables

Copy `.env.example` to `.env` and set your key:

```env
GEMINI_API_KEY="your_gemini_api_key"
```

### Run Locally

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

### Build for Production

```bash
npm run build
NODE_ENV=production npx tsx server.ts
```

### API Endpoints

- `GET /api/health` — Returns server status and whether `GEMINI_API_KEY` is configured.
- `POST /api/analyze` — Generates a structured architecture and security review from a project digest.
- `POST /api/ask` — Answers questions grounded in the project digest and optional focused file.
- `POST /api/patch` — Generates per-file remediation patches for flagged files.
