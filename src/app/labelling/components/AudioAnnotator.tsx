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
import { formatTime } from "../lib/timecode";

interface AudioAnnotatorProps {
  item: DatasetItem;
  schema: GeneralSchema;
  onPatchAnnotation: (patch: Partial<ItemAnnotation>) => void;
  onUpdateDuration: (durationMs: number) => void;
}

export function AudioAnnotator({
  item,
  schema,
  onPatchAnnotation,
  onUpdateDuration,
}: AudioAnnotatorProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [decodeFailed, setDecodeFailed] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopSelected, setLoopSelected] = useState(false);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>(
    item.annotation.segments[0]?.id ?? "",
  );

  const durationMs = item.durationMs || 5000;
  const classMap = useMemo(
    () => new Map(schema.classes.map((c) => [c.id, c])),
    [schema.classes],
  );
  const selectedSegment = item.annotation.segments.find(
    (s) => s.id === selectedSegmentId,
  );

  // Decode audio peaks cleanly for interactive waveform rendering.
  useEffect(() => {
    if (!item.mediaUrl) return;
    let cancelled = false;
    let ctx: AudioContext | null = null;

    async function decode() {
      try {
        const res = await fetch(item.mediaUrl!);
        const buf = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buf);
        const channel = decoded.getChannelData(0);
        const bins = 220;
        const blockSize = Math.max(1, Math.floor(channel.length / bins));
        const nextPeaks: number[] = [];
        for (let b = 0; b < bins; b += 1) {
          let peak = 0;
          const start = b * blockSize;
          const end = Math.min(channel.length, start + blockSize);
          for (let i = start; i < end; i += 1) {
            const abs = Math.abs(channel[i]);
            if (abs > peak) peak = abs;
          }
          nextPeaks.push(peak);
        }
        const maxPeak = Math.max(0.01, ...nextPeaks);
        if (!cancelled) {
          setPeaks(nextPeaks.map((v) => v / maxPeak));
          setDecodeFailed(false);
        }
      } catch {
        if (!cancelled) {
          setDecodeFailed(true);
        }
      } finally {
        if (ctx) {
          void ctx.close().catch(() => undefined);
        }
      }
    }

    void decode();
    return () => {
      cancelled = true;
    };
  }, [item.mediaUrl]);

  // Paint waveform + segments + playhead onto canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#182019";
    ctx.fillRect(0, 0, w, h);

    // Draw temporal segments behind waveform
    for (const seg of item.annotation.segments) {
      const x1 = (seg.startMs / Math.max(1, durationMs)) * w;
      const x2 = (seg.endMs / Math.max(1, durationMs)) * w;
      const color =
        seg.segmentType === "excluded"
          ? "#e97c68"
          : classMap.get(seg.classId)?.color ?? "#a8f07a";
      ctx.fillStyle = `${color}44`;
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
      if (seg.id === selectedSegmentId) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(x1, 1, Math.max(2, x2 - x1), h - 2);
      }
    }

    // Center line
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Waveform bars
    const bars = peaks.length ? peaks : Array.from({ length: 120 }, () => 0.2);
    const step = w / bars.length;
    for (let i = 0; i < bars.length; i += 1) {
      const barH = Math.max(4, bars[i] * (h * 0.78));
      const x = i * step;
      const y = (h - barH) / 2;
      const played = x / w <= currentMs / Math.max(1, durationMs);
      ctx.fillStyle = played ? "#a8f07a" : "rgba(244, 242, 233, 0.55)";
      ctx.fillRect(x, y, Math.max(1.5, step - 1.2), barH);
    }

    // Playhead cursor
    const playX = (currentMs / Math.max(1, durationMs)) * w;
    ctx.strokeStyle = "#f4c863";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, h);
    ctx.stroke();
  }, [classMap, currentMs, durationMs, item.annotation.segments, peaks, selectedSegmentId]);

  function seek(ms: number) {
    const next = Math.max(0, Math.min(ms, durationMs));
    if (audioRef.current) {
      audioRef.current.currentTime = next / 1000;
    }
    setCurrentMs(next);
  }

  function addSegment(segmentType: "label" | "excluded") {
    const anchor = Math.round(currentMs);
    const startMs = Math.max(0, anchor - 500);
    const endMs = Math.min(durationMs, Math.max(startMs + 400, anchor + 1000));
    const created: TemporalSegmentAnnotation = {
      id: makeId("seg"),
      segmentType,
      classId:
        segmentType === "excluded"
          ? EXCLUSION_REASON_PRESETS[0].id
          : schema.classes[0]?.id ?? "speech",
      startMs,
      endMs,
      transcript: "",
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
    if (selectedSegmentId === id) setSelectedSegmentId(next[0]?.id ?? "");
  }

  return (
    <div className="modality-stage audio-stage">
      <div className="audio-waveform-card">
        <div className="image-stage-topbar">
          <span>
            <strong>{item.name}</strong> · {formatTime(currentMs)} / {formatTime(durationMs)}
          </span>
          <div className="zoom-controls">
            <label className="schema-check-row" style={{ marginRight: 8 }}>
              <input
                type="checkbox"
                checked={loopSelected}
                disabled={!selectedSegment}
                onChange={(e) => setLoopSelected(e.target.checked)}
              />
              <span>Loop segment</span>
            </label>
            <select
              aria-label="Audio playback speed"
              value={playbackRate}
              onChange={(e) => {
                const rate = Number(e.target.value);
                setPlaybackRate(rate);
                if (audioRef.current) audioRef.current.playbackRate = rate;
              }}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </select>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={960}
          height={150}
          className="audio-waveform-canvas"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
            seek(ratio * durationMs);
          }}
        />
        {decodeFailed && (
          <small className="field-help">
            Waveform preview unavailable for this codec; audio playback and segment timestamps remain exact.
          </small>
        )}

        {item.mediaUrl && (
          <audio
            ref={audioRef}
            src={item.mediaUrl}
            controls
            preload="metadata"
            style={{ width: "100%", marginTop: 10 }}
            onLoadedMetadata={(event) => {
              const d = Math.round(event.currentTarget.duration * 1000);
              if (Number.isFinite(d) && d > 0 && d !== item.durationMs) {
                onUpdateDuration(d);
              }
            }}
            onTimeUpdate={(event) => {
              const ms = event.currentTarget.currentTime * 1000;
              if (
                loopSelected &&
                selectedSegment &&
                ms >= selectedSegment.endMs
              ) {
                seek(selectedSegment.startMs);
                return;
              }
              setCurrentMs(ms);
            }}
            onSeeked={(event) => {
              setCurrentMs(event.currentTarget.currentTime * 1000);
            }}
          />
        )}
      </div>

      {schema.enableTemporalSegments && (
        <div className="video-segments-section">
          <div className="clip-extras-heading">
            <h3>Audio segments ({item.annotation.segments.length})</h3>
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

          {selectedSegment && (
            <div className="audio-quick-nudge">
              <span>Selected segment bounds:</span>
              <button
                type="button"
                onClick={() =>
                  updateSegment(selectedSegment.id, { startMs: Math.round(currentMs) })
                }
              >
                Set Start ({formatTime(selectedSegment.startMs)})
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSegment(selectedSegment.id, { endMs: Math.round(currentMs) })
                }
              >
                Set End ({formatTime(selectedSegment.endMs)})
              </button>
              <button
                type="button"
                onClick={() => {
                  seek(selectedSegment.startMs);
                  void audioRef.current?.play();
                }}
              >
                ▶ Play segment
              </button>
            </div>
          )}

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
                      <span>{isExcluded ? "Exclusion reason" : "Event class"}</span>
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
                      <span>Segment transcript</span>
                      <input
                        value={seg.transcript ?? ""}
                        onChange={(e) => updateSegment(seg.id, { transcript: e.target.value })}
                        placeholder="Spoken text in this span…"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="audio-transcript-box">
        <label className="field">
          <span>
            Full clip transcript{" "}
            <em>{schema.requireTranscript ? "required unless segments transcribed" : "optional"}</em>
          </span>
          <textarea
            rows={4}
            value={item.annotation.transcript}
            onChange={(event) => onPatchAnnotation({ transcript: event.target.value })}
            placeholder="Transcribe spoken content verbatim; mark [inaudible] where unclear…"
          />
        </label>
      </div>
    </div>
  );
}
