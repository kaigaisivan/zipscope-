import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type { GenerateContentParameters, GenerateContentResponse } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface DigestFileInput {
  path: string;
  size: number;
  lines: number;
  content: string;
  isTarget?: boolean;
}

interface AnalyzeRequestBody {
  archiveName: string;
  totalFiles: number;
  totalLines: number;
  totalBytes: number;
  languages: Array<{ language: string; files: number; lines: number; bytes: number }>;
  fileTreeSummary: string;
  manifestFiles: DigestFileInput[];
  keySourceFiles: DigestFileInput[];
}

interface AskRequestBody {
  archiveName: string;
  fileTreeSummary: string;
  manifestFiles: DigestFileInput[];
  keySourceFiles: DigestFileInput[];
  focusedFile?: DigestFileInput | null;
  question: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
}

interface PatchRequestBody {
  archiveName: string;
  findings: Array<{
    severity: string;
    category: string;
    title: string;
    description: string;
    affectedPath: string;
    recommendation: string;
  }>;
  fileTreeSummary: string;
  files: DigestFileInput[];
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI architecture analysis."
    ) as Error & { status?: number; code?: string };
    err.status = 400;
    err.code = "MISSING_API_KEY";
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatDigestContext(payload: {
  archiveName: string;
  fileTreeSummary: string;
  manifestFiles: DigestFileInput[];
  keySourceFiles: DigestFileInput[];
  focusedFile?: DigestFileInput | null;
}): string {
  const parts: string[] = [];
  parts.push(`Archive Name: ${payload.archiveName}`);
  parts.push(`\n--- FILE TREE ---\n${payload.fileTreeSummary}`);

  if (payload.manifestFiles?.length) {
    parts.push("\n--- MANIFEST & CONFIGURATION FILES ---");
    for (const file of payload.manifestFiles) {
      parts.push(`\n[FILE: ${file.path}] (${file.lines} lines, ${file.size} bytes)\n${file.content}`);
    }
  }

  if (payload.keySourceFiles?.length) {
    parts.push("\n--- KEY SOURCE & DOCUMENTATION FILES ---");
    for (const file of payload.keySourceFiles) {
      parts.push(`\n[FILE: ${file.path}] (${file.lines} lines, ${file.size} bytes)\n${file.content}`);
    }
  }

  if (payload.focusedFile) {
    parts.push(
      `\n--- CURRENTLY FOCUSED FILE ---\n[FILE: ${payload.focusedFile.path}] (${payload.focusedFile.lines} lines)\n${payload.focusedFile.content}`
    );
  }

  return parts.join("\n");
}

function unwrapErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed.error === "object" && parsed.error?.message) {
        return parsed.error.message;
      }
      if (typeof parsed.error === "string") {
        return parsed.error;
      }
      if (parsed.message) {
        return parsed.message;
      }
    } catch {
      // fall through
    }
  }
  return trimmed;
}

function extractApiError(error: unknown): { status: number; message: string; code: string } {
  const err = error as { status?: number; code?: string; type?: string; message?: string };
  const rawMessage = unwrapErrorMessage(err?.message || "Unexpected server error during analysis.");

  if (err?.type === "entity.too.large" || err?.status === 413) {
    return {
      status: 413,
      message: "Project digest payload exceeded the server request limit.",
      code: "PAYLOAD_TOO_LARGE",
    };
  }
  if (err?.code === "MISSING_API_KEY") {
    return { status: 400, message: rawMessage, code: "MISSING_API_KEY" };
  }
  if (rawMessage.includes("API_KEY_INVALID") || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: 401,
      message: "Gemini API key was rejected. Please verify your key in Settings > Secrets.",
      code: "API_KEY_INVALID",
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || err?.status === 429) {
    return {
      status: 429,
      message: "Gemini API rate limit or quota reached. Wait a moment and retry, or check Settings > Secrets.",
      code: "RESOURCE_EXHAUSTED",
    };
  }
  if (err?.code === "REQUEST_TIMEOUT") {
    return {
      status: 408,
      message: "The AI model took too long to respond. Please try again.",
      code: "REQUEST_TIMEOUT",
    };
  }
  if (err?.status === 503 || rawMessage.includes("high demand") || rawMessage.includes("UNAVAILABLE")) {
    return {
      status: 500,
      message: "The AI analysis service is temporarily experiencing high demand. Please retry in a few seconds.",
      code: "SERVICE_UNAVAILABLE",
    };
  }
  const safeStatus =
    err?.status && err.status >= 400 && err.status < 600 && ![403, 502, 503, 504].includes(err.status)
      ? err.status
      : 500;
  return {
    status: safeStatus,
    message: rawMessage,
    code: err?.code || "ANALYSIS_FAILED",
  };
}

function safeParseModelJson<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? "{}").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return JSON.parse(cleaned) as T;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error("Request timed out waiting for AI model response.") as Error & {
        status?: number;
        code?: string;
      };
      err.status = 504;
      err.code = "REQUEST_TIMEOUT";
      reject(err);
    }, timeoutMs);

    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isTransientOrTimeout(error: unknown): boolean {
  const err = error as { status?: number; code?: string; message?: string };
  const msg = err?.message || "";
  return (
    err?.code === "REQUEST_TIMEOUT" ||
    err?.status === 503 ||
    err?.status === 504 ||
    err?.status === 429 ||
    err?.status === 500 ||
    msg.includes("503") ||
    msg.includes("high demand") ||
    msg.includes("UNAVAILABLE")
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string, thinkingLevel: ThinkingLevel) => GenerateContentParameters,
  timeoutMs = 15000
): Promise<GenerateContentResponse> {
  const fallbackTimeoutMs = Math.max(timeoutMs + 10000, 25000);
  // Primary: gemini-4-hydrogen (fast, high quality)
  try {
    return await withTimeout(
      ai.models.generateContent(buildParams("gemini-4-hydrogen", ThinkingLevel.LOW)),
      timeoutMs
    );
  } catch (primaryErr) {
    if (!isTransientOrTimeout(primaryErr)) {
      throw primaryErr;
    }
    // Fallback: gemini-3.1-flash-lite avoids hydrogen demand spikes and proxy timeouts
    try {
      return await withTimeout(
        ai.models.generateContent(buildParams("gemini-3.1-flash-lite", ThinkingLevel.MINIMAL)),
        fallbackTimeoutMs
      );
    } catch (fallbackErr) {
      if (!isTransientOrTimeout(fallbackErr)) {
        throw fallbackErr;
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
      return await withTimeout(
        ai.models.generateContent(buildParams("gemini-3.1-flash-lite", ThinkingLevel.MINIMAL)),
        fallbackTimeoutMs
      );
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  app.post("/api/analyze", async (req, res) => {
    try {
      const body = req.body as AnalyzeRequestBody;
      if (!body || !body.archiveName || !body.fileTreeSummary) {
        res.status(400).json({ error: "Invalid project archive payload.", code: "INVALID_PAYLOAD" });
        return;
      }

      const ai = getAiClient();
      const digest = formatDigestContext(body);
      const statsSummary = `Total files: ${body.totalFiles}, Total lines: ${body.totalLines}, Uncompressed bytes: ${body.totalBytes}\nLanguages: ${body.languages
        .slice(0, 10)
        .map((l) => `${l.language} (${l.files} files, ${l.lines} lines)`)
        .join(", ")}`;

      const response = await generateWithFallback(
        ai,
        (model, thinkingLevel) => ({
          model,
          contents: `Analyze this extracted project archive thoroughly and accurately based strictly on the provided tree, manifests, and source files.\n\n${statsSummary}\n\n${digest}`,
          config: {
            thinkingConfig: { thinkingLevel },
            systemInstruction:
              "You are a principal software architect reviewing a user's zipped project codebase. Be concrete, cite exact file paths and package names observed in the digest, never invent files or symbols not present, and calibrate severities strictly: (1) Do NOT flag .env.example or .env.template files for containing standard placeholder keys—only flag committed .env files or real hardcoded secrets/credentials in code. (2) Do NOT flag Express 4.x or Mongoose 6.x/7.x version numbers, or standard Vite dev server proxies (like http://localhost:5000 in vite.config.js), as security bugs. (3) If admin authentication reads ADMIN_USERNAME/ADMIN_PASSWORD from process.env with no hardcoded default fallbacks and fails closed when unset, treat moving it to a database Admin model as an optional 'Note' or 'Low' improvement—NEVER 'High' or 'Medium'. (4) Reserve High severity strictly for real exploitable vulnerabilities or broken production behavior (hardcoded plaintext passwords/keys in source, committed .env, unauthenticated admin/write routes, injection, or skipped webhook verification). (5) Assign Medium only for real security/reliability gaps (e.g., tokens in query strings, missing env guards, dev-mode auth bypasses), and Low/Note for minor hygiene or optional improvements.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                projectType: {
                  type: Type.STRING,
                  description: "Concise classification such as Full-Stack React + Express App, Python CLI, Static Site, etc.",
                },
                executiveSummary: {
                  type: Type.STRING,
                  description: "Clear 2-4 sentence overview of what this project does, how it is structured, and its current maturity.",
                },
                techStack: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      category: { type: Type.STRING },
                      role: { type: Type.STRING },
                    },
                    required: ["name", "category", "role"],
                  },
                },
                architectureOverview: {
                  type: Type.STRING,
                  description: "Detailed paragraph explaining entry points, folder organization, state/data flow, and build setup.",
                },
                keyModules: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      responsibility: { type: Type.STRING },
                    },
                    required: ["path", "responsibility"],
                  },
                },
                findings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      severity: {
                        type: Type.STRING,
                        description: "One of: High, Medium, Low, Note",
                      },
                      category: {
                        type: Type.STRING,
                        description: "e.g. Security, Architecture, Dependencies, Error Handling, Build Config",
                      },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      affectedPath: { type: Type.STRING },
                      recommendation: { type: Type.STRING },
                    },
                    required: ["severity", "category", "title", "description", "affectedPath", "recommendation"],
                  },
                },
                nextSteps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                "projectType",
                "executiveSummary",
                "techStack",
                "architectureOverview",
                "keyModules",
                "findings",
                "nextSteps",
              ],
            },
          },
        }),
        13000
      );

      const parsed = safeParseModelJson<Record<string, unknown>>(response.text);
      res.json({ analysis: parsed });
    } catch (error) {
      const { status, message, code } = extractApiError(error);
      res.status(status).json({ error: message, code });
    }
  });

  app.post("/api/ask", async (req, res) => {
    try {
      const body = req.body as AskRequestBody;
      if (!body || !body.question?.trim() || !body.fileTreeSummary) {
        res.status(400).json({ error: "A question and project context are required.", code: "INVALID_PAYLOAD" });
        return;
      }

      const ai = getAiClient();
      const digest = formatDigestContext(body);
      const historyText = (body.history || [])
        .slice(-6)
        .map((turn) => `${turn.role === "user" ? "User" : "Architect"}: ${turn.text}`)
        .join("\n");

      const prompt = [
        digest,
        historyText ? `\n--- RECENT CONVERSATION ---\n${historyText}` : "",
        `\n--- USER QUESTION ---\n${body.question.trim()}`,
      ]
        .filter(Boolean)
        .join("\n");

      const response = await generateWithFallback(
        ai,
        (model, thinkingLevel) => ({
          model,
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel },
            systemInstruction:
              "You are an expert code analyst answering questions about the user's uploaded project archive. Reference exact file paths and symbol names from the provided digest. If a detail is inside a file that wasn't included in the digest snippet, clearly state that rather than guessing.",
          },
        }),
        12000
      );

      res.json({ answer: (response.text ?? "").trim() });
    } catch (error) {
      const { status, message, code } = extractApiError(error);
      res.status(status).json({ error: message, code });
    }
  });

  app.post("/api/patch", async (req, res) => {
    try {
      const body = req.body as PatchRequestBody;
      if (!body || !body.archiveName || !Array.isArray(body.findings) || !Array.isArray(body.files)) {
        res.status(400).json({ error: "Invalid patch request payload.", code: "INVALID_PAYLOAD" });
        return;
      }

      const targetFiles = body.files.filter((f) => f.isTarget !== false).slice(0, 6);
      if (targetFiles.length === 0) {
        res.json({ patches: [] });
        return;
      }

      const ai = getAiClient();
      const contextFiles = body.files.filter((f) => f.isTarget === false).slice(0, 5);
      const contextText = contextFiles
        .map((f) => `[CONTEXT FILE: ${f.path}]\n${f.content}`)
        .join("\n\n");

      const patchSingleFile = async (targetFile: DigestFileInput) => {
        const lowerTarget = targetFile.path.toLowerCase();
        const targetBase = lowerTarget.split("/").pop() || lowerTarget;
        const relatedFindings = body.findings.filter((f) => {
          const ap = (f.affectedPath || "").toLowerCase();
          return (
            ap === lowerTarget ||
            lowerTarget.endsWith(`/${ap}`) ||
            ap.endsWith(`/${targetBase}`)
          );
        });
        const activeFindings = relatedFindings.length > 0 ? relatedFindings : body.findings;

        const findingsText = activeFindings
          .map(
            (f, i) =>
              `${i + 1}. [${f.severity}] ${f.title}\n   Issue: ${f.description}\n   Recommendation: ${f.recommendation}`
          )
          .join("\n");

        const prompt = [
          `Archive: ${body.archiveName}`,
          `Target file to patch: ${targetFile.path}`,
          `\n--- FINDINGS FOR THIS FILE ---\n${findingsText}`,
          contextText ? `\n--- SUPPORTING CONTEXT FILES (READ-ONLY) ---\n${contextText}` : "",
          `\n--- FULL SOURCE OF TARGET FILE (${targetFile.path}) ---\n${targetFile.content}`,
        ]
          .filter(Boolean)
          .join("\n");

        const response = await generateWithFallback(
          ai,
          (model, thinkingLevel) => ({
            model,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel },
              systemInstruction:
                "You are a senior software security engineer patching a single source file. Rules: (1) Output COMPLETE, syntactically valid replacement code in updatedContent—NEVER omit lines with placeholders like '// ... rest of code'. (2) Preserve existing exports, module style (CommonJS vs ESM), and unrelated functionality. (3) Do NOT introduce new npm packages not already in package.json. (4) Fail closed on all security checks: never skip secret/callback verification in dev mode; return 503 or 401/403 if required secrets are missing. (5) Do NOT add ad-hoc in-memory rate-limit Maps unless requested. (6) If no change is actually needed for this file, set changed=false and updatedContent=''.",
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  changed: { type: Type.BOOLEAN },
                  findingTitle: { type: Type.STRING },
                  severity: {
                    type: Type.STRING,
                    description: "One of: High, Medium, Low, Note",
                  },
                  summary: {
                    type: Type.STRING,
                    description: "1-2 sentence explanation of the exact fix applied.",
                  },
                  updatedContent: {
                    type: Type.STRING,
                    description: "Complete updated content for the target file, or empty string if unchanged.",
                  },
                },
                required: ["changed", "findingTitle", "severity", "summary", "updatedContent"],
              },
            },
          }),
          8500
        );

        const result = safeParseModelJson<{
          changed?: boolean;
          findingTitle?: string;
          severity?: string;
          summary?: string;
          updatedContent?: string;
        }>(response.text);

        if (!result.changed || !result.updatedContent?.trim()) {
          return null;
        }

        return {
          action: "update" as const,
          path: targetFile.path,
          findingTitle: result.findingTitle || activeFindings[0]?.title || "Automated fix",
          severity: result.severity || activeFindings[0]?.severity || "Medium",
          summary: result.summary || "Applied automated remediation.",
          updatedContent: result.updatedContent,
        };
      };

      const settled = await Promise.allSettled(targetFiles.map(patchSingleFile));
      const patches = settled
        .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof patchSingleFile>>> => r.status === "fulfilled")
        .map((r) => r.value)
        .filter((p): p is NonNullable<typeof p> => p !== null);

      if (patches.length === 0 && settled.every((r) => r.status === "rejected")) {
        const firstErr = (settled[0] as PromiseRejectedResult).reason;
        throw firstErr;
      }

      res.json({ patches });
    } catch (error) {
      const { status, message, code } = extractApiError(error);
      res.status(status).json({ error: message, code });
    }
  });

  // Ensure unmatched /api/* routes always return JSON instead of HTML fallback
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found.", code: "NOT_FOUND" });
  });

  // Always return JSON for Express middleware errors (e.g. PayloadTooLargeError, JSON parse errors)
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith("/api/")) {
      const { status, message, code } = extractApiError(err);
      res.status(status).json({ error: message, code });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ZipScope server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
