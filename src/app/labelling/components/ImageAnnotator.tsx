"use client";

import { useState } from "react";
import {
  type DatasetItem,
  type GeneralSchema,
  type ItemAnnotation,
} from "../lib/general-schema";
import {
  SpatialCanvasOverlay,
  SpatialToolbarAndList,
  type ActiveCanvasTool,
} from "./SpatialCanvasOverlay";

interface ImageAnnotatorProps {
  item: DatasetItem;
  schema: GeneralSchema;
  onPatchAnnotation: (patch: Partial<ItemAnnotation>) => void;
  onUpdateDimensions: (width: number, height: number) => void;
}

export function ImageAnnotator({
  item,
  schema,
  onPatchAnnotation,
  onUpdateDimensions,
}: ImageAnnotatorProps) {
  const defaultTool: ActiveCanvasTool = schema.enableSpatialTools[0] ?? "select";
  const [activeTool, setActiveTool] = useState<ActiveCanvasTool>(defaultTool);
  const [activeClassId, setActiveClassId] = useState<string>(schema.classes[0]?.id ?? "");
  const [selectedShapeId, setSelectedShapeId] = useState<string>("");
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [showLabels, setShowLabels] = useState<boolean>(true);

  const effectiveClassId =
    schema.classes.some((c) => c.id === activeClassId)
      ? activeClassId
      : schema.classes[0]?.id ?? "";

  return (
    <div className="modality-stage image-stage">
      <div className="image-stage-topbar">
        <span>
          <strong>{item.name}</strong>
          {item.width && item.height ? ` · ${item.width} × ${item.height} px` : ""}
        </span>
        <div className="zoom-controls">
          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
            aria-label="Zoom out"
          >
            −
          </button>
          <span>{zoomPct}%</span>
          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.min(250, z + 25))}
            aria-label="Zoom in"
          >
            +
          </button>
          <button type="button" onClick={() => setZoomPct(100)}>
            Fit
          </button>
        </div>
      </div>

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
      />

      <div className="image-canvas-viewport">
        {item.mediaUrl ? (
          <div className="image-canvas-frame" style={{ width: `${zoomPct}%` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.mediaUrl}
              alt={item.name}
              draggable={false}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (
                  naturalWidth > 0 &&
                  naturalHeight > 0 &&
                  (item.width !== naturalWidth || item.height !== naturalHeight)
                ) {
                  onUpdateDimensions(naturalWidth, naturalHeight);
                }
              }}
            />
            {schema.enableSpatialTools.length > 0 && (
              <SpatialCanvasOverlay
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
                onChangeShapes={(spatial) => onPatchAnnotation({ spatial })}
              />
            )}
          </div>
        ) : (
          <div className="empty-list">
            <strong>No image media attached</strong>
            <span>Upload an image file for this item in Dataset Queue.</span>
          </div>
        )}
      </div>
    </div>
  );
}
