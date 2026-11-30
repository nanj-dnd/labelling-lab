import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

async function loadTypeScriptModule(relPath, dependencies = {}) {
  const source = await readFile(new URL(relPath, import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: relPath,
  }).outputText;
  const loadedModule = { exports: {} };
  const localRequire = (specifier) => {
    if (Object.hasOwn(dependencies, specifier)) return dependencies[specifier];
    if (specifier.startsWith("node:")) return awaitBuiltin(specifier);
    throw new Error(`Unexpected test dependency: ${specifier}`);
  };
  Function("require", "module", "exports", output)(
    localRequire,
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

import * as nodeCrypto from "node:crypto";
import * as nodeFsPromises from "node:fs/promises";
import * as nodePath from "node:path";

function awaitBuiltin(specifier) {
  if (specifier === "node:crypto") return nodeCrypto;
  if (specifier === "node:fs/promises") return nodeFsPromises;
  if (specifier === "node:path") return nodePath;
  throw new Error(`Unknown builtin ${specifier}`);
}

const schemaMod = await loadTypeScriptModule("../src/app/labelling/lib/general-schema.ts");
const templatesMod = await loadTypeScriptModule("../src/app/labelling/lib/templates.ts", {
  "./general-schema": schemaMod,
});
const validationMod = await loadTypeScriptModule(
  "../src/app/labelling/lib/general-validation.ts",
  { "./general-schema": schemaMod },
);
const importMod = await loadTypeScriptModule(
  "../src/app/labelling/lib/general-import.ts",
  { "./general-schema": schemaMod },
);
const exportMod = await loadTypeScriptModule(
  "../src/app/labelling/lib/general-export.ts",
  {
    "./general-schema": schemaMod,
    "./general-validation": validationMod,
  },
);
const localStoreMod = await loadTypeScriptModule(
  "../src/app/labelling/lib/localStore.ts",
  { "./general-schema": schemaMod },
);

test("starter templates cover all 5 modalities plus AMP cricket preset and blank custom", () => {
  const modalities = new Set(templatesMod.STARTER_TEMPLATES.map((t) => t.modality));
  assert.deepEqual(
    [...modalities].sort(),
    ["audio", "image", "tabular", "text", "video"],
  );
  assert.ok(templatesMod.STARTER_TEMPLATES.some((t) => t.id === "amp_cricket_local"));
  assert.ok(templatesMod.STARTER_TEMPLATES.some((t) => t.id === "blank_custom"));

  const customAudio = templatesMod.createProjectFromTemplate(
    templatesMod.STARTER_TEMPLATES.find((t) => t.id === "blank_custom"),
    { name: "My Audio Task", modality: "audio" },
  );
  assert.equal(customAudio.modality, "audio");
  assert.equal(customAudio.schema.enableTemporalSegments, true);
  assert.equal(customAudio.schema.enableSpatialTools.length, 0);
});

test("normalization clamps spatial coordinates and rejects invalid segments/polygons", () => {
  const normalized = schemaMod.normalizeGeneralProject({
    name: "Norm Test",
    modality: "video",
    schema: {
      modality: "video",
      enableSpatialTools: ["bbox", "polygon"],
      enableTemporalSegments: true,
    },
    items: [
      {
        id: "i1",
        index: 1,
        name: "clip.mp4",
        modality: "video",
        durationMs: 5000,
        annotation: {
          confidence: 99,
          spatial: [
            { kind: "bbox", classId: "c1", x: -0.2, y: 0.5, width: 1.5, height: 0.2 },
            { kind: "polygon", classId: "c1", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
          ],
          segments: [
            { segmentType: "label", classId: "c1", startMs: 3000, endMs: 2000 },
            { segmentType: "label", classId: "c1", startMs: 1000, endMs: 2500 },
          ],
        },
      },
    ],
  });

  const item = normalized.items[0];
  assert.equal(item.annotation.confidence, 5);
  assert.equal(item.annotation.spatial.length, 1);
  assert.equal(item.annotation.spatial[0].x, 0);
  assert.equal(item.annotation.spatial[0].width, 1);
  assert.equal(item.annotation.segments.length, 1);
  assert.equal(item.annotation.segments[0].startMs, 1000);
});

test("validation enforces 'empty never means fine' and checks required fields across modalities", () => {
  const tpl = templatesMod.STARTER_TEMPLATES.find((t) => t.id === "text_ner");
  const project = templatesMod.createProjectFromTemplate(tpl, { name: "NER QA" });
  const item1 = {
    id: "t1",
    index: 1,
    name: "doc1.txt",
    modality: "text",
    sourceType: "inline",
    content: "Priya works at Northstar in Mumbai.",
    annotation: schemaMod.emptyItemAnnotation(),
  };
  const item2 = {
    id: "t2",
    index: 2,
    name: "doc2.txt",
    modality: "text",
    sourceType: "inline",
    content: "Corrupted text ###",
    annotation: {
      ...schemaMod.emptyItemAnnotation(),
      visibility: "low_quality",
      nullReason: "",
    },
  };
  project.items = [item1, item2];

  const issues = validationMod.validateGeneralProject(project);
  assert.ok(issues.some((i) => i.id === "untouched-t1" && i.severity === "blocker"));
  assert.ok(issues.some((i) => i.id === "null-reason-t2" && i.severity === "blocker"));

  // Fill item1 with valid labels and item2 with explicit null reason
  item1.annotation = {
    ...item1.annotation,
    visibility: "labelled",
    confidence: 5,
    fields: {
      sentiment: "Neutral",
      topics: ["Operations"],
      needs_escalation: false,
    },
    textSpans: [
      { id: "s1", classId: "person", start: 0, end: 5, text: "Priya", updatedAt: "" },
      { id: "s2", classId: "org", start: 15, end: 24, text: "Northstar", updatedAt: "" },
    ],
  };
  item2.annotation.nullReason = "Garbled OCR output";

  const resolvedIssues = validationMod.validateGeneralProject(project);
  assert.equal(resolvedIssues.filter((i) => i.severity === "blocker").length, 0);

  const metrics = validationMod.computeProjectMetrics(project);
  assert.equal(metrics.completionPct, 100);
  assert.equal(metrics.explicitNullItems, 1);
  assert.equal(metrics.textSpanCount, 2);
});

test("temporal background derivation and overlap detection work for video/audio", () => {
  const tpl = templatesMod.STARTER_TEMPLATES.find((t) => t.id === "video_temporal");
  const project = templatesMod.createProjectFromTemplate(tpl, { name: "Video QA" });
  project.items = [
    {
      id: "v1",
      index: 1,
      name: "clip.mp4",
      modality: "video",
      sourceType: "upload",
      durationMs: 10000,
      fps: 30,
      annotation: {
        ...schemaMod.emptyItemAnnotation(),
        confidence: 4,
        fields: { camera_view: "Wide / side", execution_score: 8 },
        segments: [
          {
            id: "seg1",
            segmentType: "label",
            classId: "primary_action",
            startMs: 1000,
            endMs: 3000,
            anchorMs: 2000,
            updatedAt: "",
          },
          {
            id: "seg2",
            segmentType: "excluded",
            classId: "replay",
            startMs: 2500,
            endMs: 4500,
            updatedAt: "",
          },
        ],
        coverageComplete: false,
      },
    },
  ];

  const issues = validationMod.validateGeneralProject(project);
  assert.ok(issues.some((i) => i.id.startsWith("seg-overlap-v1")));
  assert.ok(issues.some((i) => i.id === "coverage-v1"));

  // Fix overlap and assert coverage
  project.items[0].annotation.segments[1].startMs = 3500;
  project.items[0].annotation.coverageComplete = true;
  assert.equal(
    validationMod.validateGeneralProject(project).filter((i) => i.severity === "blocker").length,
    0,
  );

  const bg = validationMod.deriveTemporalBackground(10000, project.items[0].annotation.segments);
  assert.deepEqual(bg, [
    { startMs: 0, endMs: 1000 },
    { startMs: 3000, endMs: 3500 },
    { startMs: 4500, endMs: 10000 },
  ]);
});

test("importers parse RFC-4180 CSV with quoted newlines and JSONL records cleanly", () => {
  const csv = '\uFEFFid,prompt,notes\r\n"r1","Line 1\r\nLine 2","Said ""hello"", world"\r\nr2,Simple,OK';
  const parsed = importMod.parseDelimitedText(csv);
  assert.deepEqual(parsed.headers, ["id", "prompt", "notes"]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].prompt, "Line 1\r\nLine 2");
  assert.equal(parsed.rows[0].notes, 'Said "hello", world');

  const jsonl = '{"id":"a","text":"First"}\n{"id":"b","text":"Second"}\n';
  const jsonRecords = importMod.parseJsonlOrJson(jsonl);
  assert.equal(jsonRecords.length, 2);
  const textItems = importMod.recordsToDatasetItems(jsonRecords, {
    modality: "text",
    startIndex: 1,
    textColumn: "text",
  });
  assert.equal(textItems[0].name, "a");
  assert.equal(textItems[1].content, "Second");
});

test("exports produce JSONL, RFC-4180 CSV, COCO pixel coordinates, and round-trip bundles", () => {
  const tpl = templatesMod.STARTER_TEMPLATES.find((t) => t.id === "image_detection");
  const project = templatesMod.createProjectFromTemplate(tpl, { name: "Vision Set" });
  project.items = [
    {
      id: "img1",
      index: 1,
      name: "street.png",
      modality: "image",
      sourceType: "upload",
      width: 1000,
      height: 500,
      sha256: "abc123",
      annotation: {
        ...schemaMod.emptyItemAnnotation("ann1"),
        visibility: "labelled",
        confidence: 5,
        fields: {
          scene_type: "Outdoor daylight",
          attributes: ["Crowded scene"],
          clarity_score: 9,
        },
        spatial: [
          {
            id: "b1",
            kind: "bbox",
            classId: "person",
            x: 0.1,
            y: 0.2,
            width: 0.25,
            height: 0.5,
            visibility: "visible",
            updatedAt: "",
          },
          {
            id: "p1",
            kind: "polygon",
            classId: "vehicle",
            points: [
              { x: 0.5, y: 0.5 },
              { x: 0.7, y: 0.5 },
              { x: 0.7, y: 0.8 },
            ],
            visibility: "visible",
            updatedAt: "",
          },
        ],
        modelPrediction: { label: "person", score: 0.91, version: "det-v1" },
      },
    },
    {
      id: "img2",
      index: 2,
      name: "blur.png",
      modality: "image",
      sourceType: "upload",
      width: 800,
      height: 600,
      annotation: {
        ...schemaMod.emptyItemAnnotation("ann1"),
        visibility: "low_quality",
        nullReason: "Severe motion blur",
        fields: { scene_type: "Night / low light" }, // suppressed on export
      },
    },
  ];

  const jsonlLines = exportMod.exportGeneralJsonl(project, false).split("\n");
  assert.equal(jsonlLines.length, 2);
  const rec1 = JSON.parse(jsonlLines[0]);
  const rec2 = JSON.parse(jsonlLines[1]);
  assert.equal(rec1.qa_status, "validated");
  assert.equal(rec1.model_prediction.version, "det-v1");
  assert.equal(rec2.label.visibility_status, "low_quality");
  assert.deepEqual(rec2.label.fields, {});

  const csvOut = exportMod.exportGeneralCsv(project, false);
  assert.ok(csvOut.includes("\r\n"));
  assert.ok(csvOut.includes("Severe motion blur"));

  const coco = JSON.parse(exportMod.exportCocoJson(project));
  assert.equal(coco.images.length, 2);
  assert.equal(coco.annotations.length, 2);
  assert.deepEqual(coco.annotations[0].bbox, [100, 100, 250, 250]);
  assert.equal(coco.annotations[1].segmentation[0].length, 6);

  const bundleRaw = exportMod.exportProjectBundleJson(project);
  const restored = importMod.parseProjectBundleJson(bundleRaw);
  assert.equal(restored.name, "Vision Set");
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items[0].annotation.spatial.length, 2);
});

test("localStore handles CRUD, optimistic concurrency, media SHA-256, byte ranges, and path traversal safety", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "label-lab-test-"));
  try {
    const created = await localStoreMod.createLocalProject(
      { name: "Local Store Test", modality: "tabular" },
      tempDir,
    );
    assert.equal(created.revision, 1);

    const listed = await localStoreMod.listLocalProjects(tempDir);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, created.id);

    const updated = await localStoreMod.updateLocalProject(
      created.id,
      { ...created, name: "Renamed", revision: 1 },
      tempDir,
    );
    assert.equal(updated.revision, 2);
    assert.equal(updated.name, "Renamed");

    await assert.rejects(
      () =>
        localStoreMod.updateLocalProject(
          created.id,
          { ...updated, revision: 1 },
          tempDir,
        ),
      (err) => err.statusCode === 409,
    );

    const mediaMeta = await localStoreMod.saveLocalMedia(
      created.id,
      {
        filename: "sample.bin",
        mimeType: "application/octet-stream",
        bytes: Buffer.from("0123456789"),
      },
      tempDir,
    );
    assert.equal(mediaMeta.sizeBytes, 10);
    assert.equal(mediaMeta.sha256.length, 64);

    assert.deepEqual(localStoreMod.parseByteRange("bytes=0-3", 10), { start: 0, end: 3 });
    assert.deepEqual(localStoreMod.parseByteRange("bytes=6-", 10), { start: 6, end: 9 });
    assert.deepEqual(localStoreMod.parseByteRange("bytes=-2", 10), { start: 8, end: 9 });
    assert.throws(
      () => localStoreMod.parseByteRange("bytes=20-30", 10),
      (err) => err.statusCode === 416,
    );

    assert.throws(
      () => localStoreMod.assertSafeId("../etc/passwd"),
      (err) => err.statusCode === 400,
    );

    await localStoreMod.deleteLocalMedia(created.id, mediaMeta.id, tempDir);
    await localStoreMod.deleteLocalProject(created.id, tempDir);
    assert.deepEqual(await localStoreMod.listLocalProjects(tempDir), []);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("dual-mode gate and AuthContext degrade gracefully when Supabase is unconfigured", async () => {
  const [supabaseSrc, authSrc, gateSrc] = await Promise.all([
    readFile(new URL("../src/app/lib/supabase.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/contexts/AuthContext.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/labelling/LabellingGate.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(supabaseSrc, /export function isSupabaseConfigured/);
  assert.match(authSrc, /if \(!supabaseConfigured\)/);
  assert.match(gateSrc, /useState<StorageMode>\("local"\)/);
  assert.match(gateSrc, /GeneralLab/);
});

test("site metadata and brand marks show Labelling Lab instead of AMP Labelling Lab", async () => {
  const [layoutSrc, pageSrc, generalLabSrc, labelLabSrc, gateSrc] = await Promise.all([
    readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/labelling/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/labelling/components/GeneralLab.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/labelling/LabelLab.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/labelling/LabellingGate.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(layoutSrc, /title:\s*"Labelling Lab"/);
  assert.match(pageSrc, /title:\s*"Labelling Lab"/);
  assert.match(generalLabSrc, /<span>labelling<\/span>\s*<i>lab<\/i>/);
  assert.match(labelLabSrc, /<span>labelling<\/span><i>lab<\/i>/);
  assert.doesNotMatch(labelLabSrc, /AMP Label Lab home/);
  assert.doesNotMatch(gateSrc, />\s*amp\s*<\/div>/);
});
