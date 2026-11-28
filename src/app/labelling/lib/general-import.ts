import {
  type DatasetItem,
  type GeneralProject,
  type Modality,
  emptyItemAnnotation,
  makeId,
  normalizeGeneralProject,
} from "./general-schema";

export interface ParsedTabularData {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * RFC-4180 compliant delimited text parser (CSV/TSV).
 * Handles BOM, quoted commas/tabs, escaped double quotes (""), and embedded CRLF/LF newlines.
 */
export function parseDelimitedText(rawText: string, delimiter = ","): ParsedTabularData {
  const input = rawText.replace(/^\uFEFF/, "");
  if (!input.trim()) return { headers: [], rows: [] };

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && input[i + 1] === "\n") {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter((cells) => cells.some((value) => value.trim() !== ""));
  if (nonEmptyRows.length === 0) return { headers: [], rows: [] };

  const headers = nonEmptyRows[0].map((header, idx) => header.trim() || `col_${idx + 1}`);
  const rows = nonEmptyRows.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = cells[c] ?? "";
    }
    return obj;
  });

  return { headers, rows };
}

export function parseJsonlOrJson(rawText: string): Record<string, unknown>[] {
  const text = rawText.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  if (text.startsWith("[")) {
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of records.");
    return parsed.map((entry, idx) =>
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : { value: entry, row: idx + 1 },
    );
  }

  if (text.startsWith("{")) {
    try {
      const single = JSON.parse(text) as unknown;
      if (single && typeof single === "object" && !Array.isArray(single)) {
        const obj = single as Record<string, unknown>;
        if (Array.isArray(obj.items)) {
          return obj.items.map((entry) =>
            entry && typeof entry === "object" ? (entry as Record<string, unknown>) : { value: entry },
          );
        }
        return [obj];
      }
    } catch {
      // Fall through to JSONL line-by-line parsing.
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((line, idx) => {
    const parsed = JSON.parse(line) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed, row: idx + 1 };
  });
}

function pickPrimaryText(record: Record<string, unknown>, textColumn?: string): string {
  if (textColumn && record[textColumn] !== undefined && record[textColumn] !== null) {
    return String(record[textColumn]);
  }
  const preferredKeys = ["text", "content", "document", "body", "prompt", "utterance", "sentence"];
  for (const key of preferredKeys) {
    const found = Object.keys(record).find((k) => k.toLowerCase() === key);
    if (found && record[found] !== undefined && record[found] !== null) {
      return String(record[found]);
    }
  }
  return Object.entries(record)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join("\n");
}

function pickItemName(record: Record<string, unknown>, index: number, fallbackPrefix: string): string {
  const preferred = ["name", "title", "id", "filename", "sample_id", "record_id"];
  for (const key of preferred) {
    const found = Object.keys(record).find((k) => k.toLowerCase() === key);
    if (found && record[found] !== undefined && String(record[found]).trim()) {
      return String(record[found]).trim().slice(0, 80);
    }
  }
  return `${fallbackPrefix} ${index}`;
}

export function recordsToDatasetItems(
  records: Record<string, unknown>[],
  options: {
    modality: Extract<Modality, "text" | "tabular">;
    startIndex: number;
    annotator?: string;
    reviewer?: string;
    textColumn?: string;
    sourceFileName?: string;
  },
): DatasetItem[] {
  return records.map((record, offset) => {
    const index = options.startIndex + offset;
    const itemName = pickItemName(
      record,
      index,
      options.modality === "text" ? "Document" : "Record",
    );
    return {
      id: makeId("item"),
      index,
      name: itemName,
      modality: options.modality,
      sourceType: "imported_row",
      content: options.modality === "text" ? pickPrimaryText(record, options.textColumn) : undefined,
      record: options.modality === "tabular" ? record : undefined,
      meta: options.sourceFileName ? { sourceFile: options.sourceFileName } : undefined,
      annotation: emptyItemAnnotation(options.annotator ?? "", options.reviewer ?? ""),
    };
  });
}

export function parseProjectBundleJson(rawText: string): GeneralProject {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid project bundle JSON.");
  }
  const obj = parsed as Record<string, unknown>;
  const projectCandidate =
    obj.project && typeof obj.project === "object" ? obj.project : obj;
  const normalized = normalizeGeneralProject(projectCandidate);
  // Assign a fresh ID when importing as a new copy if desired by caller, or keep normalized.
  return normalized;
}
