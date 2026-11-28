import {
  type DatasetItem,
  type GeneralProject,
  type LabelClass,
  GENERAL_PROJECT_SCHEMA_VERSION,
} from "./general-schema";
import { deriveTemporalBackground, validateGeneralProject } from "./general-validation";

export function csvEscapeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildRfc4180Csv(headers: string[], rows: unknown[][]): string {
  return [
    headers.map(csvEscapeCell).join(","),
    ...rows.map((cells) => cells.map(csvEscapeCell).join(",")),
  ].join("\r\n");
}

function classLookup(classes: LabelClass[]): Map<string, LabelClass> {
  return new Map(classes.map((cls) => [cls.id, cls]));
}

function serializeFieldValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join("; ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export function exportGeneralCsv(project: GeneralProject, includeDraft = true): string {
  const issues = validateGeneralProject(project);
  const blockerIds = new Set(
    issues.filter((i) => i.severity === "blocker" && i.itemId).map((i) => i.itemId!),
  );

  const classes = classLookup(project.schema.classes);
  const fieldIds = project.schema.fields.map((field) => field.id);
  const headers = [
    "project_id",
    "project_name",
    "modality",
    "item_id",
    "item_index",
    "item_name",
    "source_type",
    "sha256",
    "visibility_status",
    "null_reason",
    "confidence_1_5",
    "qa_status",
    "annotator",
    "reviewer",
    "note",
    ...fieldIds.map((id) => `field_${id}`),
    "spatial_annotations_json",
    "temporal_segments_json",
    "temporal_background_json",
    "coverage_complete",
    "text_spans_json",
    "transcript",
    "raw_record_json",
    "model_prediction_json",
    "updated_at",
  ];

  const rows: unknown[][] = [];

  for (const item of project.items) {
    const isValid = !blockerIds.has(item.id);
    if (!includeDraft && !isValid) continue;

    const ann = item.annotation;
    const background =
      project.schema.enableTemporalSegments &&
      ann.coverageComplete &&
      item.durationMs &&
      item.durationMs > 0
        ? deriveTemporalBackground(item.durationMs, ann.segments)
        : [];

    const spatialFormatted = ann.spatial.map((shape) => ({
      ...shape,
      className: classes.get(shape.classId)?.name ?? shape.classId,
    }));
    const segmentsFormatted = ann.segments.map((seg) => ({
      ...seg,
      className: classes.get(seg.classId)?.name ?? seg.classId,
    }));
    const spansFormatted = ann.textSpans.map((span) => ({
      ...span,
      className: classes.get(span.classId)?.name ?? span.classId,
    }));

    rows.push([
      project.id,
      project.name,
      item.modality,
      item.id,
      item.index,
      item.name,
      item.sourceType,
      item.sha256 ?? "",
      ann.visibility,
      ann.nullReason,
      ann.confidence ?? "",
      isValid ? "validated" : "incomplete",
      ann.annotator || project.annotatorDefault,
      ann.reviewer || project.reviewerDefault,
      ann.note,
      ...fieldIds.map((id) =>
        ann.visibility === "labelled" ? serializeFieldValue(ann.fields[id]) : "",
      ),
      spatialFormatted.length ? JSON.stringify(spatialFormatted) : "[]",
      segmentsFormatted.length ? JSON.stringify(segmentsFormatted) : "[]",
      background.length ? JSON.stringify(background) : "[]",
      ann.coverageComplete ? "true" : "false",
      spansFormatted.length ? JSON.stringify(spansFormatted) : "[]",
      ann.visibility === "labelled" ? ann.transcript : "",
      item.record ? JSON.stringify(item.record) : item.content ?? "",
      ann.modelPrediction ? JSON.stringify(ann.modelPrediction) : "",
      ann.updatedAt,
    ]);
  }

  return buildRfc4180Csv(headers, rows);
}

export function exportGeneralJsonl(project: GeneralProject, includeDraft = true): string {
  const issues = validateGeneralProject(project);
  const blockerIds = new Set(
    issues.filter((i) => i.severity === "blocker" && i.itemId).map((i) => i.itemId!),
  );
  const classes = classLookup(project.schema.classes);

  const lines: string[] = [];
  for (const item of project.items) {
    const isValid = !blockerIds.has(item.id);
    if (!includeDraft && !isValid) continue;

    const ann = item.annotation;
    const background =
      project.schema.enableTemporalSegments &&
      ann.coverageComplete &&
      item.durationMs &&
      item.durationMs > 0
        ? deriveTemporalBackground(item.durationMs, ann.segments)
        : [];

    const payload = {
      schema_version: GENERAL_PROJECT_SCHEMA_VERSION,
      project_id: project.id,
      project_name: project.name,
      modality: item.modality,
      item_id: item.id,
      item_index: item.index,
      item_name: item.name,
      qa_status: isValid ? "validated" : "incomplete",
      provenance: {
        source_type: item.sourceType,
        sha256: item.sha256 ?? null,
        width: item.width ?? null,
        height: item.height ?? null,
        duration_ms: item.durationMs ?? null,
        fps: item.fps ?? null,
        annotator: ann.annotator || project.annotatorDefault || null,
        reviewer: ann.reviewer || project.reviewerDefault || null,
      },
      input: {
        content: item.content ?? null,
        record: item.record ?? null,
        media_url: item.mediaUrl ?? null,
      },
      label: {
        visibility_status: ann.visibility,
        null_reason: ann.nullReason || null,
        confidence_1_5: ann.confidence,
        fields: ann.visibility === "labelled" ? ann.fields : {},
        spatial:
          ann.visibility === "labelled"
            ? ann.spatial.map((s) => ({
                ...s,
                className: classes.get(s.classId)?.name ?? s.classId,
              }))
            : [],
        segments:
          ann.visibility === "labelled"
            ? ann.segments.map((s) => ({
                ...s,
                className: classes.get(s.classId)?.name ?? s.classId,
              }))
            : [],
        derived_background_segments: ann.visibility === "labelled" ? background : [],
        coverage_complete: ann.coverageComplete,
        text_spans:
          ann.visibility === "labelled"
            ? ann.textSpans.map((s) => ({
                ...s,
                className: classes.get(s.classId)?.name ?? s.classId,
              }))
            : [],
        transcript: ann.visibility === "labelled" ? ann.transcript : "",
        note: ann.note,
      },
      model_prediction: ann.modelPrediction ?? null,
      updated_at: ann.updatedAt,
    };

    lines.push(JSON.stringify(payload));
  }

  return lines.join("\n");
}

function polygonArea(points: { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function exportCocoJson(project: GeneralProject): string {
  const categoryIndexById = new Map<string, number>();
  const categories = project.schema.classes.map((cls, idx) => {
    const numericId = idx + 1;
    categoryIndexById.set(cls.id, numericId);
    return {
      id: numericId,
      name: cls.name,
      supercategory: project.schema.name,
    };
  });

  const images: {
    id: number;
    file_name: string;
    width: number;
    height: number;
    item_id: string;
    visibility_status: string;
  }[] = [];

  const annotations: {
    id: number;
    image_id: number;
    category_id: number;
    bbox: [number, number, number, number];
    segmentation?: number[][];
    keypoints?: number[];
    num_keypoints?: number;
    area: number;
    iscrowd: 0;
    frame_ms?: number;
  }[] = [];

  let nextAnnId = 1;
  project.items.forEach((item: DatasetItem, idx: number) => {
    const imageId = idx + 1;
    const width = item.width || 1000;
    const height = item.height || 1000;
    images.push({
      id: imageId,
      file_name: item.name,
      width,
      height,
      item_id: item.id,
      visibility_status: item.annotation.visibility,
    });

    if (item.annotation.visibility !== "labelled") return;

    for (const shape of item.annotation.spatial) {
      const categoryId = categoryIndexById.get(shape.classId) ?? 1;
      if (shape.kind === "bbox") {
        const pxX = Number((shape.x * width).toFixed(2));
        const pxY = Number((shape.y * height).toFixed(2));
        const pxW = Number((shape.width * width).toFixed(2));
        const pxH = Number((shape.height * height).toFixed(2));
        annotations.push({
          id: nextAnnId++,
          image_id: imageId,
          category_id: categoryId,
          bbox: [pxX, pxY, pxW, pxH],
          area: Number((pxW * pxH).toFixed(2)),
          iscrowd: 0,
          ...(shape.frameMs !== undefined ? { frame_ms: shape.frameMs } : {}),
        });
      } else if (shape.kind === "polygon") {
        const pxPoints = shape.points.map((pt) => ({
          x: Number((pt.x * width).toFixed(2)),
          y: Number((pt.y * height).toFixed(2)),
        }));
        const xs = pxPoints.map((p) => p.x);
        const ys = pxPoints.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        annotations.push({
          id: nextAnnId++,
          image_id: imageId,
          category_id: categoryId,
          bbox: [minX, minY, Number((maxX - minX).toFixed(2)), Number((maxY - minY).toFixed(2))],
          segmentation: [pxPoints.flatMap((p) => [p.x, p.y])],
          area: Number(polygonArea(pxPoints).toFixed(2)),
          iscrowd: 0,
          ...(shape.frameMs !== undefined ? { frame_ms: shape.frameMs } : {}),
        });
      } else if (shape.kind === "point") {
        const pxX = Number((shape.x * width).toFixed(2));
        const pxY = Number((shape.y * height).toFixed(2));
        annotations.push({
          id: nextAnnId++,
          image_id: imageId,
          category_id: categoryId,
          bbox: [pxX, pxY, 1, 1],
          keypoints: [pxX, pxY, 2],
          num_keypoints: 1,
          area: 1,
          iscrowd: 0,
          ...(shape.frameMs !== undefined ? { frame_ms: shape.frameMs } : {}),
        });
      }
    }
  });

  return JSON.stringify(
    {
      info: {
        description: project.name,
        version: String(project.schema.version),
        date_created: project.updatedAt,
      },
      images,
      annotations,
      categories,
    },
    null,
    2,
  );
}

export function exportProjectBundleJson(project: GeneralProject): string {
  return JSON.stringify(
    {
      bundleVersion: GENERAL_PROJECT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      project,
    },
    null,
    2,
  );
}
