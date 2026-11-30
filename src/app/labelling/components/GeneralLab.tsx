"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  MODALITY_META,
  MODALITIES,
  emptyItemAnnotation,
  formatBytesCompact,
  makeId,
  normalizeGeneralProject,
  type DatasetItem,
  type GeneralProject,
  type GeneralProjectSummary,
  type ItemAnnotation,
  type Modality,
} from "../lib/general-schema";
import {
  STARTER_TEMPLATES,
  createProjectFromTemplate,
} from "../lib/templates";
import {
  computeProjectMetrics,
  isItemTouched,
  validateGeneralProject,
} from "../lib/general-validation";
import {
  parseDelimitedText,
  parseJsonlOrJson,
  parseProjectBundleJson,
  recordsToDatasetItems,
} from "../lib/general-import";
import {
  exportCocoJson,
  exportGeneralCsv,
  exportGeneralJsonl,
  exportProjectBundleJson,
} from "../lib/general-export";
import {
  buildSampleTabularItems,
  buildSampleTextItems,
  generateSampleAudioFile,
  generateSampleImageFiles,
  generateSampleVideoFile,
} from "../lib/sample-datasets";
import { SchemaBuilder } from "./SchemaBuilder";
import { AnnotationInspector } from "./AnnotationInspector";
import { ImageAnnotator } from "./ImageAnnotator";
import { VideoAnnotator } from "./VideoAnnotator";
import { TextAnnotator } from "./TextAnnotator";
import { AudioAnnotator } from "./AudioAnnotator";
import { TabularAnnotator } from "./TabularAnnotator";

type GeneralStep = "setup" | "dataset" | "annotate" | "review";
type QueueFilter = "all" | "untouched" | "issues" | "ready";

interface GeneralLabProps {
  storageMode: "local" | "remote";
  onSwitchToRemote: () => void;
  onOpenAmpCricketPreset: () => void;
  onExit?: () => void | Promise<void>;
}

const STEPS: { id: GeneralStep; number: string; label: string }[] = [
  { id: "setup", number: "01", label: "Setup & schema" },
  { id: "dataset", number: "02", label: "Dataset queue" },
  { id: "annotate", number: "03", label: "Annotate" },
  { id: "review", number: "04", label: "Review & export" },
];

function sanitizeDownloadName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "label-lab-export"
  );
}

function triggerFileDownload(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function GeneralLab({
  storageMode,
  onSwitchToRemote,
  onOpenAmpCricketPreset,
  onExit,
}: GeneralLabProps) {
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const bundleInputRef = useRef<HTMLInputElement>(null);

  const [projects, setProjects] = useState<GeneralProjectSummary[]>([]);
  const [project, setProject] = useState<GeneralProject | null>(null);
  const [step, setStep] = useState<GeneralStep>("setup");
  const [selectedItemId, setSelectedItemId] = useState("");
  const [railFilter, setRailFilter] = useState<Modality | "all">("all");
  const [railSearch, setRailSearch] = useState("");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");

  // New project creation state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    STARTER_TEMPLATES[0].id,
  );
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectModality, setNewProjectModality] = useState<Modality>("image");
  const [newProjectAnnotator, setNewProjectAnnotator] = useState("");

  // Inline text / row creation state
  const [inlineName, setInlineName] = useState("");
  const [inlineBody, setInlineBody] = useState("");

  // Delete confirmation
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const activeTemplate =
    STARTER_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
    STARTER_TEMPLATES[0];

  const fetchProjects = useCallback(async () => {
    const res = await fetch("/api/local/projects");
    const payload = (await res.json()) as {
      projects?: GeneralProjectSummary[];
      error?: string;
    };
    if (!res.ok) throw new Error(payload.error ?? "Failed to load local projects.");
    setProjects(payload.projects ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/local/projects")
      .then(async (res) => {
        const payload = (await res.json()) as {
          projects?: GeneralProjectSummary[];
          error?: string;
        };
        if (!res.ok) throw new Error(payload.error ?? "Failed to load local projects.");
        if (!cancelled) setProjects(payload.projects ?? []);
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load projects.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const issues = useMemo(
    () => (project ? validateGeneralProject(project) : []),
    [project],
  );
  const blockers = useMemo(
    () => issues.filter((issue) => issue.severity === "blocker"),
    [issues],
  );
  const warnings = useMemo(
    () => issues.filter((issue) => issue.severity === "warning"),
    [issues],
  );
  const metrics = useMemo(
    () => (project ? computeProjectMetrics(project) : null),
    [project],
  );

  const blockerItemIds = useMemo(
    () =>
      new Set(
        blockers.filter((b) => b.itemId).map((b) => b.itemId!),
      ),
    [blockers],
  );

  const selectedItem = useMemo(() => {
    if (!project) return undefined;
    return (
      project.items.find((item) => item.id === selectedItemId) ??
      project.items[0]
    );
  }, [project, selectedItemId]);

  const selectedItemIndex = useMemo(() => {
    if (!project || !selectedItem) return -1;
    return project.items.findIndex((item) => item.id === selectedItem.id);
  }, [project, selectedItem]);

  const filteredRailProjects = useMemo(() => {
    return projects.filter((item) => {
      if (railFilter !== "all" && item.modality !== railFilter) return false;
      if (
        railSearch.trim() &&
        !`${item.name} ${item.description}`
          .toLowerCase()
          .includes(railSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [projects, railFilter, railSearch]);

  const filteredQueueItems = useMemo(() => {
    if (!project) return [];
    return project.items.filter((item) => {
      const touched = isItemTouched(item);
      const hasBlocker = blockerItemIds.has(item.id);
      if (queueFilter === "untouched") return !touched;
      if (queueFilter === "issues") return hasBlocker;
      if (queueFilter === "ready") return touched && !hasBlocker;
      return true;
    });
  }, [blockerItemIds, project, queueFilter]);

  function mutateProject(updater: (current: GeneralProject) => GeneralProject) {
    setProject((current) => (current ? updater(current) : current));
    setDirty(true);
  }

  async function persistProject(
    candidate: GeneralProject,
    nextStatus?: GeneralProject["status"],
  ): Promise<GeneralProject | null> {
    setIsSaving(true);
    setError("");
    try {
      const toSave: GeneralProject = {
        ...candidate,
        ...(nextStatus ? { status: nextStatus } : {}),
      };
      const res = await fetch(
        `/api/local/projects/${encodeURIComponent(candidate.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toSave),
        },
      );
      const payload = (await res.json()) as {
        project?: GeneralProject;
        error?: string;
      };
      if (!res.ok || !payload.project) {
        throw new Error(payload.error ?? "Could not save project.");
      }
      const saved = normalizeGeneralProject(payload.project);
      setProject(saved);
      setDirty(false);
      await fetchProjects();
      setNotice("Project saved to local workspace.");
      return saved;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  async function createNewProject() {
    setIsSaving(true);
    setError("");
    try {
      const template = activeTemplate;
      const draft = createProjectFromTemplate(template, {
        name: newProjectName.trim() || template.name,
        modality:
          template.id === "blank_custom"
            ? newProjectModality
            : template.modality,
        annotatorDefault: newProjectAnnotator.trim(),
      });
      const res = await fetch("/api/local/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const payload = (await res.json()) as {
        project?: GeneralProject;
        error?: string;
      };
      if (!res.ok || !payload.project) {
        throw new Error(payload.error ?? "Failed to create project.");
      }
      const created = normalizeGeneralProject(payload.project);
      setProject(created);
      setSelectedItemId("");
      setNewProjectName("");
      setDirty(false);
      setStep("dataset");
      await fetchProjects();
      setNotice("Project created. Add files, import rows, or load a sample batch.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create project.");
    } finally {
      setIsSaving(false);
    }
  }

  async function openProject(id: string) {
    if (dirty && !window.confirm("Discard unsaved changes and switch projects?")) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    setPendingDelete(false);
    try {
      const res = await fetch(`/api/local/projects/${encodeURIComponent(id)}`);
      const payload = (await res.json()) as {
        project?: GeneralProject;
        error?: string;
      };
      if (!res.ok || !payload.project) {
        throw new Error(payload.error ?? "Could not load project.");
      }
      const loaded = normalizeGeneralProject(payload.project);
      setProject(loaded);
      setSelectedItemId(loaded.items[0]?.id ?? "");
      setStep(loaded.items.length > 0 ? "annotate" : "dataset");
      setDirty(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load project.");
    } finally {
      setIsLoading(false);
    }
  }

  async function importBundleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setIsUploading(true);
    setError("");
    try {
      const raw = await file.text();
      const parsed = parseProjectBundleJson(raw);
      const freshProject: GeneralProject = {
        ...parsed,
        id: makeId("proj"),
        revision: 1,
      };
      const res = await fetch("/api/local/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(freshProject),
      });
      const payload = (await res.json()) as {
        project?: GeneralProject;
        error?: string;
      };
      if (!res.ok || !payload.project) {
        throw new Error(payload.error ?? "Could not import project bundle.");
      }
      const created = normalizeGeneralProject(payload.project);
      setProject(created);
      setSelectedItemId(created.items[0]?.id ?? "");
      setStep(created.items.length > 0 ? "annotate" : "setup");
      setDirty(false);
      await fetchProjects();
      setNotice(`Imported project "${created.name}" (${created.items.length} items).`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Bundle import failed.");
    } finally {
      setIsUploading(false);
    }
  }

  async function uploadMediaFiles(files: File[]) {
    if (!project || files.length === 0) return;
    setIsUploading(true);
    setError("");
    try {
      const addedItems: DatasetItem[] = [];
      let nextIndex =
        Math.max(0, ...project.items.map((item) => item.index)) + 1;

      for (const file of files) {
        const lower = file.name.toLowerCase();

        // Tabular or Text batch ingestion for CSV / TSV / JSON / JSONL / TXT
        if (
          (project.modality === "tabular" || project.modality === "text") &&
          (lower.endsWith(".csv") ||
            lower.endsWith(".tsv") ||
            lower.endsWith(".jsonl") ||
            lower.endsWith(".json") ||
            lower.endsWith(".txt") ||
            lower.endsWith(".md"))
        ) {
          const text = await file.text();
          if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
            const parsed = parseDelimitedText(
              text,
              lower.endsWith(".tsv") ? "\t" : ",",
            );
            const batch = recordsToDatasetItems(parsed.rows, {
              modality: project.modality,
              startIndex: nextIndex,
              annotator: project.annotatorDefault,
              reviewer: project.reviewerDefault,
              sourceFileName: file.name,
            });
            addedItems.push(...batch);
            nextIndex += batch.length;
          } else if (lower.endsWith(".json") || lower.endsWith(".jsonl")) {
            const records = parseJsonlOrJson(text);
            const batch = recordsToDatasetItems(records, {
              modality: project.modality,
              startIndex: nextIndex,
              annotator: project.annotatorDefault,
              reviewer: project.reviewerDefault,
              sourceFileName: file.name,
            });
            addedItems.push(...batch);
            nextIndex += batch.length;
          } else {
            addedItems.push({
              id: makeId("item"),
              index: nextIndex++,
              name: file.name,
              modality: project.modality,
              sourceType: "upload",
              content: project.modality === "text" ? text : undefined,
              record: project.modality === "tabular" ? { filename: file.name, text } : undefined,
              sizeBytes: file.size,
              annotation: emptyItemAnnotation(
                project.annotatorDefault,
                project.reviewerDefault,
              ),
            });
          }
          continue;
        }

        // Binary media upload (image / video / audio)
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(
          `/api/local/projects/${encodeURIComponent(project.id)}/media`,
          {
            method: "POST",
            body: formData,
          },
        );
        const payload = (await res.json()) as {
          media?: {
            id: string;
            filename: string;
            mimeType: string;
            sizeBytes: number;
            sha256: string;
          };
          url?: string;
          error?: string;
        };
        if (!res.ok || !payload.media || !payload.url) {
          throw new Error(payload.error ?? `Upload failed for ${file.name}.`);
        }

        addedItems.push({
          id: makeId("item"),
          index: nextIndex++,
          name: payload.media.filename,
          modality: project.modality,
          sourceType: "upload",
          mediaId: payload.media.id,
          mediaUrl: payload.url,
          mimeType: payload.media.mimeType,
          sizeBytes: payload.media.sizeBytes,
          sha256: payload.media.sha256,
          fps: project.modality === "video" ? 30 : undefined,
          annotation: emptyItemAnnotation(
            project.annotatorDefault,
            project.reviewerDefault,
          ),
        });
      }

      const nextProject: GeneralProject = {
        ...project,
        items: [...project.items, ...addedItems],
        status: project.status === "draft" ? "labeling" : project.status,
      };
      const saved = await persistProject(nextProject);
      if (saved && !selectedItemId && addedItems[0]) {
        setSelectedItemId(addedItems[0].id);
      }
      setNotice(`Added ${addedItems.length} item${addedItems.length === 1 ? "" : "s"} to dataset.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to add files.");
    } finally {
      setIsUploading(false);
    }
  }

  async function loadSampleBatch() {
    if (!project) return;
    setIsUploading(true);
    setError("");
    try {
      const nextIndex =
        Math.max(0, ...project.items.map((item) => item.index)) + 1;

      if (project.modality === "text") {
        const items = buildSampleTextItems(nextIndex);
        const saved = await persistProject({
          ...project,
          items: [...project.items, ...items],
          status: "labeling",
        });
        if (saved && items[0]) setSelectedItemId(items[0].id);
        setNotice("Loaded 3 sample text documents for NER & classification.");
      } else if (project.modality === "tabular") {
        const items = buildSampleTabularItems(nextIndex);
        const saved = await persistProject({
          ...project,
          items: [...project.items, ...items],
          status: "labeling",
        });
        if (saved && items[0]) setSelectedItemId(items[0].id);
        setNotice("Loaded 4 sample LLM evaluation rows.");
      } else if (project.modality === "image") {
        const files = await generateSampleImageFiles();
        await uploadMediaFiles(files);
      } else if (project.modality === "audio") {
        const wav = generateSampleAudioFile();
        await uploadMediaFiles([wav]);
      } else if (project.modality === "video") {
        const video = await generateSampleVideoFile();
        if (!video) {
          throw new Error(
            "This browser does not support WebM Canvas recording. Upload an MP4/MOV/WebM clip instead.",
          );
        }
        await uploadMediaFiles([video]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate sample batch.");
    } finally {
      setIsUploading(false);
    }
  }

  function addInlineItem() {
    if (!project) return;
    const raw = inlineBody.trim();
    if (!raw) {
      setError("Paste content or a JSON object first.");
      return;
    }
    setError("");
    const nextIndex =
      Math.max(0, ...project.items.map((item) => item.index)) + 1;

    if (project.modality === "tabular") {
      try {
        const records = parseJsonlOrJson(raw);
        const added = recordsToDatasetItems(records, {
          modality: "tabular",
          startIndex: nextIndex,
          annotator: project.annotatorDefault,
          reviewer: project.reviewerDefault,
        });
        mutateProject((cur) => ({
          ...cur,
          items: [...cur.items, ...added],
          status: cur.status === "draft" ? "labeling" : cur.status,
        }));
        if (added[0]) setSelectedItemId(added[0].id);
        setInlineName("");
        setInlineBody("");
        setNotice(`Added ${added.length} tabular record(s).`);
      } catch {
        setError("For tabular items, paste valid JSON, JSONL lines, or upload a CSV/TSV.");
      }
      return;
    }

    const created: DatasetItem = {
      id: makeId("item"),
      index: nextIndex,
      name: inlineName.trim() || `Document ${nextIndex}`,
      modality: "text",
      sourceType: "inline",
      content: raw,
      sizeBytes: raw.length,
      annotation: emptyItemAnnotation(
        project.annotatorDefault,
        project.reviewerDefault,
      ),
    };
    mutateProject((cur) => ({
      ...cur,
      items: [...cur.items, created],
      status: cur.status === "draft" ? "labeling" : cur.status,
    }));
    setSelectedItemId(created.id);
    setInlineName("");
    setInlineBody("");
    setNotice(`Added "${created.name}".`);
  }

  function patchItemAnnotation(itemId: string, patch: Partial<ItemAnnotation>) {
    mutateProject((cur) => ({
      ...cur,
      items: cur.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              annotation: {
                ...item.annotation,
                ...patch,
                fields: patch.fields
                  ? { ...item.annotation.fields, ...patch.fields }
                  : item.annotation.fields,
                updatedAt: new Date().toISOString(),
              },
            }
          : item,
      ),
    }));
  }

  function patchItemMetadata(
    itemId: string,
    patch: Partial<Pick<DatasetItem, "width" | "height" | "durationMs" | "fps">>,
  ) {
    setProject((cur) =>
      cur
        ? {
            ...cur,
            items: cur.items.map((item) =>
              item.id === itemId ? { ...item, ...patch } : item,
            ),
          }
        : cur,
    );
  }

  async function removeItem(item: DatasetItem) {
    if (!project) return;
    if (!window.confirm(`Remove item #${item.index} (${item.name})?`)) return;
    if (item.mediaId) {
      await fetch(
        `/api/local/projects/${encodeURIComponent(project.id)}/media/${encodeURIComponent(item.mediaId)}`,
        { method: "DELETE" },
      ).catch(() => undefined);
    }
    const nextItems = project.items.filter((i) => i.id !== item.id);
    const updated = { ...project, items: nextItems };
    setProject(updated);
    if (selectedItemId === item.id) {
      setSelectedItemId(nextItems[0]?.id ?? "");
    }
    await persistProject(updated);
  }

  async function saveAndAdvance() {
    if (!project || !selectedItem) return;
    const saved = await persistProject(project);
    if (!saved) return;
    const idx = saved.items.findIndex((i) => i.id === selectedItem.id);
    if (idx >= 0 && idx + 1 < saved.items.length) {
      setSelectedItemId(saved.items[idx + 1].id);
    }
  }

  async function finaliseProject() {
    if (!project) return;
    if (blockers.length > 0) {
      setStep("review");
      setError(`Resolve ${blockers.length} QA blocker(s) before marking complete.`);
      return;
    }
    await persistProject(project, "complete");
  }

  async function confirmDeleteProject() {
    if (!project || deleteConfirmText !== "DELETE") return;
    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/local/projects/${encodeURIComponent(project.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Could not delete project.");
      setProject(null);
      setPendingDelete(false);
      setDeleteConfirmText("");
      setDirty(false);
      await fetchProjects();
      setNotice("Project deleted from local workspace.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Delete failed.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleExport(format: "jsonl" | "csv" | "coco" | "bundle", draft: boolean) {
    if (!project) return;
    if (!draft && blockers.length > 0 && format !== "bundle") {
      setError("Resolve all QA blockers before exporting a validated dataset.");
      setStep("review");
      return;
    }
    const slug = sanitizeDownloadName(project.name);
    const suffix = draft ? "-draft" : "-validated";

    if (format === "jsonl") {
      triggerFileDownload(
        `${slug}${suffix}.jsonl`,
        exportGeneralJsonl(project, draft),
        "application/x-ndjson;charset=utf-8",
      );
      setNotice("Exported JSONL dataset.");
    } else if (format === "csv") {
      triggerFileDownload(
        `${slug}${suffix}.csv`,
        `\uFEFF${exportGeneralCsv(project, draft)}`,
        "text/csv;charset=utf-8",
      );
      setNotice("Exported RFC-4180 CSV dataset.");
    } else if (format === "coco") {
      triggerFileDownload(
        `${slug}-coco.json`,
        exportCocoJson(project),
        "application/json;charset=utf-8",
      );
      setNotice("Exported COCO JSON annotations.");
    } else {
      triggerFileDownload(
        `${slug}-bundle.json`,
        exportProjectBundleJson(project),
        "application/json;charset=utf-8",
      );
      setNotice("Exported full project bundle JSON.");
    }
  }

  const landingView = (
    <section className="general-landing">
      <div className="general-hero">
        <div className="empty-copy">
          <span className="eyebrow">Labelling Lab · Multi-modal studio</span>
          <h1>Label every modality with provenance you can trust.</h1>
          <p>
            Build custom schemas for images, video, text, audio, and tabular/JSONL datasets. Every observation requires an explicit ground-truth label or a concrete null reason—so missing data never trains your model as “fine.”
          </p>
          <div className="trust-row">
            <span>5 modalities</span>
            <span>Custom schema builder</span>
            <span>Local-first storage</span>
            <span>JSONL · CSV · COCO</span>
          </div>
          <div className="landing-secondary-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => bundleInputRef.current?.click()}
            >
              Import project bundle (.json)
            </button>
            <input
              ref={bundleInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(event) => void importBundleFile(event)}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={onOpenAmpCricketPreset}
            >
              Open Cricket Lab preset →
            </button>
          </div>
        </div>

        <div className="upload-card general-create-card">
          <div className="card-heading">
            <div>
              <span className="section-number">New project</span>
              <h2>Pick a template or build from scratch</h2>
            </div>
            <span className="limit-chip">{MODALITY_META[activeTemplate.id === "blank_custom" ? newProjectModality : activeTemplate.modality].badge}</span>
          </div>

          <div className="template-grid">
            {STARTER_TEMPLATES.map((template) => (
              <button
                type="button"
                key={template.id}
                className={`template-card ${selectedTemplateId === template.id ? "active" : ""}`}
                onClick={() => {
                  setSelectedTemplateId(template.id);
                  if (template.id !== "blank_custom") {
                    setNewProjectModality(template.modality);
                  }
                }}
              >
                <div className="template-card-top">
                  <span className="template-badge">{template.badge}</span>
                  <small>{MODALITY_META[template.modality].label}</small>
                </div>
                <strong>{template.name}</strong>
                <small>{template.tagline}</small>
              </button>
            ))}
          </div>

          <div className="form-grid form-grid--two" style={{ marginTop: 14 }}>
            <label className="field field--wide">
              <span>Project name</span>
              <input
                value={newProjectName}
                onChange={(event) => setNewProjectName(event.target.value)}
                placeholder={activeTemplate.name}
              />
            </label>
            {selectedTemplateId === "blank_custom" && (
              <label className="field">
                <span>Modality</span>
                <select
                  value={newProjectModality}
                  onChange={(event) =>
                    setNewProjectModality(event.target.value as Modality)
                  }
                >
                  {MODALITIES.map((mod) => (
                    <option key={mod} value={mod}>
                      {MODALITY_META[mod].label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label
              className={`field ${selectedTemplateId === "blank_custom" ? "" : "field--wide"}`}
            >
              <span>Default annotator ID <em>optional</em></span>
              <input
                value={newProjectAnnotator}
                onChange={(event) => setNewProjectAnnotator(event.target.value)}
                placeholder="e.g. anshul-01"
              />
            </label>
          </div>

          <button
            type="button"
            className="primary-button primary-button--full"
            style={{ marginTop: 14 }}
            disabled={isSaving}
            onClick={() => void createNewProject()}
          >
            {isSaving ? "Creating project…" : "Create labelling project →"}
          </button>
        </div>
      </div>
    </section>
  );

  const setupView = project && (
    <section className="general-setup-layout">
      <div className="setup-main">
        <div className="workspace-section-heading">
          <div>
            <span className="eyebrow">Project &amp; schema</span>
            <h2>Configure classes, fields, and QA gates.</h2>
          </div>
          <div className="inline-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={isSaving}
              onClick={() => void persistProject(project)}
            >
              {isSaving ? "Saving…" : "Save schema"}
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => setStep("dataset")}
            >
              Continue to dataset →
            </button>
          </div>
        </div>

        <div className="form-grid form-grid--two" style={{ marginBottom: 18 }}>
          <label className="field">
            <span>Project name</span>
            <input
              value={project.name}
              onChange={(event) =>
                mutateProject((cur) => ({ ...cur, name: event.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Default annotator</span>
            <input
              value={project.annotatorDefault}
              onChange={(event) =>
                mutateProject((cur) => ({
                  ...cur,
                  annotatorDefault: event.target.value,
                }))
              }
              placeholder="Annotator ID"
            />
          </label>
          <label className="field field--wide">
            <span>Project description</span>
            <input
              value={project.description}
              onChange={(event) =>
                mutateProject((cur) => ({ ...cur, description: event.target.value }))
              }
            />
          </label>
        </div>

        <SchemaBuilder
          schema={project.schema}
          itemCount={project.items.length}
          onModalityChange={(nextModality) =>
            mutateProject((cur) => ({
              ...cur,
              modality: nextModality,
              schema: {
                ...cur.schema,
                modality: nextModality,
                enableSpatialTools:
                  nextModality === "image" || nextModality === "video"
                    ? cur.schema.enableSpatialTools.length
                      ? cur.schema.enableSpatialTools
                      : ["bbox"]
                    : [],
                enableTemporalSegments:
                  nextModality === "video" || nextModality === "audio",
                enableTextSpans: nextModality === "text",
              },
            }))
          }
          onChange={(nextSchema) =>
            mutateProject((cur) => ({
              ...cur,
              modality: nextSchema.modality,
              schema: nextSchema,
            }))
          }
        />
      </div>
    </section>
  );

  const datasetView = project && (
    <section className="general-dataset-layout">
      <div className="dataset-ingest-card">
        <div className="workspace-section-heading">
          <div>
            <span className="eyebrow">Ingest data · {MODALITY_META[project.modality].label}</span>
            <h2>Add files, import batches, or load a sample dataset.</h2>
          </div>
          <div className="inline-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={isUploading}
              onClick={() => void loadSampleBatch()}
            >
              ✦ Load sample {MODALITY_META[project.modality].label.toLowerCase()} batch
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={project.items.length === 0}
              onClick={() => {
                if (!selectedItemId && project.items[0]) {
                  setSelectedItemId(project.items[0].id);
                }
                setStep("annotate");
              }}
            >
              Start annotating ({project.items.length}) →
            </button>
          </div>
        </div>

        <div className="ingest-grid">
          <button
            type="button"
            className="file-drop"
            disabled={isUploading}
            onClick={() => mediaInputRef.current?.click()}
          >
            <input
              ref={mediaInputRef}
              type="file"
              multiple
              accept={
                project.modality === "image"
                  ? "image/*"
                  : project.modality === "video"
                    ? "video/*"
                    : project.modality === "audio"
                      ? "audio/*"
                      : ".txt,.md,.csv,.tsv,.json,.jsonl,text/plain,text/csv,application/json"
              }
              hidden
              onChange={(event) => {
                const list = Array.from(event.target.files ?? []);
                event.target.value = "";
                void uploadMediaFiles(list);
              }}
            />
            <span className="upload-glyph">↗</span>
            <strong>
              {isUploading
                ? "Uploading & hashing…"
                : project.modality === "image"
                  ? "Upload images (PNG, JPG, WebP, SVG)"
                  : project.modality === "video"
                    ? "Upload video clips (MP4, MOV, WebM)"
                    : project.modality === "audio"
                      ? "Upload audio clips (WAV, MP3, M4A, OGG)"
                      : "Import CSV, TSV, JSONL, JSON, or TXT files"}
            </strong>
            <small>Select multiple files at once · SHA-256 provenance recorded automatically</small>
          </button>

          {(project.modality === "text" || project.modality === "tabular") && (
            <div className="inline-ingest-box">
              <strong>
                {project.modality === "text"
                  ? "Quick add text document"
                  : "Quick paste JSON / JSONL record(s)"}
              </strong>
              {project.modality === "text" && (
                <input
                  value={inlineName}
                  onChange={(event) => setInlineName(event.target.value)}
                  placeholder="Document title (optional)"
                />
              )}
              <textarea
                rows={4}
                value={inlineBody}
                onChange={(event) => setInlineBody(event.target.value)}
                placeholder={
                  project.modality === "text"
                    ? "Paste any email, ticket, article, or transcript…"
                    : '{"id": "row-1", "prompt": "...", "response_a": "...", "response_b": "..."}'
                }
              />
              <button
                type="button"
                className="secondary-button"
                onClick={addInlineItem}
              >
                + Add item to queue
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="dataset-queue-card">
        <div className="queue-header-bar">
          <div>
            <h3>Dataset items ({project.items.length})</h3>
          </div>
          <div className="queue-filter-pills">
            {(
              [
                ["all", "All"],
                ["untouched", "Unlabelled"],
                ["issues", "Needs QA"],
                ["ready", "Validated"],
              ] as const
            ).map(([val, label]) => (
              <button
                type="button"
                key={val}
                className={queueFilter === val ? "active" : ""}
                onClick={() => setQueueFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredQueueItems.length === 0 ? (
          <div className="empty-list">
            <strong>No items match this view</strong>
            <span>Upload files or load a sample batch above to start labelling.</span>
          </div>
        ) : (
          <div className="queue-table">
            {filteredQueueItems.map((item) => {
              const touched = isItemTouched(item);
              const hasBlocker = blockerItemIds.has(item.id);
              const detailCount =
                item.annotation.spatial.length +
                item.annotation.segments.length +
                item.annotation.textSpans.length;

              return (
                <div key={item.id} className="queue-row">
                  <button
                    type="button"
                    className="queue-row-main"
                    onClick={() => {
                      setSelectedItemId(item.id);
                      setStep("annotate");
                    }}
                  >
                    <span className="delivery-index">#{item.index}</span>
                    <span className="queue-row-meta">
                      <strong>{item.name}</strong>
                      <small>
                        {item.annotation.visibility !== "labelled"
                          ? `Null: ${item.annotation.visibility}`
                          : `${detailCount} markers`}
                        {item.sizeBytes ? ` · ${formatBytesCompact(item.sizeBytes)}` : ""}
                      </small>
                    </span>
                    <span
                      className={`queue-status-pill ${
                        !touched
                          ? "pill-pending"
                          : hasBlocker
                            ? "pill-warn"
                            : "pill-ok"
                      }`}
                    >
                      {!touched ? "Unlabelled" : hasBlocker ? "Needs QA" : "Ready"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="queue-delete-btn"
                    onClick={() => void removeItem(item)}
                    aria-label={`Remove ${item.name}`}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  const annotateView = project && (
    <section className="general-annotate-layout">
      {!selectedItem ? (
        <div className="empty-list">
          <strong>No items in dataset yet</strong>
          <span>Go to Dataset Queue to upload files or load samples.</span>
          <button
            type="button"
            className="primary-button"
            style={{ marginTop: 12 }}
            onClick={() => setStep("dataset")}
          >
            Go to Dataset Queue →
          </button>
        </div>
      ) : (
        <>
          <div className="annotate-main-column">
            <div className="item-navigator-bar">
              <div className="inline-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={selectedItemIndex <= 0}
                  onClick={() =>
                    setSelectedItemId(project.items[selectedItemIndex - 1].id)
                  }
                >
                  ← Prev
                </button>
                <select
                  aria-label="Jump to dataset item"
                  value={selectedItem.id}
                  onChange={(event) => setSelectedItemId(event.target.value)}
                >
                  {project.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      #{item.index} · {item.name} (
                      {!isItemTouched(item)
                        ? "unlabelled"
                        : blockerItemIds.has(item.id)
                          ? "needs QA"
                          : "ready"}
                      )
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={selectedItemIndex >= project.items.length - 1}
                  onClick={() =>
                    setSelectedItemId(project.items[selectedItemIndex + 1].id)
                  }
                >
                  Next →
                </button>
              </div>

              <span
                className={`queue-status-pill ${
                  !isItemTouched(selectedItem)
                    ? "pill-pending"
                    : blockerItemIds.has(selectedItem.id)
                      ? "pill-warn"
                      : "pill-ok"
                }`}
              >
                {selectedItemIndex + 1} / {project.items.length} ·{" "}
                {!isItemTouched(selectedItem)
                  ? "Unlabelled"
                  : blockerItemIds.has(selectedItem.id)
                    ? "Needs QA"
                    : "QA Ready"}
              </span>
            </div>

            {project.modality === "image" && (
              <ImageAnnotator
                key={selectedItem.id}
                item={selectedItem}
                schema={project.schema}
                onPatchAnnotation={(patch) =>
                  patchItemAnnotation(selectedItem.id, patch)
                }
                onUpdateDimensions={(width, height) =>
                  patchItemMetadata(selectedItem.id, { width, height })
                }
              />
            )}

            {project.modality === "video" && (
              <VideoAnnotator
                key={selectedItem.id}
                item={selectedItem}
                schema={project.schema}
                onPatchAnnotation={(patch) =>
                  patchItemAnnotation(selectedItem.id, patch)
                }
                onUpdateMediaMeta={(meta) =>
                  patchItemMetadata(selectedItem.id, meta)
                }
              />
            )}

            {project.modality === "text" && (
              <TextAnnotator
                key={selectedItem.id}
                item={selectedItem}
                schema={project.schema}
                onPatchAnnotation={(patch) =>
                  patchItemAnnotation(selectedItem.id, patch)
                }
              />
            )}

            {project.modality === "audio" && (
              <AudioAnnotator
                key={selectedItem.id}
                item={selectedItem}
                schema={project.schema}
                onPatchAnnotation={(patch) =>
                  patchItemAnnotation(selectedItem.id, patch)
                }
                onUpdateDuration={(durationMs) =>
                  patchItemMetadata(selectedItem.id, { durationMs })
                }
              />
            )}

            {project.modality === "tabular" && (
              <TabularAnnotator
                key={selectedItem.id}
                item={selectedItem}
                allItems={project.items}
                onSelectItem={setSelectedItemId}
              />
            )}
          </div>

          <AnnotationInspector
            key={selectedItem.id}
            item={selectedItem}
            schema={project.schema}
            isSaving={isSaving}
            dirty={dirty}
            hasNextItem={selectedItemIndex < project.items.length - 1}
            onPatchAnnotation={(patch) =>
              patchItemAnnotation(selectedItem.id, patch)
            }
            onSave={() => void persistProject(project)}
            onSaveAndNext={saveAndAdvance}
            onGoReview={() => setStep("review")}
          />
        </>
      )}
    </section>
  );

  const reviewView = project && metrics && (
    <section className="review-layout">
      <div className="review-main">
        <div className="workspace-section-heading">
          <div>
            <span className="eyebrow">Quality control</span>
            <h2>Audit completeness before export.</h2>
          </div>
          <span
            className={`review-badge ${
              blockers.length ? "review-badge--blocked" : "review-badge--ready"
            }`}
          >
            {blockers.length ? `${blockers.length} blockers` : "Ready to export"}
          </span>
        </div>

        <div className="metric-grid">
          <div className="metric-card metric-card--hero">
            <span>QA completion</span>
            <strong>{metrics.completionPct}%</strong>
            <small>
              {metrics.completedItems} of {metrics.totalItems} items pass gates
            </small>
          </div>
          <div className="metric-card">
            <span>Explicit null / N/A</span>
            <strong>{metrics.explicitNullItems}</strong>
            <small>documented with concrete reasons</small>
          </div>
          <div className="metric-card">
            <span>Spatial / Span / Segment</span>
            <strong>
              {metrics.spatialCount + metrics.segmentCount + metrics.textSpanCount}
            </strong>
            <small>
              {metrics.spatialCount} spatial · {metrics.segmentCount} segments ·{" "}
              {metrics.textSpanCount} spans
            </small>
          </div>
          <div className="metric-card">
            <span>Untouched</span>
            <strong>{metrics.untouchedItems}</strong>
            <small>must be labelled or marked null</small>
          </div>
        </div>

        {metrics.classDistribution.length > 0 && (
          <div className="qa-card" style={{ marginBottom: 16 }}>
            <div className="qa-heading">
              <div>
                <span className="section-number">Class balance</span>
                <h3>Label distribution across dataset</h3>
              </div>
            </div>
            <div className="class-dist-list">
              {metrics.classDistribution.map((entry) => {
                const maxCount = Math.max(
                  1,
                  ...metrics.classDistribution.map((d) => d.count),
                );
                return (
                  <div key={entry.classId} className="class-dist-row">
                    <span>
                      <i style={{ background: entry.color }} />
                      {entry.name}
                    </span>
                    <div className="class-dist-bar-wrap">
                      <div
                        style={{
                          width: `${(entry.count / maxCount) * 100}%`,
                          background: entry.color,
                        }}
                      />
                    </div>
                    <strong>{entry.count}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="qa-card">
          <div className="qa-heading">
            <div>
              <span className="section-number">Dataset gates</span>
              <h3>{issues.length ? "Items needing attention" : "All checks passed"}</h3>
            </div>
            <div className="qa-counts">
              <span>{blockers.length} blockers</span>
              <span>{warnings.length} warnings</span>
            </div>
          </div>
          <div className="issue-list">
            {issues.length === 0 && (
              <div className="all-clear">
                <i>✓</i>
                <span>
                  <strong>Clean dataset</strong>
                  <small>
                    Every item has validated ground truth or an explicit null reason.
                  </small>
                </span>
              </div>
            )}
            {issues.slice(0, 80).map((issue) => (
              <button
                type="button"
                key={issue.id}
                className={`issue-row issue-row--${issue.severity}`}
                onClick={() => {
                  if (issue.itemId) {
                    setSelectedItemId(issue.itemId);
                    setStep("annotate");
                  } else {
                    setStep("dataset");
                  }
                }}
              >
                <i>{issue.severity === "blocker" ? "!" : "·"}</i>
                <span>
                  <strong>{issue.message}</strong>
                  <small>
                    {issue.severity === "blocker"
                      ? "Required for validated export"
                      : "Recommended check"}
                  </small>
                </span>
                <em>Fix →</em>
              </button>
            ))}
          </div>
        </div>
      </div>

      <aside className="export-panel">
        <span className="section-number">Exports</span>
        <h3>Training-ready datasets</h3>
        <p>
          Export validated rows once all blockers clear, or ship a draft snapshot anytime. Human ground truth is kept separate from model pre-labels.
        </p>

        <div className="export-actions">
          <button
            type="button"
            className="primary-button primary-button--full"
            disabled={blockers.length > 0 || isSaving}
            onClick={() => void finaliseProject()}
          >
            {isSaving ? "Saving…" : "Mark project complete"}
          </button>

          <button
            type="button"
            className="primary-button primary-button--full primary-button--light"
            disabled={blockers.length > 0}
            onClick={() => handleExport("jsonl", false)}
          >
            Export validated JSONL
          </button>

          <button
            type="button"
            className="primary-button primary-button--full primary-button--light"
            disabled={blockers.length > 0}
            onClick={() => handleExport("csv", false)}
          >
            Export validated CSV
          </button>

          {(project.modality === "image" ||
            project.modality === "video" ||
            metrics.spatialCount > 0) && (
            <button
              type="button"
              className="secondary-button secondary-button--full"
              onClick={() => handleExport("coco", true)}
            >
              Export COCO JSON
            </button>
          )}

          <button
            type="button"
            className="secondary-button secondary-button--full"
            onClick={() => handleExport("jsonl", true)}
          >
            Export draft JSONL
          </button>

          <button
            type="button"
            className="secondary-button secondary-button--full"
            onClick={() => handleExport("csv", true)}
          >
            Export draft CSV
          </button>

          <button
            type="button"
            className="secondary-button secondary-button--full"
            onClick={() => handleExport("bundle", true)}
          >
            Backup project bundle (.json)
          </button>
        </div>

        <div className="report-management">
          <span>Project management</span>
          <strong>Delete local project</strong>
          <p>Removes the project JSON and all uploaded local media files.</p>
          {!pendingDelete ? (
            <button
              type="button"
              className="danger-button"
              onClick={() => {
                setPendingDelete(true);
                setDeleteConfirmText("");
              }}
            >
              Delete project…
            </button>
          ) : (
            <div className="delete-inline-confirm">
              <input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder='Type "DELETE" to confirm'
              />
              <div className="inline-actions" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setPendingDelete(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-button danger-button--confirm"
                  disabled={deleteConfirmText !== "DELETE" || isSaving}
                  onClick={() => void confirmDeleteProject()}
                >
                  Confirm delete
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </section>
  );

  return (
    <div className="lab-shell">
      <header className="topbar">
        <button
          type="button"
          className="brand"
          aria-label="Labelling Lab home"
          onClick={() => {
            if (dirty && !window.confirm("Discard unsaved changes?")) return;
            setProject(null);
            setDirty(false);
          }}
        >
          <span>labelling</span>
          <i>lab</i>
        </button>

        <div className="topbar-context">
          <span>Labelling Lab · Image, Video, Text, Audio &amp; Tabular</span>
          <button
            type="button"
            className="topbar-mode-pill"
            onClick={onOpenAmpCricketPreset}
            title="Open specialized Cricket Biomechanics & Auto-Clipping workspace"
          >
            Switch to Cricket preset
          </button>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="storage-mode-pill"
            onClick={onSwitchToRemote}
            title="Connect optional Supabase + Remote API sync"
          >
            {storageMode === "local" ? "◉ Local-first" : "☁ Remote sync"}
          </button>
          {project && (
            <span className={`save-state ${dirty ? "save-state--dirty" : ""}`}>
              {isSaving
                ? "Saving…"
                : dirty
                  ? "Unsaved changes"
                  : "Saved locally"}
            </span>
          )}
          <button
            type="button"
            className="new-project-button"
            onClick={() => {
              if (dirty && !window.confirm("Discard unsaved changes?")) return;
              setProject(null);
              setDirty(false);
            }}
          >
            + New project
          </button>
          {onExit && storageMode === "remote" && (
            <button type="button" className="exit-lab-button" onClick={onExit}>
              Exit remote
            </button>
          )}
        </div>
      </header>

      <div className="app-body">
        <aside className="project-rail">
          <div className="rail-heading">
            <span>Local projects</span>
            <small>{projects.length}</small>
          </div>
          <div className="rail-controls">
            <input
              value={railSearch}
              onChange={(event) => setRailSearch(event.target.value)}
              placeholder="Filter projects…"
              aria-label="Filter projects"
            />
            <div className="rail-modality-chips">
              <button
                type="button"
                className={railFilter === "all" ? "active" : ""}
                onClick={() => setRailFilter("all")}
              >
                All
              </button>
              {MODALITIES.map((mod) => (
                <button
                  type="button"
                  key={mod}
                  className={railFilter === mod ? "active" : ""}
                  onClick={() => setRailFilter(mod)}
                >
                  {MODALITY_META[mod].badge}
                </button>
              ))}
            </div>
          </div>

          <div className="project-list">
            {isLoading && projects.length === 0 && (
              <div className="rail-loading">Loading local projects…</div>
            )}
            {!isLoading && filteredRailProjects.length === 0 && (
              <div className="rail-empty">
                No projects yet. Create one from a template on the right.
              </div>
            )}
            {filteredRailProjects.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`project-card ${
                  project?.id === item.id ? "project-card--active" : ""
                }`}
                onClick={() => void openProject(item.id)}
              >
                <span className="project-thumb">
                  <i>{MODALITY_META[item.modality].badge}</i>
                </span>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.labelledCount}/{item.itemCount} items · {item.status}
                  </small>
                </span>
              </button>
            ))}
          </div>

          <div className="rail-footer">
            <span className="privacy-mark">◉</span>
            <span>
              <strong>Local-first workspace</strong>
              <small>Stored in .label-lab-data on this machine</small>
            </span>
          </div>
        </aside>

        <main className="workspace">
          {project && (
            <div className="workflow-bar">
              <div className="project-identity">
                <span className="video-type">
                  {MODALITY_META[project.modality].badge}
                </span>
                <span>
                  <strong>{project.name}</strong>
                  <small>
                    {project.schema.name} · {project.items.length} items
                  </small>
                </span>
              </div>
              <nav aria-label="General labelling workflow">
                {STEPS.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={step === item.id ? "active" : ""}
                    onClick={() => setStep(item.id)}
                  >
                    <small>{item.number}</small>
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div className="project-score">
                <small>QA Ready</small>
                <strong>{metrics ? `${metrics.completionPct}%` : "0%"}</strong>
              </div>
            </div>
          )}

          {(error || notice) && (
            <div className={`notice-bar ${error ? "notice-bar--error" : ""}`}>
              <span>{error || notice}</span>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setNotice("");
                }}
              >
                ×
              </button>
            </div>
          )}

          {!project && landingView}
          {project && step === "setup" && setupView}
          {project && step === "dataset" && datasetView}
          {project && step === "annotate" && annotateView}
          {project && step === "review" && reviewView}
        </main>
      </div>
    </div>
  );
}
