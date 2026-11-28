"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  EXCLUSION_REASON_PRESETS,
  makeId,
  type DatasetItem,
  type GeneralSchema,
  type ItemAnnotation,
  type TemporalSegmentAnnotation,
} from "../lib/general-schema";
import { deriveTemporalBackground } from "../lib/general-validation";
import {
  formatTime,
  frameIndexForMs,
  frameTimeMs,
  parseTimecode,
  steppedFrameTimeMs,
} from "../lib/timecode";
import {
  SpatialCanvasOverlay,
  SpatialToolbarAndList,
  type ActiveCanvasTool,
} from "./SpatialCanvasOverlay";

interface VideoAnnotatorProps {
  item: DatasetItem;
  schema: GeneralSchema;
  onPatchAnnotation: (patch: Partial<ItemAnnotation>) => void;
  onUpdateMediaMeta: (meta: { durationMs?: number; width?: number; height?: number }) => void;
}

export function VideoAnnotator({
  item,
  schema,
  onPatchAnnotation,
  onUpdateMediaMeta,
}: VideoAnnotatorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [precisionAnchorMs, setPrecisionAnchorMs] = useState(0);
  const [timecodeDraft, setTimecodeDraft] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>(
    item.annotation.segments[0]?.id ?? "",
  );
  const [activeTool, setActiveTool] = useState<ActiveCanvasTool>("select");
  const [activeClassId, setActiveClassId] = useState<string>(schema.classes[0]?.id ?? "");
  const [selectedShapeId, setSelectedShapeId] = useState<string>("");
  const [showOverlay, setShowOverlay] = useState<boolean>(
    schema.enableSpatialTools.length > 0,
  );
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [timeError, setTimeError] = useState("");

  const fps = item.fps || 30;
  const durationMs = item.durationMs || 10_000;
  const currentFrame = Math.min(
    frameIndexForMs(durationMs, fps),
    frameIndexForMs(currentMs, fps),
  );
  const precisionWindowMs = Math.min(2000, durationMs);
  const precisionStartMs = Math.max(
    0,
    Math.min(precisionAnchorMs - precisionWindowMs / 2, durationMs - precisionWindowMs),
  );
  const precisionEndMs = Math.min(durationMs, precisionStartMs + precisionWindowMs);

  const effectiveClassId =
    schema.classes.some((c) => c.id === activeClassId)
      ? activeClassId
      : schema.classes[0]?.id ?? "";

  const classMap = useMemo(
    () => new Map(schema.classes.map((c) => [c.id, c])),
    [schema.classes],
  );

  const selectedSegment = item.annotation.segments.find(
    (seg) => seg.id === selectedSegmentId,
  );
  const labelSegments = item.annotation.segments.filter(
    (seg) => seg.segmentType === "label",
  );
  const excludedSegments = item.annotation.segments.filter(
    (seg) => seg.segmentType === "excluded",
  );

  // Show frame spatial shapes pinned near current frame (within 1.5 frame tolerance), or all if user picks one.
  const frameToleranceMs = Math.max(25, Math.round(1000 / fps));
  const activeFrameShapes = item.annotation.spatial.filter(
    (shape) =>
      shape.frameMs === undefined ||
      Math.abs(shape.frameMs - currentMs) <= frameToleranceMs,
  );

  function seek(ms: number) {
    const next = Math.max(0, Math.min(ms, durationMs));
    if (videoRef.current) {
      videoRef.current.currentTime = next / 1000;
    }
    setCurrentMs(next);
    if (next < precisionStartMs || next > precisionEndMs) {
      setPrecisionAnchorMs(next);
    }
  }

  function stepFrames(delta: number) {
    videoRef.current?.pause();
    seek(frameTimeMs(currentFrame + delta, fps));
  }

  function nudgeMs(delta: number) {
    videoRef.current?.pause();
    seek(currentMs + delta);
  }

  function commitTimecode(raw: string) {
    const parsed = parseTimecode(raw);
    if (parsed === null) {
      setTimecodeDraft(null);
      setTimeError("Enter MM:SS.mmm, HH:MM:SS.mmm, or seconds.");
      return;
    }
    setTimeError("");
    videoRef.current?.pause();
    seek(parsed);
    setPrecisionAnchorMs(Math.max(0, Math.min(parsed, durationMs)));
    setTimecodeDraft(null);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, button")) return;
      const video = videoRef.current;
      if (!video) return;

      if (event.code === "Space") {
        event.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else if (
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight" ||
        event.key === "," ||
        event.key === "."
      ) {
        event.preventDefault();
        video.pause();
        const dir = event.key === "ArrowLeft" || event.key === "," ? -1 : 1;
        const frames = event.shiftKey ? 10 : 1;
        const nextMs = steppedFrameTimeMs(
          video.currentTime * 1000,
          fps,
          dir * frames,
          durationMs,
        );
        video.currentTime = nextMs / 1000;
        setCurrentMs(nextMs);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [durationMs, fps]);

  function addSegment(segmentType: "label" | "excluded") {
    const anchor = Math.round(currentMs);
    const startMs = Math.max(0, anchor - 1000);
    const endMs = Math.min(durationMs, Math.max(startMs + 500, anchor + 1000));
    const created: TemporalSegmentAnnotation = {
      id: makeId("seg"),
      segmentType,
      classId:
        segmentType === "excluded"
          ? EXCLUSION_REASON_PRESETS[0].id
          : effectiveClassId || schema.classes[0]?.id || "segment",
      startMs,
      endMs,
      anchorMs: segmentType === "label" ? anchor : null,
      note: "",
      updatedAt: new Date().toISOString(),
    };
    onPatchAnnotation({
      segments: [...item.annotation.segments, created].sort(
        (a, b) => a.startMs - b.startMs,
      ),
    });
    setSelectedSegmentId(created.id);
  }

  function updateSegment(id: string, patch: Partial<TemporalSegmentAnnotation>) {
    onPatchAnnotation({
      segments: item.annotation.segments
        .map((seg) =>
          seg.id === id
            ? { ...seg, ...patch, updatedAt: new Date().toISOString() }
            : seg,
        )
        .sort((a, b) => a.startMs - b.startMs),
    });
  }

  function removeSegment(id: string) {
    const next = item.annotation.segments.filter((s) => s.id !== id);
    onPatchAnnotation({ segments: next });
    if (selectedSegmentId === id) {
      setSelectedSegmentId(next[0]?.id ?? "");
    }
  }

  // Merge frame spatial edits back into item.annotation.spatial without losing shapes from other timestamps.
  function handleFrameSpatialChange(nextVisibleShapes: typeof activeFrameShapes) {
    const hiddenIds = new Set(
      item.annotation.spatial
        .filter((s) => !activeFrameShapes.some((vis) => vis.id === s.id))
        .map((s) => s.id),
    );
    const preserved = item.annotation.spatial.filter((s) => hiddenIds.has(s.id));
    onPatchAnnotation({ spatial: [...preserved, ...nextVisibleShapes] });
  }

  const backgroundCount = item.annotation.coverageComplete
    ? deriveTemporalBackground(durationMs, item.annotation.segments).length
    : 0;

  return (
    <div className="modality-stage video-stage-wrapper">
      <div className="video-workspace">
        <div className="video-stage video-stage--with-overlay">
          {item.mediaUrl ? (
            <video
              ref={videoRef}
              src={item.mediaUrl}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={(event) => {
                const video = event.currentTarget;
                const d = Math.round(video.duration * 1000);
                onUpdateMediaMeta({
                  durationMs: Number.isFinite(d) && d > 0 ? d : undefined,
                  width: video.videoWidth || undefined,
                  height: video.videoHeight || undefined,
                });
              }}
              onTimeUpdate={(event) => {
                const next = event.currentTarget.currentTime * 1000;
                setCurrentMs(next);
                if (next < precisionStartMs || next > precisionEndMs) {
                  setPrecisionAnchorMs(next);
                }
              }}
              onSeeked={(event) => {
                const next = event.currentTarget.currentTime * 1000;
                setCurrentMs(next);
                if (next < precisionStartMs || next > precisionEndMs) {
                  setPrecisionAnchorMs(next);
                }
              }}
            />
          ) : (
            <div className="empty-list">
              <strong>No video attached</strong>
            </div>
          )}

          {showOverlay && schema.enableSpatialTools.length > 0 && item.mediaUrl && (
            <SpatialCanvasOverlay
              shapes={activeFrameShapes}
              classes={schema.classes}
              enabledTools={schema.enableSpatialTools}
              activeTool={activeTool}
              activeClassId={effectiveClassId}
              selectedShapeId={selectedShapeId}
              frameMs={Math.round(currentMs)}
              showLabels={showLabels}
              onSelectTool={setActiveTool}
              onSelectClassId={setActiveClassId}
              onSelectShapeId={setSelectedShapeId}
              onChangeShapes={handleFrameSpatialChange}
            />
          )}

          <div className="video-overlay-top">
            <span>{fps} fps</span>
            <span>Frame {currentFrame}</span>
            <select
              aria-label="Playback speed"
              value={playbackRate}
              onChange={(event) => {
                const rate = Number(event.target.value);
                setPlaybackRate(rate);
                if (videoRef.current) videoRef.current.playbackRate = rate;
              }}
            >
              {[0.25, 0.5, 1, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
          </div>
          <div className="timecode">{formatTime(currentMs)}</div>
        </div>

        {/* Interactive Temporal Timeline Bar */}
        <div
          className="timeline-track"
          role="slider"
          aria-label="Video timeline"
          aria-valuemin={0}
          aria-valuemax={durationMs}
          aria-valuenow={Math.round(currentMs)}
          tabIndex={0}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
            seek(ratio * durationMs);
          }}
        >
          {item.annotation.segments.map((seg) => {
            const leftPct = (seg.startMs / Math.max(1, durationMs)) * 100;
            const widthPct = Math.max(
              0.8,
              ((seg.endMs - seg.startMs) / Math.max(1, durationMs)) * 100,
            );
            const cls = classMap.get(seg.classId);
            const bg =
              seg.segmentType === "excluded"
                ? "#e97c68"
                : cls?.color ?? "#a8f07a";
            return (
              <div
                key={seg.id}
                className={`timeline-segment ${selectedSegmentId === seg.id ? "active" : ""}`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%`, background: bg }}
                title={`${seg.segmentType === "excluded" ? "Excluded" : cls?.name ?? seg.classId}: ${formatTime(seg.startMs)} → ${formatTime(seg.endMs)}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedSegmentId(seg.id);
                  seek(seg.anchorMs ?? seg.startMs);
                }}
              />
            );
          })}
          <div
            className="timeline-playhead"
            style={{ left: `${(currentMs / Math.max(1, durationMs)) * 100}%` }}
          />
        </div>

        <div className="precision-controls">
          <div className="frame-controls">
            <button type="button" onClick={() => stepFrames(-10)}>
              −10f
            </button>
            <button type="button" onClick={() => stepFrames(-1)}>
              −1 frame
            </button>
            <div className="frame-readout">
              <strong>Frame {currentFrame}</strong>
              <span>{formatTime(currentMs)}</span>
            </div>
            <button type="button" onClick={() => stepFrames(1)}>
              +1 frame
            </button>
            <button type="button" onClick={() => stepFrames(10)}>
              +10f
            </button>
          </div>

          <div className="precision-scrubber">
            <div className="precision-heading">
              <span>
                <strong>Precision scrub</strong>
                <small>2-second window · 1 ms steps</small>
              </span>
              <label className="exact-time-field">
                <span>Exact time</span>
                <input
                  type="text"
                  value={timecodeDraft ?? formatTime(currentMs)}
                  onFocus={() => setTimecodeDraft(formatTime(currentMs))}
                  onChange={(event) => setTimecodeDraft(event.target.value)}
                  onBlur={(event) => commitTimecode(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") setTimecodeDraft(null);
                  }}
                />
              </label>
            </div>

            <div className="fine-scrub-row">
              <input
                className="fine-scrubber"
                type="range"
                min={Math.round(precisionStartMs)}
                max={Math.max(Math.round(precisionStartMs), Math.round(precisionEndMs))}
                step={1}
                value={Math.round(
                  Math.max(precisionStartMs, Math.min(currentMs, precisionEndMs)),
                )}
                onChange={(event) => {
                  videoRef.current?.pause();
                  seek(Number(event.target.value));
                }}
              />
              <div className="fine-scrub-scale">
                <span>{formatTime(precisionStartMs)}</span>
                <span>{formatTime(precisionEndMs)}</span>
              </div>
            </div>

            <div className="precision-actions">
              <div className="nudge-controls">
                <button type="button" onClick={() => nudgeMs(-100)}>
                  −100 ms
                </button>
                <button type="button" onClick={() => nudgeMs(-10)}>
                  −10 ms
                </button>
                <button type="button" onClick={() => nudgeMs(10)}>
                  +10 ms
                </button>
                <button type="button" onClick={() => nudgeMs(100)}>
                  +100 ms
                </button>
                <button type="button" onClick={() => setPrecisionAnchorMs(currentMs)}>
                  Centre window
                </button>
              </div>
              {selectedSegment && (
                <div className="quick-marker-controls">
                  <span>Set segment bounds</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSegment(selectedSegment.id, { startMs: Math.round(currentMs) })
                    }
                  >
                    Start
                  </button>
                  {selectedSegment.segmentType === "label" && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSegment(selectedSegment.id, { anchorMs: Math.round(currentMs) })
                      }
                    >
                      Anchor
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateSegment(selectedSegment.id, { endMs: Math.round(currentMs) })
                    }
                  >
                    End
                  </button>
                </div>
              )}
            </div>
            {timeError && <p className="evidence-inline-error">{timeError}</p>}
          </div>
        </div>
      </div>

      {schema.enableSpatialTools.length > 0 && (
        <div className="video-spatial-drawer">
          <div className="clip-extras-heading">
            <h3>
              Frame spatial annotations ({activeFrameShapes.length} on frame ·{" "}
              {item.annotation.spatial.length} total)
            </h3>
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
            >
              {showOverlay ? "Hide frame overlay" : "Draw on current frame"}
            </button>
          </div>
          {showOverlay && (
            <SpatialToolbarAndList
              shapes={item.annotation.spatial}
              classes={schema.classes}
              enabledTools={schema.enableSpatialTools}
              activeTool={activeTool}
              activeClassId={effectiveClassId}
              selectedShapeId={selectedShapeId}
              showLabels={showLabels}
              onSelectTool={setActiveTool}
              onSelectClassId={setActiveClassId}
              onSelectShapeId={setSelectedShapeId}
              onToggleLabels={() => setShowLabels((v) => !v)}
              onChangeShapes={(spatial) => onPatchAnnotation({ spatial })}
              onJumpToFrame={(frameMs) => {
                videoRef.current?.pause();
                seek(frameMs);
              }}
            />
          )}
        </div>
      )}

      {schema.enableTemporalSegments && (
        <div className="video-segments-section">
          <div className="clip-extras-heading">
            <h3>
              Temporal segments ({labelSegments.length} labelled · {excludedSegments.length} excluded)
            </h3>
            <div className="inline-actions">
              <button type="button" className="primary-button" onClick={() => addSegment("label")}>
                + Add segment at playhead
              </button>
              {schema.enableExcludedSpans && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => addSegment("excluded")}
                >
                  + Add exclusion
                </button>
              )}
            </div>
          </div>

          {item.annotation.segments.length === 0 ? (
            <p className="clip-extras-empty">
              No temporal segments yet. Seek to an action and click “+ Add segment at playhead”.
            </p>
          ) : (
            <div className="temporal-segments-grid">
              {item.annotation.segments.map((seg, idx) => {
                const isExcluded = seg.segmentType === "excluded";
                return (
                  <div
                    key={seg.id}
                    className={`temporal-segment-card ${selectedSegmentId === seg.id ? "active" : ""} ${isExcluded ? "temporal-segment-card--excluded" : ""}`}
                    onClick={() => setSelectedSegmentId(seg.id)}
                  >
                    <div className="temporal-segment-top">
                      <strong>
                        {isExcluded ? "Excluded" : `Segment #${idx + 1}`} ·{" "}
                        {formatTime(seg.startMs)} → {formatTime(seg.endMs)}
                      </strong>
                      <div className="inline-actions">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            seek(seg.startMs);
                          }}
                        >
                          Seek
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSegment(seg.id);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="form-grid form-grid--two">
                      <label className="field">
                        <span>{isExcluded ? "Exclusion reason" : "Class"}</span>
                        <select
                          value={seg.classId}
                          onChange={(e) => updateSegment(seg.id, { classId: e.target.value })}
                        >
                          {(isExcluded ? EXCLUSION_REASON_PRESETS : schema.classes).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Note</span>
                        <input
                          value={seg.note ?? ""}
                          onChange={(e) => updateSegment(seg.id, { note: e.target.value })}
                          placeholder="Optional segment note…"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {schema.requireCoverageAssertion && (
            <label className="coverage-row" style={{ marginTop: 12 }}>
              <input
                type="checkbox"
                checked={item.annotation.coverageComplete}
                onChange={(e) => onPatchAnnotation({ coverageComplete: e.target.checked })}
              />
              <span>
                Every target segment in this video is marked ({backgroundCount} background negative gaps will be derived at export).
              </span>
            </label>
          )}
        </div>
      )}

      <p className="keyboard-hint">
        <kbd>Space</kbd> play / pause <kbd>←</kbd>
        <kbd>→</kbd> or <kbd>,</kbd>
        <kbd>.</kbd> ±1 frame <kbd>Shift</kbd> + arrow ±10 frames
      </p>
    </div>
  );
}
