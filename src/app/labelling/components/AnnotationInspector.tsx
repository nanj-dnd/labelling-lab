"use client";

import {
  VISIBILITY_META,
  type AnnotationVisibility,
  type DatasetItem,
  type FieldValue,
  type GeneralSchema,
  type ItemAnnotation,
  type SchemaField,
} from "../lib/general-schema";

interface AnnotationInspectorProps {
  item: DatasetItem;
  schema: GeneralSchema;
  isSaving: boolean;
  dirty: boolean;
  hasNextItem: boolean;
  onPatchAnnotation: (patch: Partial<ItemAnnotation>) => void;
  onSave: () => void | Promise<void>;
  onSaveAndNext: () => void | Promise<void>;
  onGoReview: () => void;
}

function buildRatingTicks(min: number, max: number, step: number): number[] {
  const safeStep = step > 0 ? step : 1;
  const count = Math.floor((max - min) / safeStep) + 1;
  if (count <= 0 || count > 15) return [];
  return Array.from({ length: count }, (_, idx) => Number((min + idx * safeStep).toFixed(2)));
}

function RankingFieldControl({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SchemaField;
  value: FieldValue;
  disabled: boolean;
  onChange: (next: string[]) => void;
}) {
  const options = field.options ?? [];
  const currentOrder = Array.isArray(value) && value.length > 0
    ? [...value, ...options.filter((opt) => !value.includes(opt))]
    : options;

  function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= currentOrder.length) return;
    const next = [...currentOrder];
    const [picked] = next.splice(index, 1);
    next.splice(target, 0, picked);
    onChange(next);
  }

  return (
    <div className="ranking-list">
      {currentOrder.map((opt, idx) => (
        <div key={opt} className="ranking-row">
          <span className="ranking-pos">#{idx + 1}</span>
          <strong>{opt}</strong>
          <div className="ranking-buttons">
            <button
              type="button"
              disabled={disabled || idx === 0}
              onClick={() => move(idx, -1)}
              aria-label={`Move ${opt} up`}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={disabled || idx === currentOrder.length - 1}
              onClick={() => move(idx, 1)}
              aria-label={`Move ${opt} down`}
            >
              ↓
            </button>
          </div>
        </div>
      ))}
      {!Array.isArray(value) && currentOrder.length > 0 && (
        <button
          type="button"
          className="secondary-button"
          disabled={disabled}
          onClick={() => onChange(currentOrder)}
        >
          Confirm current order
        </button>
      )}
    </div>
  );
}

export function AnnotationInspector({
  item,
  schema,
  isSaving,
  dirty,
  hasNextItem,
  onPatchAnnotation,
  onSave,
  onSaveAndNext,
  onGoReview,
}: AnnotationInspectorProps) {
  const ann = item.annotation;
  const isLabelled = ann.visibility === "labelled";

  function setFieldValue(fieldId: string, value: FieldValue) {
    onPatchAnnotation({
      fields: { ...ann.fields, [fieldId]: value },
    });
  }

  function setVisibility(next: AnnotationVisibility) {
    onPatchAnnotation({ visibility: next });
  }

  return (
    <aside className="annotation-panel general-inspector">
      <div className="annotation-scroll">
        <div className="annotation-heading">
          <span className="kpi-code">
            ITEM #{item.index} · {item.modality.toUpperCase()}
          </span>
          <h2>{item.name}</h2>
          <div className="kpi-meta">
            <span>{item.sourceType.replaceAll("_", " ")}</span>
            {item.width && item.height ? (
              <span>
                {item.width}×{item.height}px
              </span>
            ) : null}
            {item.durationMs ? (
              <span>{(item.durationMs / 1000).toFixed(1)}s</span>
            ) : null}
            {item.sha256 ? <span>sha256:{item.sha256.slice(0, 8)}</span> : null}
          </div>
        </div>

        <div className="annotation-section">
          <label className="annotation-label">
            1 · Observability &amp; visibility <span>empty never means fine</span>
          </label>
          <div className="visibility-grid">
            {VISIBILITY_META.map((option) => (
              <button
                type="button"
                key={option.value}
                className={ann.visibility === option.value ? "active" : ""}
                onClick={() => setVisibility(option.value)}
              >
                <strong>{option.label}</strong>
                <small>{option.helper}</small>
              </button>
            ))}
          </div>
        </div>

        {!isLabelled ? (
          <div className="null-explanation">
            <strong>No ground-truth label will be trained as positive.</strong>
            <span>
              Record a concrete reason below so downstream pipelines exclude or treat this observation as an explicit null sample.
            </span>
            <label className="field" style={{ marginTop: 10 }}>
              <span>
                Explicit null reason{" "}
                <em>{schema.requireExplicitNullReason ? "required" : "optional"}</em>
              </span>
              <textarea
                rows={3}
                value={ann.nullReason}
                onChange={(event) =>
                  onPatchAnnotation({ nullReason: event.target.value })
                }
                placeholder="e.g. Subject completely cropped out of frame; audio drowned by siren."
              />
            </label>
          </div>
        ) : (
          <>
            {schema.fields.length > 0 && (
              <div className="annotation-section">
                <label className="annotation-label">
                  2 · Structured labels <span>{schema.fields.length} fields</span>
                </label>
                <div className="inspector-fields-stack">
                  {schema.fields.map((field) => {
                    const value = ann.fields[field.id];
                    return (
                      <div key={field.id} className="inspector-field-block">
                        <div className="inspector-field-title">
                          <span>{field.label}</span>
                          {field.required ? <em>required</em> : <small>optional</small>}
                        </div>
                        {field.description && (
                          <p className="field-help" style={{ marginTop: 2, marginBottom: 6 }}>
                            {field.description}
                          </p>
                        )}

                        {field.type === "single_select" && (
                          <div className="choice-pill-group">
                            {(field.options ?? []).map((opt) => (
                              <button
                                type="button"
                                key={opt}
                                className={value === opt ? "active" : ""}
                                onClick={() =>
                                  setFieldValue(field.id, value === opt ? null : opt)
                                }
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}

                        {field.type === "multi_select" && (
                          <div className="choice-pill-group">
                            {(field.options ?? []).map((opt) => {
                              const current = Array.isArray(value) ? value : [];
                              const active = current.includes(opt);
                              return (
                                <button
                                  type="button"
                                  key={opt}
                                  className={active ? "active" : ""}
                                  onClick={() => {
                                    const next = active
                                      ? current.filter((v) => v !== opt)
                                      : [...current, opt];
                                    setFieldValue(field.id, next);
                                  }}
                                >
                                  {active ? `✓ ${opt}` : opt}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {field.type === "boolean" && (
                          <div className="choice-pill-group">
                            {[
                              { label: "Yes", val: true },
                              { label: "No", val: false },
                            ].map((opt) => (
                              <button
                                type="button"
                                key={opt.label}
                                className={value === opt.val ? "active" : ""}
                                onClick={() =>
                                  setFieldValue(field.id, value === opt.val ? null : opt.val)
                                }
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {field.type === "rating" && (() => {
                          const min = field.min ?? 0;
                          const max = field.max ?? 10;
                          const step = field.step ?? 1;
                          const ticks = buildRatingTicks(min, max, step);
                          if (ticks.length > 0) {
                            return (
                              <div className="score-grid">
                                {ticks.map((tick) => (
                                  <button
                                    type="button"
                                    key={tick}
                                    className={value === tick ? "active" : ""}
                                    onClick={() =>
                                      setFieldValue(field.id, value === tick ? null : tick)
                                    }
                                  >
                                    {tick}
                                  </button>
                                ))}
                              </div>
                            );
                          }
                          return (
                            <input
                              type="number"
                              min={min}
                              max={max}
                              step={step}
                              value={typeof value === "number" ? value : ""}
                              onChange={(event) =>
                                setFieldValue(
                                  field.id,
                                  event.target.value === ""
                                    ? null
                                    : Number(event.target.value),
                                )
                              }
                            />
                          );
                        })()}

                        {field.type === "text" && (
                          <textarea
                            rows={2}
                            value={typeof value === "string" ? value : ""}
                            placeholder={field.placeholder ?? "Enter annotation…"}
                            onChange={(event) => setFieldValue(field.id, event.target.value)}
                          />
                        )}

                        {field.type === "ranking" && (
                          <RankingFieldControl
                            field={field}
                            value={value ?? null}
                            disabled={false}
                            onChange={(nextOrder) => setFieldValue(field.id, nextOrder)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="annotation-section">
              <label className="annotation-label">
                3 · Confidence{" "}
                <span>{schema.requireConfidence ? "required" : "optional"}</span>
              </label>
              <div className="confidence-row">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    type="button"
                    key={score}
                    className={ann.confidence === score ? "active" : ""}
                    onClick={() =>
                      onPatchAnnotation({
                        confidence: ann.confidence === score ? null : score,
                      })
                    }
                  >
                    {score}
                    <small>{score === 1 ? "low" : score === 5 ? "high" : ""}</small>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="annotation-section">
          <label className="field">
            <span>Annotator note</span>
            <textarea
              rows={2}
              value={ann.note}
              onChange={(event) => onPatchAnnotation({ note: event.target.value })}
              placeholder="Edge cases, ambiguous boundaries, or context…"
            />
          </label>
        </div>

        <details className="model-compare">
          <summary>
            Compare model pre-label <span>optional · never ground truth</span>
          </summary>
          <div className="form-grid form-grid--two">
            <label className="field">
              <span>Model label</span>
              <input
                value={ann.modelPrediction?.label ?? ""}
                onChange={(event) =>
                  onPatchAnnotation({
                    modelPrediction: {
                      ...ann.modelPrediction,
                      label: event.target.value,
                    },
                  })
                }
                placeholder="e.g. Positive / person"
              />
            </label>
            <label className="field">
              <span>Model score</span>
              <input
                type="number"
                step="0.01"
                value={ann.modelPrediction?.score ?? ""}
                onChange={(event) =>
                  onPatchAnnotation({
                    modelPrediction: {
                      ...ann.modelPrediction,
                      score:
                        event.target.value === "" ? null : Number(event.target.value),
                    },
                  })
                }
              />
            </label>
            <label className="field field--wide">
              <span>Model version</span>
              <input
                value={ann.modelPrediction?.version ?? ""}
                onChange={(event) =>
                  onPatchAnnotation({
                    modelPrediction: {
                      ...ann.modelPrediction,
                      version: event.target.value,
                    },
                  })
                }
                placeholder="e.g. detector-v2.1"
              />
            </label>
          </div>
        </details>
      </div>

      <div className="annotation-footer">
        <button
          className="secondary-button"
          type="button"
          onClick={() => void onSave()}
          disabled={isSaving}
        >
          {isSaving ? "Saving…" : dirty ? "Save" : "Saved"}
        </button>
        {hasNextItem ? (
          <button
            className="primary-button"
            type="button"
            onClick={() => void onSaveAndNext()}
            disabled={isSaving}
          >
            Save &amp; Next →
          </button>
        ) : (
          <button className="primary-button" type="button" onClick={onGoReview}>
            Review &amp; Export →
          </button>
        )}
      </div>
    </aside>
  );
}
