"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  makeId,
  type DatasetItem,
  type GeneralSchema,
  type ItemAnnotation,
  type TextSpanAnnotation,
} from "../lib/general-schema";

interface TextAnnotatorProps {
  item: DatasetItem;
  schema: GeneralSchema;
  onPatchAnnotation: (patch: Partial<ItemAnnotation>) => void;
}

interface PendingSelection {
  start: number;
  end: number;
  text: string;
}

function getTextOffsetsWithin(container: HTMLElement, range: Range): { start: number; end: number } | null {
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }
  const pre = document.createRange();
  pre.selectNodeContents(container);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;

  const full = document.createRange();
  full.selectNodeContents(container);
  full.setEnd(range.endContainer, range.endOffset);
  const end = full.toString().length;
  if (end <= start) return null;
  return { start, end };
}

export function TextAnnotator({
  item,
  schema,
  onPatchAnnotation,
}: TextAnnotatorProps) {
  const readerRef = useRef<HTMLDivElement>(null);
  const [activeClassId, setActiveClassId] = useState<string>(schema.classes[0]?.id ?? "");
  const [autoTagOnSelect, setAutoTagOnSelect] = useState<boolean>(true);
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [selectedSpanId, setSelectedSpanId] = useState<string>("");

  const text = item.content ?? "";
  const effectiveClassId =
    schema.classes.some((cls) => cls.id === activeClassId)
      ? activeClassId
      : schema.classes[0]?.id ?? "";

  const classMap = useMemo(
    () => new Map(schema.classes.map((cls) => [cls.id, cls])),
    [schema.classes],
  );

  function addSpan(start: number, end: number, classId: string) {
    if (!classId || end <= start) return;
    const sliced = text.slice(start, end);
    if (!sliced.trim()) return;

    const existing = item.annotation.textSpans;
    if (!schema.allowOverlappingTextSpans) {
      const overlaps = existing.some((s) => start < s.end && s.start < end);
      if (overlaps) return;
    }

    const span: TextSpanAnnotation = {
      id: makeId("span"),
      classId,
      start,
      end,
      text: sliced,
      updatedAt: new Date().toISOString(),
    };
    const next = [...existing, span].sort((a, b) => a.start - b.start || a.end - b.end);
    onPatchAnnotation({ textSpans: next });
    setSelectedSpanId(span.id);
    setPending(null);
    window.getSelection()?.removeAllRanges();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select")) return;
      if (/^[1-9]$/.test(event.key)) {
        const cls =
          schema.classes.find((c) => c.hotkey === event.key) ??
          schema.classes[Number(event.key) - 1];
        if (cls) {
          setActiveClassId(cls.id);
          if (pending) {
            event.preventDefault();
            addSpan(pending.start, pending.end, cls.id);
          }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function handleMouseUp() {
    if (!schema.enableTextSpans || !readerRef.current) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setPending(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const offsets = getTextOffsetsWithin(readerRef.current, range);
    if (!offsets) return;
    const slice = text.slice(offsets.start, offsets.end);
    if (!slice.trim()) return;

    if (autoTagOnSelect && effectiveClassId) {
      addSpan(offsets.start, offsets.end, effectiveClassId);
    } else {
      setPending({ start: offsets.start, end: offsets.end, text: slice });
    }
  }

  // Render clean non-overlapping highlight segments; overlapping spans still show in the list below.
  const renderNodes = useMemo(() => {
    const spans = [...item.annotation.textSpans].sort(
      (a, b) => a.start - b.start || a.end - b.end,
    );
    const nodes: { key: string; text: string; span?: TextSpanAnnotation }[] = [];
    let cursor = 0;

    for (const span of spans) {
      if (span.start < cursor) continue;
      if (span.start > cursor) {
        nodes.push({ key: `plain-${cursor}`, text: text.slice(cursor, span.start) });
      }
      nodes.push({
        key: span.id,
        text: text.slice(span.start, span.end),
        span,
      });
      cursor = span.end;
    }
    if (cursor < text.length) {
      nodes.push({ key: `plain-end-${cursor}`, text: text.slice(cursor) });
    }
    return nodes;
  }, [item.annotation.textSpans, text]);

  return (
    <div className="modality-stage text-stage">
      {schema.enableTextSpans && schema.classes.length > 0 && (
        <div className="text-toolbar">
          <div className="class-palette-bar">
            <span>Entity tag</span>
            {schema.classes.map((cls) => (
              <button
                type="button"
                key={cls.id}
                className={`class-chip ${effectiveClassId === cls.id ? "active" : ""}`}
                onClick={() => {
                  setActiveClassId(cls.id);
                  if (pending) addSpan(pending.start, pending.end, cls.id);
                }}
              >
                <i style={{ background: cls.color }} />
                <strong>{cls.name}</strong>
                {cls.hotkey ? <kbd>{cls.hotkey}</kbd> : null}
              </button>
            ))}
          </div>
          <label className="schema-check-row">
            <input
              type="checkbox"
              checked={autoTagOnSelect}
              onChange={(event) => setAutoTagOnSelect(event.target.checked)}
            />
            <span>Auto-tag on mouse selection</span>
          </label>
        </div>
      )}

      {pending && (
        <div className="pending-span-bar">
          <span>
            Selected <code>{pending.text}</code> [{pending.start}..{pending.end}] — pick a class above or press hotkey
          </span>
          <button type="button" onClick={() => setPending(null)}>
            Clear
          </button>
        </div>
      )}

      <div
        ref={readerRef}
        className="text-document-reader"
        onMouseUp={handleMouseUp}
      >
        {text ? (
          renderNodes.map((node) => {
            if (!node.span) return <span key={node.key}>{node.text}</span>;
            const cls = classMap.get(node.span.classId);
            const color = cls?.color ?? "#467735";
            return (
              <mark
                key={node.key}
                data-label={cls?.name ?? node.span.classId}
                className={`ner-mark ${selectedSpanId === node.span.id ? "active" : ""}`}
                style={
                  {
                    "--ner-color": color,
                    backgroundColor: `${color}28`,
                    borderBottom: `2px solid ${color}`,
                  } as CSSProperties
                }
                onClick={() => setSelectedSpanId(node.span!.id)}
              >
                {node.text}
              </mark>
            );
          })
        ) : (
          <span className="muted-placeholder">Empty text item.</span>
        )}
      </div>

      {schema.enableTextSpans && (
        <div className="span-list-panel">
          <div className="spatial-region-header">
            <strong>Tagged spans ({item.annotation.textSpans.length})</strong>
            <small>Select text in the document above to tag entities</small>
          </div>
          {item.annotation.textSpans.length === 0 ? (
            <p className="clip-extras-empty">No spans tagged yet.</p>
          ) : (
            <div className="span-chip-list">
              {item.annotation.textSpans.map((span) => {
                const cls = classMap.get(span.classId);
                return (
                  <div
                    key={span.id}
                    className={`span-chip-row ${selectedSpanId === span.id ? "active" : ""}`}
                  >
                    <i style={{ background: cls?.color ?? "#467735" }} />
                    <strong>{span.text}</strong>
                    <small>
                      [{span.start}..{span.end}]
                    </small>
                    <select
                      value={span.classId}
                      onChange={(event) =>
                        onPatchAnnotation({
                          textSpans: item.annotation.textSpans.map((s) =>
                            s.id === span.id ? { ...s, classId: event.target.value } : s,
                          ),
                        })
                      }
                    >
                      {schema.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        onPatchAnnotation({
                          textSpans: item.annotation.textSpans.filter((s) => s.id !== span.id),
                        });
                        if (selectedSpanId === span.id) setSelectedSpanId("");
                      }}
                      aria-label={`Remove span ${span.text}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
