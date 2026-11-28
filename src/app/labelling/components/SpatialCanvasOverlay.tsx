"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SPATIAL_VISIBILITIES,
  clamp01,
  makeId,
  type LabelClass,
  type SpatialAnnotation,
  type SpatialTool,
  type SpatialVisibility,
} from "../lib/general-schema";

export type ActiveCanvasTool = "select" | SpatialTool;

interface SpatialCanvasOverlayProps {
  shapes: SpatialAnnotation[];
  classes: LabelClass[];
  enabledTools: SpatialTool[];
  activeTool: ActiveCanvasTool;
  activeClassId: string;
  selectedShapeId: string;
  frameMs?: number;
  showLabels?: boolean;
  onSelectTool: (tool: ActiveCanvasTool) => void;
  onSelectClassId: (classId: string) => void;
  onSelectShapeId: (id: string) => void;
  onChangeShapes: (next: SpatialAnnotation[]) => void;
}

type DragInteraction =
  | { kind: "draw_bbox"; startX: number; startY: number; curX: number; curY: number }
  | {
      kind: "move_bbox";
      shapeId: string;
      offsetX: number;
      offsetY: number;
      origX: number;
      origY: number;
      width: number;
      height: number;
    }
  | {
      kind: "resize_bbox";
      shapeId: string;
      handle: "nw" | "ne" | "sw" | "se";
      anchorX: number;
      anchorY: number;
    }
  | { kind: "move_point"; shapeId: string };

export function SpatialCanvasOverlay({
  shapes,
  classes,
  enabledTools,
  activeTool,
  activeClassId,
  selectedShapeId,
  frameMs,
  showLabels = true,
  onSelectTool,
  onSelectClassId,
  onSelectShapeId,
  onChangeShapes,
}: SpatialCanvasOverlayProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<DragInteraction | null>(null);
  const [polygonDraft, setPolygonDraft] = useState<{ x: number; y: number }[]>([]);

  const classMap = useMemo(
    () => new Map(classes.map((cls) => [cls.id, cls])),
    [classes],
  );

  const fallbackClassId = activeClassId || classes[0]?.id || "target";

  const pointFromClient = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = clamp01((clientX - rect.left) / Math.max(1, rect.width));
    const y = clamp01((clientY - rect.top) / Math.max(1, rect.height));
    return { x, y };
  }, []);

  const commitPolygon = useCallback(
    (points: { x: number; y: number }[]) => {
      if (points.length < 3) {
        setPolygonDraft([]);
        return;
      }
      const created: SpatialAnnotation = {
        id: makeId("poly"),
        kind: "polygon",
        classId: fallbackClassId,
        points,
        frameMs,
        visibility: "visible",
        updatedAt: new Date().toISOString(),
      };
      onChangeShapes([...shapes, created]);
      onSelectShapeId(created.id);
      setPolygonDraft([]);
    },
    [fallbackClassId, frameMs, onChangeShapes, onSelectShapeId, shapes],
  );

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select")) return;

      if (event.key === "Escape") {
        event.preventDefault();
        if (polygonDraft.length > 0) {
          setPolygonDraft([]);
        } else {
          onSelectTool("select");
        }
        return;
      }
      if (event.key === "Enter" && polygonDraft.length >= 3) {
        event.preventDefault();
        commitPolygon(polygonDraft);
        return;
      }
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedShapeId &&
        polygonDraft.length === 0
      ) {
        const exists = shapes.some((s) => s.id === selectedShapeId);
        if (exists) {
          event.preventDefault();
          onChangeShapes(shapes.filter((s) => s.id !== selectedShapeId));
          onSelectShapeId("");
        }
      }
      if (/^[1-9]$/.test(event.key)) {
        const match = classes.find((c) => c.hotkey === event.key) ?? classes[Number(event.key) - 1];
        if (match) onSelectClassId(match.id);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [
    classes,
    commitPolygon,
    onChangeShapes,
    onSelectClassId,
    onSelectShapeId,
    onSelectTool,
    polygonDraft,
    selectedShapeId,
    shapes,
  ]);

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const pt = pointFromClient(event.clientX, event.clientY);

    if (activeTool === "point" && enabledTools.includes("point")) {
      const created: SpatialAnnotation = {
        id: makeId("pt"),
        kind: "point",
        classId: fallbackClassId,
        x: pt.x,
        y: pt.y,
        frameMs,
        visibility: "visible",
        updatedAt: new Date().toISOString(),
      };
      onChangeShapes([...shapes, created]);
      onSelectShapeId(created.id);
      return;
    }

    if (activeTool === "polygon" && enabledTools.includes("polygon")) {
      if (polygonDraft.length >= 3) {
        const first = polygonDraft[0];
        const dist = Math.hypot(pt.x - first.x, pt.y - first.y);
        if (dist < 0.025) {
          commitPolygon(polygonDraft);
          return;
        }
      }
      setPolygonDraft((prev) => [...prev, pt]);
      return;
    }

    if (activeTool === "bbox" && enabledTools.includes("bbox")) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({
        kind: "draw_bbox",
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
      });
      return;
    }

    if (activeTool === "select") {
      onSelectShapeId("");
    }
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!drag) return;
    const pt = pointFromClient(event.clientX, event.clientY);

    if (drag.kind === "draw_bbox") {
      setDrag({ ...drag, curX: pt.x, curY: pt.y });
      return;
    }

    if (drag.kind === "move_bbox") {
      const nextX = Math.max(0, Math.min(1 - drag.width, pt.x - drag.offsetX));
      const nextY = Math.max(0, Math.min(1 - drag.height, pt.y - drag.offsetY));
      onChangeShapes(
        shapes.map((s) =>
          s.id === drag.shapeId && s.kind === "bbox"
            ? { ...s, x: nextX, y: nextY, updatedAt: new Date().toISOString() }
            : s,
        ),
      );
      return;
    }

    if (drag.kind === "resize_bbox") {
      const x = Math.min(drag.anchorX, pt.x);
      const y = Math.min(drag.anchorY, pt.y);
      const width = Math.max(0.005, Math.abs(pt.x - drag.anchorX));
      const height = Math.max(0.005, Math.abs(pt.y - drag.anchorY));
      onChangeShapes(
        shapes.map((s) =>
          s.id === drag.shapeId && s.kind === "bbox"
            ? {
                ...s,
                x,
                y,
                width: Math.min(width, 1 - x),
                height: Math.min(height, 1 - y),
                updatedAt: new Date().toISOString(),
              }
            : s,
        ),
      );
      return;
    }

    if (drag.kind === "move_point") {
      onChangeShapes(
        shapes.map((s) =>
          s.id === drag.shapeId && s.kind === "point"
            ? { ...s, x: pt.x, y: pt.y, updatedAt: new Date().toISOString() }
            : s,
        ),
      );
    }
  }

  function handlePointerUp(event: React.PointerEvent<SVGSVGElement>) {
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (drag.kind === "draw_bbox") {
      const x = Math.min(drag.startX, drag.curX);
      const y = Math.min(drag.startY, drag.curY);
      const width = Math.abs(drag.curX - drag.startX);
      const height = Math.abs(drag.curY - drag.startY);
      if (width >= 0.01 && height >= 0.01) {
        const created: SpatialAnnotation = {
          id: makeId("box"),
          kind: "bbox",
          classId: fallbackClassId,
          x,
          y,
          width,
          height,
          frameMs,
          visibility: "visible",
          updatedAt: new Date().toISOString(),
        };
        onChangeShapes([...shapes, created]);
        onSelectShapeId(created.id);
      }
    }
    setDrag(null);
  }

  const draftBox =
    drag?.kind === "draw_bbox"
      ? {
          x: Math.min(drag.startX, drag.curX) * 1000,
          y: Math.min(drag.startY, drag.curY) * 1000,
          width: Math.abs(drag.curX - drag.startX) * 1000,
          height: Math.abs(drag.curY - drag.startY) * 1000,
        }
      : null;

  return (
    <>
      <svg
        ref={svgRef}
        className={`spatial-svg spatial-svg--${activeTool}`}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {shapes.map((shape) => {
          const cls = classMap.get(shape.classId);
          const color = cls?.color ?? "#a8f07a";
          const label = cls?.name ?? (shape.classId || "Unassigned");
          const selected = shape.id === selectedShapeId;

          if (shape.kind === "bbox") {
            const rx = shape.x * 1000;
            const ry = shape.y * 1000;
            const rw = shape.width * 1000;
            const rh = shape.height * 1000;
            const handles: { id: "nw" | "ne" | "sw" | "se"; cx: number; cy: number; ax: number; ay: number }[] = [
              { id: "nw", cx: rx, cy: ry, ax: shape.x + shape.width, ay: shape.y + shape.height },
              { id: "ne", cx: rx + rw, cy: ry, ax: shape.x, ay: shape.y + shape.height },
              { id: "sw", cx: rx, cy: ry + rh, ax: shape.x + shape.width, ay: shape.y },
              { id: "se", cx: rx + rw, cy: ry + rh, ax: shape.x, ay: shape.y },
            ];
            return (
              <g key={shape.id}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={color}
                  fillOpacity={selected ? 0.24 : 0.12}
                  stroke={color}
                  strokeWidth={selected ? 5 : 3}
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(event) => {
                    if (activeTool !== "select") return;
                    event.stopPropagation();
                    onSelectShapeId(shape.id);
                    const pt = pointFromClient(event.clientX, event.clientY);
                    event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                    setDrag({
                      kind: "move_bbox",
                      shapeId: shape.id,
                      offsetX: pt.x - shape.x,
                      offsetY: pt.y - shape.y,
                      origX: shape.x,
                      origY: shape.y,
                      width: shape.width,
                      height: shape.height,
                    });
                  }}
                />
                {showLabels && (
                  <g transform={`translate(${rx}, ${Math.max(22, ry - 6)})`}>
                    <rect x={0} y={-20} width={Math.max(70, label.length * 10 + 18)} height={22} rx={4} fill={color} />
                    <text x={8} y={-5} fill="#ffffff" fontSize={14} fontWeight={700}>
                      {label}
                    </text>
                  </g>
                )}
                {selected &&
                  activeTool === "select" &&
                  handles.map((handle) => (
                    <circle
                      key={handle.id}
                      cx={handle.cx}
                      cy={handle.cy}
                      r={9}
                      fill="#ffffff"
                      stroke={color}
                      strokeWidth={3}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: "nwse-resize" }}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                        setDrag({
                          kind: "resize_bbox",
                          shapeId: shape.id,
                          handle: handle.id,
                          anchorX: handle.ax,
                          anchorY: handle.ay,
                        });
                      }}
                    />
                  ))}
              </g>
            );
          }

          if (shape.kind === "polygon") {
            const pointsAttr = shape.points
              .map((pt) => `${pt.x * 1000},${pt.y * 1000}`)
              .join(" ");
            const first = shape.points[0];
            return (
              <g key={shape.id}>
                <polygon
                  points={pointsAttr}
                  fill={color}
                  fillOpacity={selected ? 0.28 : 0.14}
                  stroke={color}
                  strokeWidth={selected ? 5 : 3}
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(event) => {
                    if (activeTool !== "select") return;
                    event.stopPropagation();
                    onSelectShapeId(shape.id);
                  }}
                />
                {showLabels && first && (
                  <g transform={`translate(${first.x * 1000}, ${Math.max(22, first.y * 1000 - 6)})`}>
                    <rect x={0} y={-20} width={Math.max(70, label.length * 10 + 18)} height={22} rx={4} fill={color} />
                    <text x={8} y={-5} fill="#ffffff" fontSize={14} fontWeight={700}>
                      {label}
                    </text>
                  </g>
                )}
              </g>
            );
          }

          // Keypoint
          const cx = shape.x * 1000;
          const cy = shape.y * 1000;
          return (
            <g key={shape.id}>
              <circle
                cx={cx}
                cy={cy}
                r={selected ? 11 : 8}
                fill={color}
                stroke="#ffffff"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(event) => {
                  if (activeTool !== "select") return;
                  event.stopPropagation();
                  onSelectShapeId(shape.id);
                  event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                  setDrag({ kind: "move_point", shapeId: shape.id });
                }}
              />
              {showLabels && (
                <text x={cx + 12} y={cy + 4} fill="#ffffff" stroke="#101511" strokeWidth={3} paintOrder="stroke" fontSize={14} fontWeight={700}>
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {draftBox && (
          <rect
            x={draftBox.x}
            y={draftBox.y}
            width={draftBox.width}
            height={draftBox.height}
            fill={classMap.get(fallbackClassId)?.color ?? "#a8f07a"}
            fillOpacity={0.18}
            stroke={classMap.get(fallbackClassId)?.color ?? "#a8f07a"}
            strokeWidth={3}
            strokeDasharray="8 6"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {polygonDraft.length > 0 && (
          <g>
            <polyline
              points={polygonDraft.map((pt) => `${pt.x * 1000},${pt.y * 1000}`).join(" ")}
              fill="none"
              stroke={classMap.get(fallbackClassId)?.color ?? "#a8f07a"}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
            {polygonDraft.map((pt, idx) => (
              <circle
                key={`${pt.x}-${pt.y}-${idx}`}
                cx={pt.x * 1000}
                cy={pt.y * 1000}
                r={idx === 0 ? 9 : 6}
                fill={idx === 0 ? "#a8f07a" : "#ffffff"}
                stroke="#101511"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        )}
      </svg>

      {polygonDraft.length > 0 && (
        <div className="polygon-draft-bar">
          <span>
            Polygon: {polygonDraft.length} vertices{" "}
            {polygonDraft.length >= 3 ? "· click start dot or Finish" : "· add at least 3"}
          </span>
          <div>
            <button
              type="button"
              disabled={polygonDraft.length < 3}
              onClick={() => commitPolygon(polygonDraft)}
            >
              Finish polygon
            </button>
            <button type="button" onClick={() => setPolygonDraft([])}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function SpatialToolbarAndList({
  shapes,
  classes,
  enabledTools,
  activeTool,
  activeClassId,
  selectedShapeId,
  showLabels,
  onSelectTool,
  onSelectClassId,
  onSelectShapeId,
  onToggleLabels,
  onChangeShapes,
  onJumpToFrame,
}: {
  shapes: SpatialAnnotation[];
  classes: LabelClass[];
  enabledTools: SpatialTool[];
  activeTool: ActiveCanvasTool;
  activeClassId: string;
  selectedShapeId: string;
  showLabels: boolean;
  onSelectTool: (tool: ActiveCanvasTool) => void;
  onSelectClassId: (classId: string) => void;
  onSelectShapeId: (id: string) => void;
  onToggleLabels: () => void;
  onChangeShapes: (next: SpatialAnnotation[]) => void;
  onJumpToFrame?: (frameMs: number) => void;
}) {
  const classMap = new Map(classes.map((cls) => [cls.id, cls]));
  const selectedShape = shapes.find((s) => s.id === selectedShapeId);

  return (
    <div className="spatial-controls-stack">
      <div className="spatial-toolbar">
        <div className="spatial-tool-buttons" role="group" aria-label="Spatial drawing tools">
          <button
            type="button"
            className={activeTool === "select" ? "active" : ""}
            onClick={() => onSelectTool("select")}
          >
            Select / Move
          </button>
          {enabledTools.includes("bbox") && (
            <button
              type="button"
              className={activeTool === "bbox" ? "active" : ""}
              onClick={() => onSelectTool("bbox")}
            >
              + Box
            </button>
          )}
          {enabledTools.includes("polygon") && (
            <button
              type="button"
              className={activeTool === "polygon" ? "active" : ""}
              onClick={() => onSelectTool("polygon")}
            >
              + Polygon
            </button>
          )}
          {enabledTools.includes("point") && (
            <button
              type="button"
              className={activeTool === "point" ? "active" : ""}
              onClick={() => onSelectTool("point")}
            >
              + Keypoint
            </button>
          )}
        </div>

        <button type="button" className="secondary-button" onClick={onToggleLabels}>
          {showLabels ? "Hide labels" : "Show labels"}
        </button>
      </div>

      {classes.length > 0 && (
        <div className="class-palette-bar" aria-label="Active annotation class">
          <span>Active class</span>
          {classes.map((cls) => (
            <button
              type="button"
              key={cls.id}
              className={`class-chip ${activeClassId === cls.id ? "active" : ""}`}
              onClick={() => onSelectClassId(cls.id)}
            >
              <i style={{ background: cls.color }} />
              <strong>{cls.name}</strong>
              {cls.hotkey ? <kbd>{cls.hotkey}</kbd> : null}
            </button>
          ))}
        </div>
      )}

      {shapes.length > 0 && (
        <div className="spatial-region-list">
          <div className="spatial-region-header">
            <strong>Regions ({shapes.length})</strong>
            <small>Select a shape to change class, occlusion, or delete</small>
          </div>
          <div className="spatial-region-items">
            {shapes.map((shape, idx) => {
              const cls = classMap.get(shape.classId);
              return (
                <div
                  key={shape.id}
                  className={`spatial-region-item ${shape.id === selectedShapeId ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="spatial-region-select"
                    onClick={() => {
                      onSelectShapeId(shape.id);
                      if (shape.frameMs !== undefined && onJumpToFrame) {
                        onJumpToFrame(shape.frameMs);
                      }
                    }}
                  >
                    <i style={{ background: cls?.color ?? "#a8f07a" }} />
                    <span>
                      #{idx + 1} · {cls?.name ?? "Unassigned"} ({shape.kind})
                      {shape.frameMs !== undefined ? ` · ${(shape.frameMs / 1000).toFixed(2)}s` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="spatial-region-delete"
                    aria-label="Delete region"
                    onClick={() => {
                      onChangeShapes(shapes.filter((s) => s.id !== shape.id));
                      if (selectedShapeId === shape.id) onSelectShapeId("");
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>

          {selectedShape && (
            <div className="spatial-selected-editor">
              <label className="field">
                <span>Class</span>
                <select
                  value={selectedShape.classId}
                  onChange={(event) =>
                    onChangeShapes(
                      shapes.map((s) =>
                        s.id === selectedShape.id
                          ? { ...s, classId: event.target.value, updatedAt: new Date().toISOString() }
                          : s,
                      ),
                    )
                  }
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Region visibility</span>
                <select
                  value={selectedShape.visibility}
                  onChange={(event) =>
                    onChangeShapes(
                      shapes.map((s) =>
                        s.id === selectedShape.id
                          ? {
                              ...s,
                              visibility: event.target.value as SpatialVisibility,
                              updatedAt: new Date().toISOString(),
                            }
                          : s,
                      ),
                    )
                  }
                >
                  {SPATIAL_VISIBILITIES.map((vis) => (
                    <option key={vis} value={vis}>
                      {vis}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
