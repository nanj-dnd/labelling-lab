"use client";

import { useState } from "react";
import { type DatasetItem } from "../lib/general-schema";

interface TabularAnnotatorProps {
  item: DatasetItem;
  allItems: DatasetItem[];
  onSelectItem: (id: string) => void;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export function TabularAnnotator({
  item,
  allItems,
  onSelectItem,
}: TabularAnnotatorProps) {
  const [showRawJson, setShowRawJson] = useState(false);
  const record = item.record ?? {};
  const entries = Object.entries(record);

  // Detect common LLM evaluation / comparison keys to render side-by-side cleanly.
  const promptEntry = entries.find(([k]) =>
    ["prompt", "question", "query", "input", "instruction"].includes(k.toLowerCase()),
  );
  const responseAEntry = entries.find(([k]) =>
    ["response_a", "output_a", "chosen", "model_a", "answer_a"].includes(k.toLowerCase()),
  );
  const responseBEntry = entries.find(([k]) =>
    ["response_b", "output_b", "rejected", "model_b", "answer_b"].includes(k.toLowerCase()),
  );

  const featuredKeys = new Set(
    [promptEntry?.[0], responseAEntry?.[0], responseBEntry?.[0]].filter(Boolean),
  );
  const remainingEntries = entries.filter(([k]) => !featuredKeys.has(k));

  return (
    <div className="modality-stage tabular-stage">
      <div className="image-stage-topbar">
        <span>
          <strong>Record #{item.index}</strong> · {item.name} ({entries.length} fields)
        </span>
        <button
          type="button"
          className="secondary-button"
          onClick={() => setShowRawJson((v) => !v)}
        >
          {showRawJson ? "Structured view" : "Raw JSON"}
        </button>
      </div>

      {showRawJson ? (
        <pre className="tabular-raw-json">{JSON.stringify(record, null, 2)}</pre>
      ) : (
        <div className="tabular-cards-stack">
          {promptEntry && (
            <div className="tabular-prompt-card">
              <span>{promptEntry[0]}</span>
              <p>{formatCellValue(promptEntry[1])}</p>
            </div>
          )}

          {(responseAEntry || responseBEntry) && (
            <div className="tabular-compare-grid">
              {responseAEntry && (
                <div className="tabular-compare-card">
                  <span>{responseAEntry[0]}</span>
                  <pre>{formatCellValue(responseAEntry[1])}</pre>
                </div>
              )}
              {responseBEntry && (
                <div className="tabular-compare-card">
                  <span>{responseBEntry[0]}</span>
                  <pre>{formatCellValue(responseBEntry[1])}</pre>
                </div>
              )}
            </div>
          )}

          <div className="tabular-kv-grid">
            {remainingEntries.length === 0 && !promptEntry && !responseAEntry ? (
              <p className="clip-extras-empty">No record columns present.</p>
            ) : (
              remainingEntries.map(([key, value]) => (
                <div key={key} className="tabular-kv-row">
                  <span>{key}</span>
                  <pre>{formatCellValue(value)}</pre>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {allItems.length > 1 && (
        <div className="tabular-batch-strip">
          <div className="spatial-region-header">
            <strong>Dataset rows ({allItems.length})</strong>
            <small>Click any row to jump</small>
          </div>
          <div className="tabular-mini-table">
            {allItems.map((row) => (
              <button
                type="button"
                key={row.id}
                className={`tabular-mini-row ${row.id === item.id ? "active" : ""}`}
                onClick={() => onSelectItem(row.id)}
              >
                <strong>#{row.index}</strong>
                <span>{row.name}</span>
                <em>{row.annotation.visibility}</em>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
