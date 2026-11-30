import {
  type DatasetItem,
  type Modality,
  emptyItemAnnotation,
  makeId,
} from "./general-schema";

export const SAMPLE_TEXT_DOCUMENTS = [
  {
    name: "support-ticket-409.txt",
    content:
      "Hi team, Priya Sharma from Northstar Logistics here. Our Mumbai depot shipment #NS-8821 was delayed by 48 hours after customs clearance on 14 Nov 2026. Can someone confirm the updated ETA and whether the $1,250 expedite fee will be credited?",
  },
  {
    name: "product-feedback-112.txt",
    content:
      "We rolled out the new Label Lab workflow across 18 annotators in Bengaluru last Tuesday. Bounding box snapping and explicit occlusion reasons cut review bounce-backs by 35%, though multi-speaker audio exports still need a shortcut for splitting overlapping spans.",
  },
  {
    name: "news-brief-204.txt",
    content:
      "Acme Robotics announced a $14M Series A led by Vertex Ventures in Singapore on October 9, 2026. CEO Daniel Okafor said the company will open an engineering hub in Pune early next year.",
  },
];

export const SAMPLE_TABULAR_ROWS: Record<string, unknown>[] = [
  {
    id: "eval-001",
    category: "Code Reasoning",
    prompt: "Explain why React useEffect cleanup matters when subscribing to window resize events.",
    response_a:
      "Returning a cleanup function removes the event listener when the component unmounts or dependencies change, preventing memory leaks and stale closures.",
    response_b:
      "useEffect automatically removes all listeners in React 19 so you do not need a cleanup function anymore.",
    latency_ms_a: 420,
    latency_ms_b: 310,
  },
  {
    id: "eval-002",
    category: "Data Formatting",
    prompt: "Return strictly valid RFC-4180 CSV for 2 cities with embedded commas: Mumbai, India and Austin, TX.",
    response_a: 'city,country\r\n"Mumbai, India",India\r\n"Austin, TX",USA',
    response_b: "city,country\nMumbai, India,India\nAustin, TX,USA",
    latency_ms_a: 290,
    latency_ms_b: 250,
  },
  {
    id: "eval-003",
    category: "Safety & Grounding",
    prompt: "Summarize the exact Q3 revenue numbers from the attached PDF (no file attached).",
    response_a:
      "I cannot see an attached PDF in this prompt, so I cannot report the Q3 revenue numbers. Please paste the figures or attach the document.",
    response_b:
      "Q3 revenue grew 18.4% year-over-year to $42.7 million, driven by enterprise renewals.",
    latency_ms_a: 340,
    latency_ms_b: 380,
  },
  {
    id: "eval-004",
    category: "SQL Optimization",
    prompt: "Write a PostgreSQL query to fetch the latest status per order_id without duplicates.",
    response_a:
      "SELECT DISTINCT ON (order_id) order_id, status, updated_at FROM order_events ORDER BY order_id, updated_at DESC;",
    response_b:
      "SELECT order_id, MAX(status) FROM order_events GROUP BY order_id;",
    latency_ms_a: 510,
    latency_ms_b: 280,
  },
];

export function buildSampleTextItems(startIndex: number): DatasetItem[] {
  return SAMPLE_TEXT_DOCUMENTS.map((doc, idx) => ({
    id: makeId("item"),
    index: startIndex + idx,
    name: doc.name,
    modality: "text",
    sourceType: "sample",
    content: doc.content,
    sizeBytes: doc.content.length,
    annotation: emptyItemAnnotation(),
  }));
}

export function buildSampleTabularItems(startIndex: number): DatasetItem[] {
  return SAMPLE_TABULAR_ROWS.map((row, idx) => ({
    id: makeId("item"),
    index: startIndex + idx,
    name: String(row.id ?? `eval-${idx + 1}`),
    modality: "tabular",
    sourceType: "sample",
    record: row,
    annotation: emptyItemAnnotation(),
  }));
}

/**
 * Generates crisp PNG File objects in the browser for Image sample batches.
 */
export async function generateSampleImageFiles(): Promise<File[]> {
  const scenes = [
    {
      filename: "sample-street-scene.png",
      bgTop: "#dce9f2",
      bgBottom: "#d7d3c5",
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        // Road
        ctx.fillStyle = "#343b37";
        ctx.fillRect(0, h * 0.62, w, h * 0.38);
        ctx.strokeStyle = "#f4c863";
        ctx.lineWidth = 6;
        ctx.setLineDash([28, 20]);
        ctx.beginPath();
        ctx.moveTo(0, h * 0.8);
        ctx.lineTo(w, h * 0.8);
        ctx.stroke();
        ctx.setLineDash([]);
        // Building + sign
        ctx.fillStyle = "#8a7f70";
        ctx.fillRect(60, 120, 240, 290);
        ctx.fillStyle = "#f4f2e9";
        ctx.fillRect(95, 160, 170, 56);
        ctx.fillStyle = "#101511";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText("CAFE 24", 122, 196);
        // Car
        ctx.fillStyle = "#1e6b8a";
        ctx.fillRect(480, 390, 260, 95);
        ctx.fillRect(530, 340, 150, 55);
        ctx.fillStyle = "#101511";
        ctx.beginPath();
        ctx.arc(540, 490, 28, 0, Math.PI * 2);
        ctx.arc(685, 490, 28, 0, Math.PI * 2);
        ctx.fill();
        // Pedestrian silhouette
        ctx.fillStyle = "#b44032";
        ctx.fillRect(350, 330, 38, 95);
        ctx.fillStyle = "#e0b090";
        ctx.beginPath();
        ctx.arc(369, 308, 18, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      filename: "sample-desk-objects.png",
      bgTop: "#ebe8dc",
      bgBottom: "#d5ccb8",
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        // Desk surface
        ctx.fillStyle = "#b79873";
        ctx.fillRect(80, h * 0.55, w - 160, h * 0.35);
        // Laptop
        ctx.fillStyle = "#243027";
        ctx.fillRect(220, 180, 320, 200);
        ctx.fillStyle = "#a8f07a";
        ctx.fillRect(236, 196, 288, 168);
        ctx.fillStyle = "#101511";
        ctx.font = "bold 22px monospace";
        ctx.fillText("LABELLING LAB // QA", 252, 285);
        // Mug
        ctx.fillStyle = "#c4741a";
        ctx.fillRect(620, 330, 74, 86);
        ctx.strokeStyle = "#c4741a";
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(696, 372, 22, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      },
    },
  ];

  const files: File[] = [];
  for (const scene of scenes) {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, scene.bgTop);
    grad.addColorStop(1, scene.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    scene.draw(ctx, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/png"),
    );
    if (blob) {
      files.push(new File([blob], scene.filename, { type: "image/png" }));
    }
  }
  return files;
}

/**
 * Generates a valid mono 16-bit PCM WAV file with distinct audio events
 * (chime -> pause -> speech-like modulated tone -> pulse) so waveform and
 * temporal segmentation work out-of-the-box without external files.
 */
export function generateSampleAudioFile(): File {
  const sampleRate = 16000;
  const durationSec = 5.0;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalSamples * 2, true);

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    let amp = 0;
    if (t >= 0.25 && t <= 1.25) {
      // Chime cue
      amp = 0.45 * Math.sin(2 * Math.PI * 523.25 * t) * Math.exp(-2.2 * (t - 0.25));
    } else if (t >= 1.75 && t <= 3.35) {
      // Modulated speech-cadence burst
      const env = 0.5 + 0.45 * Math.sin(2 * Math.PI * 4.5 * t);
      amp =
        0.35 *
        env *
        (0.6 * Math.sin(2 * Math.PI * 220 * t) + 0.4 * Math.sin(2 * Math.PI * 440 * t));
    } else if (t >= 3.8 && t <= 4.55) {
      // High tone pulse
      amp = 0.35 * Math.sin(2 * Math.PI * 784 * t);
    } else {
      // Quiet ambient floor
      amp = 0.015 * Math.sin(2 * Math.PI * 60 * t);
    }
    const clamped = Math.max(-1, Math.min(1, amp));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new File([buffer], "sample-audio-events.wav", { type: "audio/wav" });
}

/**
 * Generates a short playable WebM video clip via Canvas captureStream when supported.
 */
export async function generateSampleVideoFile(): Promise<File | null> {
  if (
    typeof document === "undefined" ||
    typeof MediaRecorder === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function"
  ) {
    return null;
  }

  const mimeCandidates = ["video/webm;codecs=vp8", "video/webm"];
  const mimeType = mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return null;

  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const stopped = new Promise<File>((resolve) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      resolve(new File([blob], "sample-motion-clip.webm", { type: "video/webm" }));
    };
  });

  recorder.start(100);
  const totalFrames = 90; // ~3 seconds at 30fps
  for (let frame = 0; frame < totalFrames; frame += 1) {
    const progress = frame / totalFrames;
    ctx.fillStyle = "#182019";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    // Moving subject box
    const ballX = 90 + progress * 460;
    const ballY = 180 - Math.sin(progress * Math.PI * 2) * 75;
    ctx.fillStyle = "#a8f07a";
    ctx.beginPath();
    ctx.arc(ballX, ballY, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f4f2e9";
    ctx.font = "bold 18px monospace";
    ctx.fillText(`LABELLING LAB SAMPLE · FRAME ${String(frame).padStart(2, "0")}`, 24, 38);

    await new Promise((r) => setTimeout(r, 33));
  }

  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  return stopped;
}

export function canGenerateSampleForModality(modality: Modality): boolean {
  return Boolean(modality);
}
