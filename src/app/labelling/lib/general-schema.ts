export const MODALITIES = ["image", "video", "text", "audio", "tabular"] as const;
export type Modality = (typeof MODALITIES)[number];

export const ANNOTATION_VISIBILITIES = [
  "labelled",
  "occluded",
  "low_quality",
  "uncertain",
  "not_applicable",
] as const;
export type AnnotationVisibility = (typeof ANNOTATION_VISIBILITIES)[number];

export const FIELD_TYPES = [
  "single_select",
  "multi_select",
  "rating",
  "boolean",
  "text",
  "ranking",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const SPATIAL_TOOLS = ["bbox", "polygon", "point"] as const;
export type SpatialTool = (typeof SPATIAL_TOOLS)[number];

export const SPATIAL_VISIBILITIES = ["visible", "occluded", "truncated"] as const;
export type SpatialVisibility = (typeof SPATIAL_VISIBILITIES)[number];

export const GENERAL_PROJECT_SCHEMA_VERSION = "label-lab-general-v1";

export interface LabelClass {
  id: string;
  name: string;
  color: string;
  hotkey?: string;
  description?: string;
}

export interface SchemaField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  description?: string;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

export interface GeneralSchema {
  id: string;
  name: string;
  description: string;
  modality: Modality;
  version: number;
  enableSpatialTools: SpatialTool[];
  enableTemporalSegments: boolean;
  enableExcludedSpans: boolean;
  requireCoverageAssertion: boolean;
  allowOverlappingSegments: boolean;
  enableTextSpans: boolean;
  allowOverlappingTextSpans: boolean;
  requireTranscript: boolean;
  classes: LabelClass[];
  fields: SchemaField[];
  requireConfidence: boolean;
  requireExplicitNullReason: boolean;
}

export interface BoundingBoxAnnotation {
  id: string;
  kind: "bbox";
  classId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameMs?: number;
  visibility: SpatialVisibility;
  note?: string;
  updatedAt: string;
}

export interface PolygonAnnotation {
  id: string;
  kind: "polygon";
  classId: string;
  points: { x: number; y: number }[];
  frameMs?: number;
  visibility: SpatialVisibility;
  note?: string;
  updatedAt: string;
}

export interface KeypointAnnotation {
  id: string;
  kind: "point";
  classId: string;
  x: number;
  y: number;
  frameMs?: number;
  visibility: SpatialVisibility;
  note?: string;
  updatedAt: string;
}

export type SpatialAnnotation =
  | BoundingBoxAnnotation
  | PolygonAnnotation
  | KeypointAnnotation;

export interface TemporalSegmentAnnotation {
  id: string;
  segmentType: "label" | "excluded";
  classId: string;
  startMs: number;
  endMs: number;
  anchorMs?: number | null;
  transcript?: string;
  note?: string;
  updatedAt: string;
}

export interface TextSpanAnnotation {
  id: string;
  classId: string;
  start: number;
  end: number;
  text: string;
  note?: string;
  updatedAt: string;
}

export type FieldValue = string | string[] | number | boolean | null;

export interface ModelPrediction {
  label?: string;
  score?: number | null;
  version?: string;
  raw?: string;
}

export interface ItemAnnotation {
  visibility: AnnotationVisibility;
  nullReason: string;
  confidence: number | null;
  fields: Record<string, FieldValue>;
  spatial: SpatialAnnotation[];
  segments: TemporalSegmentAnnotation[];
  textSpans: TextSpanAnnotation[];
  transcript: string;
  coverageComplete: boolean;
  note: string;
  annotator: string;
  reviewer: string;
  modelPrediction?: ModelPrediction;
  updatedAt: string;
}

export type ItemSourceType = "upload" | "inline" | "imported_row" | "sample";

export interface DatasetItem {
  id: string;
  index: number;
  name: string;
  modality: Modality;
  sourceType: ItemSourceType;
  mediaId?: string;
  mediaUrl?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  fps?: number;
  content?: string;
  record?: Record<string, unknown>;
  meta?: Record<string, string>;
  annotation: ItemAnnotation;
}

export type ProjectStatus = "draft" | "labeling" | "complete";

export interface GeneralProject {
  id: string;
  schemaVersion: typeof GENERAL_PROJECT_SCHEMA_VERSION;
  name: string;
  description: string;
  modality: Modality;
  schema: GeneralSchema;
  items: DatasetItem[];
  status: ProjectStatus;
  annotatorDefault: string;
  reviewerDefault: string;
  datasetGroupPrefix?: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralProjectSummary {
  id: string;
  name: string;
  description: string;
  modality: Modality;
  status: ProjectStatus;
  itemCount: number;
  labelledCount: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export const CLASS_PALETTE = [
  "#467735",
  "#1e6b8a",
  "#c4741a",
  "#b44032",
  "#6e479b",
  "#1b7b5f",
  "#96521b",
  "#38568f",
  "#8b3d6d",
] as const;

export const EXCLUSION_REASON_PRESETS = [
  { id: "replay", name: "Replay / duplicate" },
  { id: "noise", name: "Background noise / static" },
  { id: "off_topic", name: "Off-topic / out of scope" },
  { id: "low_quality", name: "Corrupted / unreadable" },
  { id: "other", name: "Other exclusion" },
] as const;

export const VISIBILITY_META: {
  value: AnnotationVisibility;
  label: string;
  helper: string;
}[] = [
  {
    value: "labelled",
    label: "Labelled",
    helper: "Observable item scored with human labels",
  },
  {
    value: "occluded",
    label: "Occluded",
    helper: "Target blocked, cropped, or partially hidden",
  },
  {
    value: "low_quality",
    label: "Low quality",
    helper: "Blur, noise, truncation, or garbled content",
  },
  {
    value: "uncertain",
    label: "Uncertain",
    helper: "Ambiguous evidence; cannot label reliably",
  },
  {
    value: "not_applicable",
    label: "Not applicable",
    helper: "Item does not match this task or schema",
  },
];

export const MODALITY_META: Record<
  Modality,
  { label: string; badge: string; description: string }
> = {
  image: {
    label: "Image",
    badge: "IMG",
    description: "Classification, tags, bounding boxes, polygons & keypoints",
  },
  video: {
    label: "Video",
    badge: "VID",
    description: "Millisecond segments, frame overlays & multi-field rubrics",
  },
  text: {
    label: "Text",
    badge: "TXT",
    description: "Document classification, NER entity spans & rubric scoring",
  },
  audio: {
    label: "Audio",
    badge: "AUD",
    description: "Waveform temporal segments, transcripts & acoustic labels",
  },
  tabular: {
    label: "Tabular / JSONL",
    badge: "TBL",
    description: "CSV/JSONL records, preference ranking & structured evals",
  },
};

export function makeId(prefix = ""): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${uuid}` : uuid;
}

export function slugify(value: string, fallback = "item"): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function isModality(value: unknown): value is Modality {
  return MODALITIES.includes(value as Modality);
}

export function normalizeVisibility(value: unknown): AnnotationVisibility {
  return ANNOTATION_VISIBILITIES.includes(value as AnnotationVisibility)
    ? (value as AnnotationVisibility)
    : "labelled";
}

export function emptyItemAnnotation(annotator = "", reviewer = ""): ItemAnnotation {
  return {
    visibility: "labelled",
    nullReason: "",
    confidence: null,
    fields: {},
    spatial: [],
    segments: [],
    textSpans: [],
    transcript: "",
    coverageComplete: false,
    note: "",
    annotator,
    reviewer,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeSpatialAnnotation(raw: unknown): SpatialAnnotation | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const id = typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("sp");
  const classId = typeof candidate.classId === "string" ? candidate.classId : "";
  const visibility: SpatialVisibility = SPATIAL_VISIBILITIES.includes(
    candidate.visibility as SpatialVisibility,
  )
    ? (candidate.visibility as SpatialVisibility)
    : "visible";
  const frameMs =
    typeof candidate.frameMs === "number" && Number.isFinite(candidate.frameMs)
      ? Math.max(0, Math.round(candidate.frameMs))
      : undefined;
  const note = typeof candidate.note === "string" ? candidate.note : undefined;
  const updatedAt =
    typeof candidate.updatedAt === "string" && candidate.updatedAt
      ? candidate.updatedAt
      : new Date().toISOString();

  if (candidate.kind === "bbox") {
    const x = clamp01(Number(candidate.x));
    const y = clamp01(Number(candidate.y));
    const width = clamp01(Number(candidate.width));
    const height = clamp01(Number(candidate.height));
    return {
      id,
      kind: "bbox",
      classId,
      x,
      y,
      width: Math.min(width, 1 - x),
      height: Math.min(height, 1 - y),
      frameMs,
      visibility,
      note,
      updatedAt,
    };
  }

  if (candidate.kind === "polygon") {
    const rawPoints = Array.isArray(candidate.points) ? candidate.points : [];
    const points = rawPoints
      .filter((point): point is { x: number; y: number } => Boolean(point && typeof point === "object"))
      .map((point) => ({ x: clamp01(Number(point.x)), y: clamp01(Number(point.y)) }));
    if (points.length < 3) return null;
    return {
      id,
      kind: "polygon",
      classId,
      points,
      frameMs,
      visibility,
      note,
      updatedAt,
    };
  }

  if (candidate.kind === "point") {
    return {
      id,
      kind: "point",
      classId,
      x: clamp01(Number(candidate.x)),
      y: clamp01(Number(candidate.y)),
      frameMs,
      visibility,
      note,
      updatedAt,
    };
  }

  return null;
}

export function normalizeTemporalSegment(raw: unknown): TemporalSegmentAnnotation | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const startMs = Math.max(0, Math.round(Number(candidate.startMs)));
  const endMs = Math.max(0, Math.round(Number(candidate.endMs)));
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }
  const anchorRaw = candidate.anchorMs;
  const anchorMs =
    anchorRaw === null || anchorRaw === undefined || anchorRaw === ""
      ? null
      : Math.max(0, Math.round(Number(anchorRaw)));
  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("seg"),
    segmentType: candidate.segmentType === "excluded" ? "excluded" : "label",
    classId: typeof candidate.classId === "string" ? candidate.classId : "",
    startMs,
    endMs,
    anchorMs: anchorMs !== null && Number.isFinite(anchorMs) ? anchorMs : null,
    transcript: typeof candidate.transcript === "string" ? candidate.transcript : "",
    note: typeof candidate.note === "string" ? candidate.note : "",
    updatedAt:
      typeof candidate.updatedAt === "string" && candidate.updatedAt
        ? candidate.updatedAt
        : new Date().toISOString(),
  };
}

export function normalizeTextSpan(raw: unknown): TextSpanAnnotation | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const start = Math.max(0, Math.trunc(Number(candidate.start)));
  const end = Math.max(0, Math.trunc(Number(candidate.end)));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }
  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("span"),
    classId: typeof candidate.classId === "string" ? candidate.classId : "",
    start,
    end,
    text: typeof candidate.text === "string" ? candidate.text : "",
    note: typeof candidate.note === "string" ? candidate.note : undefined,
    updatedAt:
      typeof candidate.updatedAt === "string" && candidate.updatedAt
        ? candidate.updatedAt
        : new Date().toISOString(),
  };
}

export function normalizeItemAnnotation(raw: unknown): ItemAnnotation {
  const base = emptyItemAnnotation();
  if (!raw || typeof raw !== "object") return base;
  const candidate = raw as Partial<ItemAnnotation>;
  const confidenceRaw = candidate.confidence;
  const confidence =
    typeof confidenceRaw === "number" && Number.isFinite(confidenceRaw)
      ? Math.max(1, Math.min(5, Math.round(confidenceRaw)))
      : null;

  const spatial = Array.isArray(candidate.spatial)
    ? candidate.spatial
        .map(normalizeSpatialAnnotation)
        .filter((entry): entry is SpatialAnnotation => entry !== null)
    : [];

  const segments = Array.isArray(candidate.segments)
    ? candidate.segments
        .map(normalizeTemporalSegment)
        .filter((entry): entry is TemporalSegmentAnnotation => entry !== null)
        .sort((a, b) => a.startMs - b.startMs)
    : [];

  const textSpans = Array.isArray(candidate.textSpans)
    ? candidate.textSpans
        .map(normalizeTextSpan)
        .filter((entry): entry is TextSpanAnnotation => entry !== null)
        .sort((a, b) => a.start - b.start || a.end - b.end)
    : [];

  const fields =
    candidate.fields && typeof candidate.fields === "object" && !Array.isArray(candidate.fields)
      ? { ...candidate.fields }
      : {};

  return {
    visibility: normalizeVisibility(candidate.visibility),
    nullReason: typeof candidate.nullReason === "string" ? candidate.nullReason : "",
    confidence,
    fields,
    spatial,
    segments,
    textSpans,
    transcript: typeof candidate.transcript === "string" ? candidate.transcript : "",
    coverageComplete: candidate.coverageComplete === true,
    note: typeof candidate.note === "string" ? candidate.note : "",
    annotator: typeof candidate.annotator === "string" ? candidate.annotator : "",
    reviewer: typeof candidate.reviewer === "string" ? candidate.reviewer : "",
    modelPrediction:
      candidate.modelPrediction && typeof candidate.modelPrediction === "object"
        ? {
            label:
              typeof candidate.modelPrediction.label === "string"
                ? candidate.modelPrediction.label
                : undefined,
            score:
              typeof candidate.modelPrediction.score === "number" &&
              Number.isFinite(candidate.modelPrediction.score)
                ? candidate.modelPrediction.score
                : null,
            version:
              typeof candidate.modelPrediction.version === "string"
                ? candidate.modelPrediction.version
                : undefined,
            raw:
              typeof candidate.modelPrediction.raw === "string"
                ? candidate.modelPrediction.raw
                : undefined,
          }
        : undefined,
    updatedAt:
      typeof candidate.updatedAt === "string" && candidate.updatedAt
        ? candidate.updatedAt
        : base.updatedAt,
  };
}

export function normalizeSchema(raw: unknown, fallbackModality: Modality = "image"): GeneralSchema {
  const candidate = raw && typeof raw === "object" ? (raw as Partial<GeneralSchema>) : {};
  const modality = isModality(candidate.modality) ? candidate.modality : fallbackModality;
  const enableSpatialTools = Array.isArray(candidate.enableSpatialTools)
    ? candidate.enableSpatialTools.filter((tool): tool is SpatialTool =>
        SPATIAL_TOOLS.includes(tool as SpatialTool),
      )
    : modality === "image"
      ? (["bbox"] as SpatialTool[])
      : [];

  const classes: LabelClass[] = Array.isArray(candidate.classes)
    ? candidate.classes
        .filter((cls): cls is LabelClass => Boolean(cls && typeof cls === "object"))
        .map((cls, idx) => ({
          id: typeof cls.id === "string" && cls.id ? cls.id : `class_${idx + 1}`,
          name: typeof cls.name === "string" && cls.name ? cls.name : `Class ${idx + 1}`,
          color:
            typeof cls.color === "string" && cls.color
              ? cls.color
              : CLASS_PALETTE[idx % CLASS_PALETTE.length],
          hotkey: typeof cls.hotkey === "string" ? cls.hotkey : undefined,
          description: typeof cls.description === "string" ? cls.description : undefined,
        }))
    : [];

  const fields: SchemaField[] = Array.isArray(candidate.fields)
    ? candidate.fields
        .filter((field): field is SchemaField => Boolean(field && typeof field === "object"))
        .map((field, idx) => ({
          id: typeof field.id === "string" && field.id ? field.id : `field_${idx + 1}`,
          label: typeof field.label === "string" && field.label ? field.label : `Field ${idx + 1}`,
          type: FIELD_TYPES.includes(field.type as FieldType) ? field.type : "single_select",
          required: Boolean(field.required),
          description: typeof field.description === "string" ? field.description : undefined,
          options: Array.isArray(field.options)
            ? field.options.map(String).filter(Boolean)
            : undefined,
          min: typeof field.min === "number" && Number.isFinite(field.min) ? field.min : undefined,
          max: typeof field.max === "number" && Number.isFinite(field.max) ? field.max : undefined,
          step: typeof field.step === "number" && Number.isFinite(field.step) ? field.step : undefined,
          placeholder: typeof field.placeholder === "string" ? field.placeholder : undefined,
        }))
    : [];

  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("schema"),
    name: typeof candidate.name === "string" && candidate.name ? candidate.name : "Custom Schema",
    description: typeof candidate.description === "string" ? candidate.description : "",
    modality,
    version:
      typeof candidate.version === "number" && Number.isFinite(candidate.version)
        ? candidate.version
        : 1,
    enableSpatialTools,
    enableTemporalSegments:
      typeof candidate.enableTemporalSegments === "boolean"
        ? candidate.enableTemporalSegments
        : modality === "video" || modality === "audio",
    enableExcludedSpans: Boolean(candidate.enableExcludedSpans),
    requireCoverageAssertion: Boolean(candidate.requireCoverageAssertion),
    allowOverlappingSegments:
      typeof candidate.allowOverlappingSegments === "boolean"
        ? candidate.allowOverlappingSegments
        : false,
    enableTextSpans:
      typeof candidate.enableTextSpans === "boolean"
        ? candidate.enableTextSpans
        : modality === "text",
    allowOverlappingTextSpans: Boolean(candidate.allowOverlappingTextSpans),
    requireTranscript: Boolean(candidate.requireTranscript),
    classes,
    fields,
    requireConfidence:
      typeof candidate.requireConfidence === "boolean" ? candidate.requireConfidence : true,
    requireExplicitNullReason:
      typeof candidate.requireExplicitNullReason === "boolean"
        ? candidate.requireExplicitNullReason
        : true,
  };
}

export function normalizeDatasetItem(
  raw: unknown,
  fallbackModality: Modality,
  indexFallback: number,
): DatasetItem | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<DatasetItem>;
  const modality = isModality(candidate.modality) ? candidate.modality : fallbackModality;
  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("item"),
    index:
      typeof candidate.index === "number" && Number.isFinite(candidate.index)
        ? candidate.index
        : indexFallback,
    name:
      typeof candidate.name === "string" && candidate.name
        ? candidate.name
        : `Item ${indexFallback}`,
    modality,
    sourceType:
      candidate.sourceType === "upload" ||
      candidate.sourceType === "inline" ||
      candidate.sourceType === "imported_row" ||
      candidate.sourceType === "sample"
        ? candidate.sourceType
        : "inline",
    mediaId: typeof candidate.mediaId === "string" ? candidate.mediaId : undefined,
    mediaUrl: typeof candidate.mediaUrl === "string" ? candidate.mediaUrl : undefined,
    mimeType: typeof candidate.mimeType === "string" ? candidate.mimeType : undefined,
    sizeBytes:
      typeof candidate.sizeBytes === "number" && Number.isFinite(candidate.sizeBytes)
        ? candidate.sizeBytes
        : undefined,
    sha256: typeof candidate.sha256 === "string" ? candidate.sha256 : undefined,
    width:
      typeof candidate.width === "number" && Number.isFinite(candidate.width)
        ? candidate.width
        : undefined,
    height:
      typeof candidate.height === "number" && Number.isFinite(candidate.height)
        ? candidate.height
        : undefined,
    durationMs:
      typeof candidate.durationMs === "number" && Number.isFinite(candidate.durationMs)
        ? Math.max(0, Math.round(candidate.durationMs))
        : undefined,
    fps:
      typeof candidate.fps === "number" && Number.isFinite(candidate.fps) && candidate.fps > 0
        ? candidate.fps
        : undefined,
    content: typeof candidate.content === "string" ? candidate.content : undefined,
    record:
      candidate.record && typeof candidate.record === "object" && !Array.isArray(candidate.record)
        ? candidate.record
        : undefined,
    meta:
      candidate.meta && typeof candidate.meta === "object" && !Array.isArray(candidate.meta)
        ? Object.fromEntries(
            Object.entries(candidate.meta).map(([k, v]) => [k, String(v)]),
          )
        : undefined,
    annotation: normalizeItemAnnotation(candidate.annotation),
  };
}

export function normalizeGeneralProject(raw: unknown): GeneralProject {
  const candidate = raw && typeof raw === "object" ? (raw as Partial<GeneralProject>) : {};
  const now = new Date().toISOString();
  const modality = isModality(candidate.modality) ? candidate.modality : "image";
  const schema = normalizeSchema(candidate.schema, modality);
  const items = Array.isArray(candidate.items)
    ? candidate.items
        .map((item, idx) => normalizeDatasetItem(item, schema.modality, idx + 1))
        .filter((item): item is DatasetItem => item !== null)
    : [];

  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : makeId("proj"),
    schemaVersion: GENERAL_PROJECT_SCHEMA_VERSION,
    name:
      typeof candidate.name === "string" && candidate.name.trim()
        ? candidate.name.trim()
        : "Untitled Labelling Project",
    description: typeof candidate.description === "string" ? candidate.description : "",
    modality: schema.modality,
    schema,
    items,
    status:
      candidate.status === "complete" || candidate.status === "labeling"
        ? candidate.status
        : "draft",
    annotatorDefault:
      typeof candidate.annotatorDefault === "string" ? candidate.annotatorDefault : "",
    reviewerDefault:
      typeof candidate.reviewerDefault === "string" ? candidate.reviewerDefault : "",
    datasetGroupPrefix:
      typeof candidate.datasetGroupPrefix === "string"
        ? candidate.datasetGroupPrefix
        : undefined,
    revision:
      typeof candidate.revision === "number" && Number.isFinite(candidate.revision)
        ? Math.max(1, Math.trunc(candidate.revision))
        : 1,
    createdAt:
      typeof candidate.createdAt === "string" && candidate.createdAt
        ? candidate.createdAt
        : now,
    updatedAt:
      typeof candidate.updatedAt === "string" && candidate.updatedAt
        ? candidate.updatedAt
        : now,
  };
}

export function summarizeGeneralProject(project: GeneralProject): GeneralProjectSummary {
  const labelledCount = project.items.filter((item) => {
    const ann = item.annotation;
    if (ann.visibility !== "labelled") return Boolean(ann.nullReason.trim());
    const hasFields = Object.values(ann.fields).some((value) => {
      if (Array.isArray(value)) return value.length > 0;
      return value !== null && value !== undefined && value !== "";
    });
    return (
      hasFields ||
      ann.spatial.length > 0 ||
      ann.segments.length > 0 ||
      ann.textSpans.length > 0 ||
      ann.transcript.trim().length > 0
    );
  }).length;

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    modality: project.modality,
    status: project.status,
    itemCount: project.items.length,
    labelledCount,
    revision: project.revision,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
