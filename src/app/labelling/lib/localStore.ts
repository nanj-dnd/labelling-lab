import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type GeneralProject,
  type GeneralProjectSummary,
  makeId,
  normalizeGeneralProject,
  summarizeGeneralProject,
} from "./general-schema";

export interface StoredMediaMeta {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

export class LocalStoreError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,96}$/;

export function resolveDataDir(overrideDir?: string): string {
  return overrideDir || process.env.LABEL_LAB_DATA_DIR || path.join(process.cwd(), ".label-lab-data");
}

export function assertSafeId(value: string, label = "id"): string {
  if (!SAFE_ID_PATTERN.test(value)) {
    throw new LocalStoreError(400, `Invalid ${label}.`);
  }
  return value;
}

function projectDir(dataDir: string, projectId: string): string {
  const safeId = assertSafeId(projectId, "project id");
  return path.join(dataDir, safeId);
}

function projectFilePath(dataDir: string, projectId: string): string {
  return path.join(projectDir(dataDir, projectId), "project.json");
}

function mediaDirPath(dataDir: string, projectId: string): string {
  return path.join(projectDir(dataDir, projectId), "media");
}

export async function listLocalProjects(
  dataDir = resolveDataDir(),
): Promise<GeneralProjectSummary[]> {
  let entries;
  try {
    entries = await readdir(dataDir, { withFileTypes: true });
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw caught;
  }

  const summaries: GeneralProjectSummary[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID_PATTERN.test(entry.name)) continue;
    try {
      const raw = await readFile(projectFilePath(dataDir, entry.name), "utf8");
      const project = normalizeGeneralProject(JSON.parse(raw));
      summaries.push(summarizeGeneralProject(project));
    } catch {
      // Skip unreadable or partial directories without breaking the project list.
    }
  }

  return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getLocalProject(
  projectId: string,
  dataDir = resolveDataDir(),
): Promise<GeneralProject> {
  const filePath = projectFilePath(dataDir, projectId);
  try {
    const raw = await readFile(filePath, "utf8");
    return normalizeGeneralProject(JSON.parse(raw));
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code === "ENOENT") {
      throw new LocalStoreError(404, "Project not found.");
    }
    throw caught;
  }
}

export async function createLocalProject(
  input: unknown,
  dataDir = resolveDataDir(),
): Promise<GeneralProject> {
  const normalized = normalizeGeneralProject(input);
  const safeId = SAFE_ID_PATTERN.test(normalized.id) ? normalized.id : makeId("proj");
  const now = new Date().toISOString();
  const project: GeneralProject = {
    ...normalized,
    id: safeId,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };

  const dir = projectDir(dataDir, safeId);
  await mkdir(mediaDirPath(dataDir, safeId), { recursive: true });
  await writeFile(path.join(dir, "project.json"), JSON.stringify(project, null, 2), "utf8");
  return project;
}

export async function updateLocalProject(
  projectId: string,
  incoming: unknown,
  dataDir = resolveDataDir(),
): Promise<GeneralProject> {
  const existing = await getLocalProject(projectId, dataDir);
  const candidate = normalizeGeneralProject({
    ...(incoming && typeof incoming === "object" ? incoming : {}),
    id: existing.id,
  });

  const requestedRevision =
    incoming && typeof incoming === "object" && "revision" in incoming
      ? Number((incoming as { revision?: unknown }).revision)
      : existing.revision;

  if (Number.isFinite(requestedRevision) && requestedRevision !== existing.revision) {
    throw new LocalStoreError(
      409,
      `Revision conflict: expected ${existing.revision}, received ${requestedRevision}. Reload the project before saving.`,
    );
  }

  const next: GeneralProject = {
    ...candidate,
    id: existing.id,
    createdAt: existing.createdAt,
    revision: existing.revision + 1,
    updatedAt: new Date().toISOString(),
  };

  await writeFile(
    projectFilePath(dataDir, existing.id),
    JSON.stringify(next, null, 2),
    "utf8",
  );
  return next;
}

export async function deleteLocalProject(
  projectId: string,
  dataDir = resolveDataDir(),
): Promise<void> {
  const dir = projectDir(dataDir, projectId);
  await rm(dir, { recursive: true, force: true });
}

export async function saveLocalMedia(
  projectId: string,
  options: {
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
    mediaId?: string;
  },
  dataDir = resolveDataDir(),
): Promise<StoredMediaMeta> {
  await getLocalProject(projectId, dataDir);
  const mediaId = options.mediaId
    ? assertSafeId(options.mediaId, "media id")
    : makeId("media");
  const mediaDir = mediaDirPath(dataDir, projectId);
  await mkdir(mediaDir, { recursive: true });

  const sha256 = createHash("sha256").update(options.bytes).digest("hex");
  const meta: StoredMediaMeta = {
    id: mediaId,
    filename: path.basename(options.filename || "media"),
    mimeType: options.mimeType || "application/octet-stream",
    sizeBytes: options.bytes.byteLength,
    sha256,
    createdAt: new Date().toISOString(),
  };

  await writeFile(path.join(mediaDir, mediaId), options.bytes);
  await writeFile(path.join(mediaDir, `${mediaId}.meta.json`), JSON.stringify(meta, null, 2), "utf8");
  return meta;
}

export async function getLocalMediaInfo(
  projectId: string,
  mediaId: string,
  dataDir = resolveDataDir(),
): Promise<{ filePath: string; meta: StoredMediaMeta; sizeBytes: number }> {
  const safeProjectId = assertSafeId(projectId, "project id");
  const safeMediaId = assertSafeId(mediaId, "media id");
  const mediaDir = mediaDirPath(dataDir, safeProjectId);
  const filePath = path.join(mediaDir, safeMediaId);
  const metaPath = path.join(mediaDir, `${safeMediaId}.meta.json`);

  try {
    const [fileStat, rawMeta] = await Promise.all([
      stat(filePath),
      readFile(metaPath, "utf8").catch(() => null),
    ]);
    const meta: StoredMediaMeta = rawMeta
      ? (JSON.parse(rawMeta) as StoredMediaMeta)
      : {
          id: safeMediaId,
          filename: safeMediaId,
          mimeType: "application/octet-stream",
          sizeBytes: fileStat.size,
          sha256: "",
          createdAt: fileStat.birthtime.toISOString(),
        };
    return { filePath, meta, sizeBytes: fileStat.size };
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code === "ENOENT") {
      throw new LocalStoreError(404, "Media file not found.");
    }
    throw caught;
  }
}

export async function deleteLocalMedia(
  projectId: string,
  mediaId: string,
  dataDir = resolveDataDir(),
): Promise<void> {
  const safeProjectId = assertSafeId(projectId, "project id");
  const safeMediaId = assertSafeId(mediaId, "media id");
  const mediaDir = mediaDirPath(dataDir, safeProjectId);
  await Promise.all([
    rm(path.join(mediaDir, safeMediaId), { force: true }),
    rm(path.join(mediaDir, `${safeMediaId}.meta.json`), { force: true }),
  ]);
}

export function parseByteRange(
  rangeHeader: string | null,
  totalBytes: number,
): { start: number; end: number } | null {
  if (!rangeHeader || totalBytes <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    const suffixLength = Number(rawEnd);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, totalBytes - suffixLength);
    return { start, end: totalBytes - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(totalBytes - 1, Number(rawEnd)) : totalBytes - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalBytes || end < start) {
    throw new LocalStoreError(416, "Requested range not satisfiable.");
  }
  return { start, end };
}
