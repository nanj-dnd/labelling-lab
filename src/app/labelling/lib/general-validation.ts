import {
  type DatasetItem,
  type FieldValue,
  type GeneralProject,
  type SchemaField,
  type TemporalSegmentAnnotation,
} from "./general-schema";

export interface GeneralQualityIssue {
  id: string;
  severity: "blocker" | "warning";
  message: string;
  itemId?: string;
}

export interface TemporalSpanRange {
  startMs: number;
  endMs: number;
}

export interface GeneralProjectMetrics {
  totalItems: number;
  completedItems: number;
  explicitNullItems: number;
  untouchedItems: number;
  completionPct: number;
  spatialCount: number;
  segmentCount: number;
  excludedSegmentCount: number;
  textSpanCount: number;
  classDistribution: { classId: string; name: string; color: string; count: number }[];
}

export function isFieldValueProvided(field: SchemaField, value: FieldValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (field.type === "boolean") return typeof value === "boolean";
  if (field.type === "rating") return typeof value === "number" && Number.isFinite(value);
  if (field.type === "multi_select" || field.type === "ranking") {
    return Array.isArray(value) && value.length > 0;
  }
  return String(value).trim().length > 0;
}

export function isItemTouched(item: DatasetItem): boolean {
  const ann = item.annotation;
  if (ann.visibility !== "labelled") return true;
  const hasField = Object.values(ann.fields).some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    return typeof value === "string" && value.trim().length > 0;
  });
  return (
    hasField ||
    ann.spatial.length > 0 ||
    ann.segments.length > 0 ||
    ann.textSpans.length > 0 ||
    ann.transcript.trim().length > 0
  );
}

export function spansOverlap(
  a: { startMs: number; endMs: number },
  b: { startMs: number; endMs: number },
): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

export function deriveTemporalBackground(
  durationMs: number,
  segments: TemporalSegmentAnnotation[],
): TemporalSpanRange[] {
  const limit = Math.max(0, Math.round(durationMs));
  if (limit <= 0) return [];
  const merged = segments
    .filter((seg) => seg.endMs > seg.startMs)
    .map((seg) => ({
      startMs: Math.max(0, Math.min(limit, seg.startMs)),
      endMs: Math.max(0, Math.min(limit, seg.endMs)),
    }))
    .filter((seg) => seg.endMs > seg.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const gaps: TemporalSpanRange[] = [];
  let cursor = 0;
  for (const span of merged) {
    if (span.startMs > cursor) {
      gaps.push({ startMs: cursor, endMs: span.startMs });
    }
    cursor = Math.max(cursor, span.endMs);
  }
  if (cursor < limit) {
    gaps.push({ startMs: cursor, endMs: limit });
  }
  return gaps;
}

export function validateGeneralProject(project: GeneralProject): GeneralQualityIssue[] {
  const issues: GeneralQualityIssue[] = [];
  const { schema, items } = project;
  const classIds = new Set(schema.classes.map((cls) => cls.id));

  if (items.length === 0) {
    issues.push({
      id: "project-empty",
      severity: "blocker",
      message: "Dataset has no items. Upload files, import rows, or load a sample batch.",
    });
    return issues;
  }

  for (const item of items) {
    const prefix = `#${item.index} (${item.name})`;
    const ann = item.annotation;

    if (ann.visibility !== "labelled") {
      if (schema.requireExplicitNullReason && !ann.nullReason.trim()) {
        issues.push({
          id: `null-reason-${item.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: add an explicit reason for marking this item "${ann.visibility.replaceAll("_", " ")}".`,
        });
      }
      continue;
    }

    if (!isItemTouched(item)) {
      issues.push({
        id: `untouched-${item.id}`,
        severity: "blocker",
        itemId: item.id,
        message: `${prefix}: item has no labels yet — annotate it or explicitly mark occluded / low quality / uncertain / not applicable.`,
      });
      continue;
    }

    for (const field of schema.fields) {
      const value = ann.fields[field.id];
      if (field.required && !isFieldValueProvided(field, value)) {
        issues.push({
          id: `field-missing-${item.id}-${field.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: required field "${field.label}" is missing.`,
        });
      }
      if (field.type === "rating" && typeof value === "number" && Number.isFinite(value)) {
        const min = field.min ?? 0;
        const max = field.max ?? 10;
        if (value < min || value > max) {
          issues.push({
            id: `field-range-${item.id}-${field.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: "${field.label}" score (${value}) must be between ${min} and ${max}.`,
          });
        }
      }
    }

    if (schema.requireConfidence && ann.confidence === null) {
      issues.push({
        id: `confidence-${item.id}`,
        severity: "blocker",
        itemId: item.id,
        message: `${prefix}: select an annotator confidence rating (1–5).`,
      });
    }

    if (schema.requireTranscript) {
      const hasSegmentTranscript = ann.segments.some(
        (seg) => seg.segmentType === "label" && Boolean(seg.transcript?.trim()),
      );
      if (!ann.transcript.trim() && !hasSegmentTranscript) {
        issues.push({
          id: `transcript-${item.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: transcript is required by this schema.`,
        });
      }
    }

    for (const shape of ann.spatial) {
      if (classIds.size > 0 && !classIds.has(shape.classId)) {
        issues.push({
          id: `spatial-class-${item.id}-${shape.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: spatial ${shape.kind} has an unknown or missing class.`,
        });
      }
      if (shape.kind === "bbox" && (shape.width < 0.002 || shape.height < 0.002)) {
        issues.push({
          id: `spatial-tiny-${item.id}-${shape.id}`,
          severity: "warning",
          itemId: item.id,
          message: `${prefix}: bounding box has near-zero area.`,
        });
      }
      if (shape.kind === "polygon" && shape.points.length < 3) {
        issues.push({
          id: `spatial-poly-${item.id}-${shape.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: polygon requires at least 3 vertices.`,
        });
      }
    }

    if (schema.enableTemporalSegments) {
      const sorted = [...ann.segments].sort((a, b) => a.startMs - b.startMs);
      for (let i = 0; i < sorted.length; i += 1) {
        const seg = sorted[i];
        if (seg.endMs <= seg.startMs) {
          issues.push({
            id: `seg-order-${item.id}-${seg.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: segment end must be after start.`,
          });
        }
        if (item.durationMs && item.durationMs > 0 && seg.endMs > item.durationMs + 50) {
          issues.push({
            id: `seg-bound-${item.id}-${seg.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: segment extends past media duration.`,
          });
        }
        if (
          seg.anchorMs !== null &&
          seg.anchorMs !== undefined &&
          (seg.anchorMs < seg.startMs || seg.anchorMs > seg.endMs)
        ) {
          issues.push({
            id: `seg-anchor-${item.id}-${seg.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: segment anchor timestamp must fall inside [${seg.startMs}, ${seg.endMs}] ms.`,
          });
        }
        if (seg.segmentType === "label" && classIds.size > 0 && !classIds.has(seg.classId)) {
          issues.push({
            id: `seg-class-${item.id}-${seg.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: temporal segment has an unknown or missing class.`,
          });
        }
        if (!schema.allowOverlappingSegments) {
          for (let j = i + 1; j < sorted.length; j += 1) {
            if (spansOverlap(seg, sorted[j])) {
              issues.push({
                id: `seg-overlap-${item.id}-${seg.id}-${sorted[j].id}`,
                severity: "blocker",
                itemId: item.id,
                message: `${prefix}: temporal segments overlap (${seg.startMs}–${seg.endMs} ms and ${sorted[j].startMs}–${sorted[j].endMs} ms).`,
              });
            }
          }
        }
      }

      if (schema.requireCoverageAssertion && !ann.coverageComplete) {
        issues.push({
          id: `coverage-${item.id}`,
          severity: "blocker",
          itemId: item.id,
          message: `${prefix}: confirm complete segment coverage before exporting background negatives.`,
        });
      }
    }

    if (schema.enableTextSpans) {
      const contentLen = item.content?.length ?? 0;
      const sortedSpans = [...ann.textSpans].sort((a, b) => a.start - b.start || a.end - b.end);
      for (let i = 0; i < sortedSpans.length; i += 1) {
        const span = sortedSpans[i];
        if (span.start < 0 || span.end <= span.start || span.end > contentLen) {
          issues.push({
            id: `span-bounds-${item.id}-${span.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: text span [${span.start}, ${span.end}] is out of document bounds.`,
          });
        }
        if (classIds.size > 0 && !classIds.has(span.classId)) {
          issues.push({
            id: `span-class-${item.id}-${span.id}`,
            severity: "blocker",
            itemId: item.id,
            message: `${prefix}: text span "${span.text}" has an unknown or missing class.`,
          });
        }
        if (!schema.allowOverlappingTextSpans && i + 1 < sortedSpans.length) {
          const next = sortedSpans[i + 1];
          if (span.end > next.start) {
            issues.push({
              id: `span-overlap-${item.id}-${span.id}-${next.id}`,
              severity: "blocker",
              itemId: item.id,
              message: `${prefix}: overlapping text spans "${span.text}" and "${next.text}".`,
            });
          }
        }
      }
    }
  }

  return issues;
}

export function computeProjectMetrics(project: GeneralProject): GeneralProjectMetrics {
  const issues = validateGeneralProject(project);
  const blockerItemIds = new Set(
    issues.filter((issue) => issue.severity === "blocker" && issue.itemId).map((issue) => issue.itemId!),
  );

  let explicitNullItems = 0;
  let untouchedItems = 0;
  let completedItems = 0;
  let spatialCount = 0;
  let segmentCount = 0;
  let excludedSegmentCount = 0;
  let textSpanCount = 0;

  const classCounts = new Map<string, number>();
  for (const cls of project.schema.classes) {
    classCounts.set(cls.id, 0);
  }

  for (const item of project.items) {
    const ann = item.annotation;
    if (ann.visibility !== "labelled") {
      explicitNullItems += 1;
    } else if (!isItemTouched(item)) {
      untouchedItems += 1;
    }

    if (isItemTouched(item) && !blockerItemIds.has(item.id)) {
      completedItems += 1;
    }

    spatialCount += ann.spatial.length;
    textSpanCount += ann.textSpans.length;
    for (const seg of ann.segments) {
      if (seg.segmentType === "excluded") excludedSegmentCount += 1;
      else segmentCount += 1;
    }

    for (const shape of ann.spatial) {
      classCounts.set(shape.classId, (classCounts.get(shape.classId) ?? 0) + 1);
    }
    for (const seg of ann.segments) {
      if (seg.segmentType === "label") {
        classCounts.set(seg.classId, (classCounts.get(seg.classId) ?? 0) + 1);
      }
    }
    for (const span of ann.textSpans) {
      classCounts.set(span.classId, (classCounts.get(span.classId) ?? 0) + 1);
    }
  }

  const totalItems = project.items.length;
  const completionPct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  const classDistribution = project.schema.classes.map((cls) => ({
    classId: cls.id,
    name: cls.name,
    color: cls.color,
    count: classCounts.get(cls.id) ?? 0,
  }));

  return {
    totalItems,
    completedItems,
    explicitNullItems,
    untouchedItems,
    completionPct,
    spatialCount,
    segmentCount,
    excludedSegmentCount,
    textSpanCount,
    classDistribution,
  };
}
