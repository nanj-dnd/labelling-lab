"use client";

import { useState } from "react";
import {
  CLASS_PALETTE,
  FIELD_TYPES,
  MODALITIES,
  MODALITY_META,
  SPATIAL_TOOLS,
  type FieldType,
  type GeneralSchema,
  type LabelClass,
  type Modality,
  type SchemaField,
  type SpatialTool,
  makeId,
  slugify,
} from "../lib/general-schema";

interface SchemaBuilderProps {
  schema: GeneralSchema;
  onChange: (next: GeneralSchema) => void;
  onModalityChange?: (modality: Modality) => void;
  itemCount: number;
}

const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  single_select: "Single choice",
  multi_select: "Multi-select tags",
  rating: "Numeric scale / rubric",
  boolean: "Yes / No boolean",
  text: "Free text / note",
  ranking: "Priority ranking",
};

const SPATIAL_TOOL_LABELS: Record<SpatialTool, string> = {
  bbox: "Bounding boxes",
  polygon: "Polygons",
  point: "Keypoints",
};

export function SchemaBuilder({
  schema,
  onChange,
  onModalityChange,
  itemCount,
}: SchemaBuilderProps) {
  const [newClassName, setNewClassName] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<FieldType>("single_select");

  function patchSchema(patch: Partial<GeneralSchema>) {
    onChange({ ...schema, ...patch });
  }

  function toggleSpatialTool(tool: SpatialTool) {
    const exists = schema.enableSpatialTools.includes(tool);
    const next = exists
      ? schema.enableSpatialTools.filter((item) => item !== tool)
      : [...schema.enableSpatialTools, tool];
    patchSchema({ enableSpatialTools: next });
  }

  function addClass() {
    const trimmed = newClassName.trim();
    if (!trimmed) return;
    const baseId = slugify(trimmed, "class");
    const uniqueId = schema.classes.some((c) => c.id === baseId)
      ? `${baseId}_${schema.classes.length + 1}`
      : baseId;
    const nextClass: LabelClass = {
      id: uniqueId,
      name: trimmed,
      color: CLASS_PALETTE[schema.classes.length % CLASS_PALETTE.length],
      hotkey: schema.classes.length < 9 ? String(schema.classes.length + 1) : undefined,
      description: "",
    };
    patchSchema({ classes: [...schema.classes, nextClass] });
    setNewClassName("");
  }

  function updateClass(id: string, patch: Partial<LabelClass>) {
    patchSchema({
      classes: schema.classes.map((cls) => (cls.id === id ? { ...cls, ...patch } : cls)),
    });
  }

  function removeClass(id: string) {
    patchSchema({ classes: schema.classes.filter((cls) => cls.id !== id) });
  }

  function addField() {
    const trimmed = newFieldLabel.trim();
    if (!trimmed) return;
    const baseId = slugify(trimmed, "field");
    const uniqueId = schema.fields.some((f) => f.id === baseId)
      ? `${baseId}_${schema.fields.length + 1}`
      : baseId;
    const created: SchemaField = {
      id: uniqueId,
      label: trimmed,
      type: newFieldType,
      required: true,
      ...(newFieldType === "single_select" ||
      newFieldType === "multi_select" ||
      newFieldType === "ranking"
        ? { options: ["Option A", "Option B", "Option C"] }
        : {}),
      ...(newFieldType === "rating" ? { min: 1, max: 5, step: 1 } : {}),
    };
    patchSchema({ fields: [...schema.fields, created] });
    setNewFieldLabel("");
  }

  function updateField(id: string, patch: Partial<SchemaField>) {
    patchSchema({
      fields: schema.fields.map((field) => (field.id === id ? { ...field, ...patch } : field)),
    });
  }

  function moveField(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= schema.fields.length) return;
    const next = [...schema.fields];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    patchSchema({ fields: next });
  }

  function removeField(id: string) {
    patchSchema({ fields: schema.fields.filter((field) => field.id !== id) });
  }

  return (
    <div className="schema-builder">
      <div className="schema-section">
        <span className="section-number">Schema identity &amp; modality</span>
        <div className="form-grid form-grid--two">
          <label className="field">
            <span>Schema name</span>
            <input
              value={schema.name}
              onChange={(event) => patchSchema({ name: event.target.value })}
              placeholder="e.g. Support Triage v1"
            />
          </label>
          <label className="field">
            <span>Primary modality {itemCount > 0 ? <em>locked with items</em> : null}</span>
            <select
              value={schema.modality}
              disabled={itemCount > 0}
              onChange={(event) => {
                const nextModality = event.target.value as Modality;
                onModalityChange?.(nextModality);
              }}
            >
              {MODALITIES.map((mod) => (
                <option key={mod} value={mod}>
                  {MODALITY_META[mod].label} — {MODALITY_META[mod].description}
                </option>
              ))}
            </select>
          </label>
          <label className="field field--wide">
            <span>Schema instructions</span>
            <textarea
              rows={2}
              value={schema.description}
              onChange={(event) => patchSchema({ description: event.target.value })}
              placeholder="Guidelines shown to annotators while labelling…"
            />
          </label>
        </div>
      </div>

      <div className="schema-section">
        <span className="section-number">Modality tools &amp; quality gates</span>
        <div className="schema-toggles-grid">
          {(schema.modality === "image" || schema.modality === "video") && (
            <div className="schema-toggle-box">
              <strong>Spatial overlays</strong>
              <div className="schema-chip-row">
                {SPATIAL_TOOLS.map((tool) => (
                  <label key={tool} className="schema-checkbox-chip">
                    <input
                      type="checkbox"
                      checked={schema.enableSpatialTools.includes(tool)}
                      onChange={() => toggleSpatialTool(tool)}
                    />
                    <span>{SPATIAL_TOOL_LABELS[tool]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {(schema.modality === "video" || schema.modality === "audio") && (
            <div className="schema-toggle-box">
              <strong>Temporal segmentation</strong>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.enableTemporalSegments}
                  onChange={(event) =>
                    patchSchema({ enableTemporalSegments: event.target.checked })
                  }
                />
                <span>Enable timeline segments</span>
              </label>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.enableExcludedSpans}
                  disabled={!schema.enableTemporalSegments}
                  onChange={(event) =>
                    patchSchema({ enableExcludedSpans: event.target.checked })
                  }
                />
                <span>Track excluded spans (noise, replays, cutaways)</span>
              </label>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.requireCoverageAssertion}
                  disabled={!schema.enableTemporalSegments}
                  onChange={(event) =>
                    patchSchema({ requireCoverageAssertion: event.target.checked })
                  }
                />
                <span>Require coverage assertion for background negatives</span>
              </label>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.allowOverlappingSegments}
                  disabled={!schema.enableTemporalSegments}
                  onChange={(event) =>
                    patchSchema({ allowOverlappingSegments: event.target.checked })
                  }
                />
                <span>Allow overlapping segments</span>
              </label>
            </div>
          )}

          {schema.modality === "text" && (
            <div className="schema-toggle-box">
              <strong>Text span / NER tools</strong>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.enableTextSpans}
                  onChange={(event) => patchSchema({ enableTextSpans: event.target.checked })}
                />
                <span>Enable inline character-offset spans</span>
              </label>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.allowOverlappingTextSpans}
                  disabled={!schema.enableTextSpans}
                  onChange={(event) =>
                    patchSchema({ allowOverlappingTextSpans: event.target.checked })
                  }
                />
                <span>Allow overlapping text spans</span>
              </label>
            </div>
          )}

          {schema.modality === "audio" && (
            <div className="schema-toggle-box">
              <strong>Audio transcription</strong>
              <label className="schema-check-row">
                <input
                  type="checkbox"
                  checked={schema.requireTranscript}
                  onChange={(event) =>
                    patchSchema({ requireTranscript: event.target.checked })
                  }
                />
                <span>Require transcript on labelled clips</span>
              </label>
            </div>
          )}

          <div className="schema-toggle-box">
            <strong>Accuracy-first QA gates</strong>
            <label className="schema-check-row">
              <input
                type="checkbox"
                checked={schema.requireExplicitNullReason}
                onChange={(event) =>
                  patchSchema({ requireExplicitNullReason: event.target.checked })
                }
              />
              <span>Require reason when occluded / uncertain / N/A</span>
            </label>
            <label className="schema-check-row">
              <input
                type="checkbox"
                checked={schema.requireConfidence}
                onChange={(event) =>
                  patchSchema({ requireConfidence: event.target.checked })
                }
              />
              <span>Require 1–5 annotator confidence per item</span>
            </label>
          </div>
        </div>
      </div>

      <div className="schema-section">
        <div className="schema-section-header">
          <div>
            <span className="section-number">Label classes ({schema.classes.length})</span>
            <p className="schema-helper">
              Used for bounding boxes, polygons, keypoints, temporal segments, and text entity spans.
            </p>
          </div>
        </div>
        <div className="schema-classes-list">
          {schema.classes.map((cls) => (
            <div key={cls.id} className="schema-class-row">
              <input
                type="color"
                value={cls.color}
                aria-label={`Color for ${cls.name}`}
                onChange={(event) => updateClass(cls.id, { color: event.target.value })}
              />
              <input
                value={cls.name}
                aria-label="Class name"
                onChange={(event) => updateClass(cls.id, { name: event.target.value })}
                placeholder="Class name"
              />
              <input
                className="schema-hotkey-input"
                value={cls.hotkey ?? ""}
                maxLength={1}
                aria-label={`Hotkey for ${cls.name}`}
                onChange={(event) => updateClass(cls.id, { hotkey: event.target.value })}
                placeholder="#"
                title="Keyboard shortcut 1-9"
              />
              <input
                value={cls.description ?? ""}
                aria-label={`Description for ${cls.name}`}
                onChange={(event) => updateClass(cls.id, { description: event.target.value })}
                placeholder="Guideline / boundary rule (optional)"
              />
              <button
                type="button"
                className="schema-remove-btn"
                onClick={() => removeClass(cls.id)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <div className="schema-add-row">
          <input
            value={newClassName}
            onChange={(event) => setNewClassName(event.target.value)}
            placeholder="New class name (e.g. Signature, Vehicle, Defect)…"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addClass();
              }
            }}
          />
          <button type="button" className="secondary-button" onClick={addClass}>
            + Add class
          </button>
        </div>
      </div>

      <div className="schema-section">
        <div className="schema-section-header">
          <div>
            <span className="section-number">Structured item fields ({schema.fields.length})</span>
            <p className="schema-helper">
              Rendered in the right-hand inspector for every item (classification, multi-label, ratings, ranking, notes).
            </p>
          </div>
        </div>

        <div className="schema-fields-list">
          {schema.fields.map((field, idx) => (
            <div key={field.id} className="schema-field-card">
              <div className="schema-field-top">
                <input
                  value={field.label}
                  onChange={(event) => updateField(field.id, { label: event.target.value })}
                  placeholder="Field label"
                />
                <select
                  value={field.type}
                  onChange={(event) => {
                    const nextType = event.target.value as FieldType;
                    updateField(field.id, {
                      type: nextType,
                      options:
                        (nextType === "single_select" ||
                          nextType === "multi_select" ||
                          nextType === "ranking") &&
                        !field.options?.length
                          ? ["Option A", "Option B"]
                          : field.options,
                      ...(nextType === "rating"
                        ? { min: field.min ?? 1, max: field.max ?? 5, step: field.step ?? 1 }
                        : {}),
                    });
                  }}
                >
                  {FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {FIELD_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
                <label className="schema-required-toggle">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(event) =>
                      updateField(field.id, { required: event.target.checked })
                    }
                  />
                  <span>Required</span>
                </label>
                <div className="schema-order-actions">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveField(idx, -1)}
                    aria-label="Move field up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === schema.fields.length - 1}
                    onClick={() => moveField(idx, 1)}
                    aria-label="Move field down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="schema-remove-btn"
                    onClick={() => removeField(field.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>

              {(field.type === "single_select" ||
                field.type === "multi_select" ||
                field.type === "ranking") && (
                <label className="field">
                  <span>Choices <em>comma-separated</em></span>
                  <input
                    value={(field.options ?? []).join(", ")}
                    onChange={(event) =>
                      updateField(field.id, {
                        options: event.target.value
                          .split(",")
                          .map((opt) => opt.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Positive, Neutral, Negative"
                  />
                </label>
              )}

              {field.type === "rating" && (
                <div className="form-grid form-grid--three">
                  <label className="field">
                    <span>Min</span>
                    <input
                      type="number"
                      value={field.min ?? 0}
                      onChange={(event) =>
                        updateField(field.id, { min: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Max</span>
                    <input
                      type="number"
                      value={field.max ?? 10}
                      onChange={(event) =>
                        updateField(field.id, { max: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Step</span>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={field.step ?? 1}
                      onChange={(event) =>
                        updateField(field.id, {
                          step: Math.max(0.5, Number(event.target.value) || 1),
                        })
                      }
                    />
                  </label>
                </div>
              )}

              <input
                className="schema-field-desc"
                value={field.description ?? ""}
                onChange={(event) =>
                  updateField(field.id, { description: event.target.value })
                }
                placeholder="Helper prompt for annotators (optional)"
              />
            </div>
          ))}
        </div>

        <div className="schema-add-row">
          <input
            value={newFieldLabel}
            onChange={(event) => setNewFieldLabel(event.target.value)}
            placeholder="New field label (e.g. Sentiment, Bounding Quality, Winner)…"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addField();
              }
            }}
          />
          <select
            value={newFieldType}
            onChange={(event) => setNewFieldType(event.target.value as FieldType)}
          >
            {FIELD_TYPES.map((type) => (
              <option key={type} value={type}>
                {FIELD_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              if (!newFieldLabel.trim()) {
                const fallback: SchemaField = {
                  id: makeId("field"),
                  label: `Field ${schema.fields.length + 1}`,
                  type: newFieldType,
                  required: true,
                  ...(newFieldType === "single_select" ||
                  newFieldType === "multi_select" ||
                  newFieldType === "ranking"
                    ? { options: ["Option A", "Option B"] }
                    : {}),
                  ...(newFieldType === "rating" ? { min: 1, max: 5, step: 1 } : {}),
                };
                patchSchema({ fields: [...schema.fields, fallback] });
              } else {
                addField();
              }
            }}
          >
            + Add field
          </button>
        </div>
      </div>
    </div>
  );
}
