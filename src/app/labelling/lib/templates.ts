import {
  type GeneralProject,
  type GeneralSchema,
  type Modality,
  CLASS_PALETTE,
  makeId,
  normalizeGeneralProject,
} from "./general-schema";

export interface StarterTemplate {
  id: string;
  name: string;
  tagline: string;
  modality: Modality;
  badge: string;
  schema: Omit<GeneralSchema, "id" | "version">;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: "image_detection",
    name: "Image Object Detection & Triage",
    tagline: "Bounding boxes, polygons, keypoints, scene tags, and explicit occlusion/blur gating.",
    modality: "image",
    badge: "Vision",
    schema: {
      name: "Object Detection & Scene Quality",
      description: "Spatial regions (boxes, polygons, keypoints) plus scene-level tags and image clarity scoring.",
      modality: "image",
      enableSpatialTools: ["bbox", "polygon", "point"],
      enableTemporalSegments: false,
      enableExcludedSpans: false,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [
        { id: "person", name: "Person", color: CLASS_PALETTE[0], hotkey: "1", description: "Visible human subject" },
        { id: "vehicle", name: "Vehicle", color: CLASS_PALETTE[1], hotkey: "2", description: "Car, truck, bike, or transit" },
        { id: "product", name: "Product / Object", color: CLASS_PALETTE[2], hotkey: "3", description: "Primary foreground object" },
        { id: "text_sign", name: "Text / Signage", color: CLASS_PALETTE[4], hotkey: "4", description: "Readable sign, label, or screen" },
      ],
      fields: [
        {
          id: "scene_type",
          label: "Scene environment",
          type: "single_select",
          required: true,
          options: ["Indoor", "Outdoor daylight", "Night / low light", "Studio / synthetic", "Mixed"],
        },
        {
          id: "attributes",
          label: "Visual challenges",
          type: "multi_select",
          required: false,
          options: ["Motion blur", "Crowded scene", "Heavy shadow", "Glare / reflection", "Partial crop"],
        },
        {
          id: "clarity_score",
          label: "Visual clarity score",
          type: "rating",
          required: true,
          min: 0,
          max: 10,
          step: 1,
          description: "0 = unusable blur/exposure, 10 = crisp sharp target boundaries.",
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "text_ner",
    name: "Text NER & Document Classification",
    tagline: "Character-offset entity spans, sentiment/category labels, and policy safety flags.",
    modality: "text",
    badge: "NLP",
    schema: {
      name: "Named Entity & Intent Triage",
      description: "Highlight named entities inline and assign document-level intent, sentiment, and rationale.",
      modality: "text",
      enableSpatialTools: [],
      enableTemporalSegments: false,
      enableExcludedSpans: false,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: true,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [
        { id: "person", name: "PERSON", color: CLASS_PALETTE[0], hotkey: "1", description: "People and named speakers" },
        { id: "org", name: "ORG", color: CLASS_PALETTE[1], hotkey: "2", description: "Companies, institutions, teams" },
        { id: "location", name: "LOCATION", color: CLASS_PALETTE[2], hotkey: "3", description: "Cities, countries, addresses" },
        { id: "date_time", name: "DATE / TIME", color: CLASS_PALETTE[4], hotkey: "4", description: "Dates, durations, deadlines" },
        { id: "metric", name: "AMOUNT / METRIC", color: CLASS_PALETTE[5], hotkey: "5", description: "Prices, counts, percentages" },
      ],
      fields: [
        {
          id: "sentiment",
          label: "Overall tone / sentiment",
          type: "single_select",
          required: true,
          options: ["Positive", "Neutral", "Negative", "Mixed"],
        },
        {
          id: "topics",
          label: "Topics present",
          type: "multi_select",
          required: true,
          options: ["Support", "Billing", "Product Feedback", "Operations", "Compliance / Legal", "General"],
        },
        {
          id: "needs_escalation",
          label: "Requires human escalation",
          type: "boolean",
          required: true,
        },
        {
          id: "rationale",
          label: "Annotator rationale",
          type: "text",
          required: false,
          placeholder: "Briefly note edge cases or entity ambiguity…",
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "audio_segments",
    name: "Audio Transcription & Event Segments",
    tagline: "Waveform timeline spans, per-segment transcripts, noise exclusions, and audio fidelity.",
    modality: "audio",
    badge: "Speech",
    schema: {
      name: "Audio Segmentation & Transcript",
      description: "Segment audio events over the waveform, transcribe speech, and flag noise or dead air.",
      modality: "audio",
      enableSpatialTools: [],
      enableTemporalSegments: true,
      enableExcludedSpans: true,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: true,
      classes: [
        { id: "speech", name: "Speech", color: CLASS_PALETTE[0], hotkey: "1", description: "Primary spoken utterance" },
        { id: "music", name: "Music", color: CLASS_PALETTE[1], hotkey: "2", description: "Instrumental or vocal music" },
        { id: "sfx_event", name: "Sound Event", color: CLASS_PALETTE[2], hotkey: "3", description: "Impact, chime, alarm, or cue" },
        { id: "crosstalk", name: "Overlapping Speech", color: CLASS_PALETTE[3], hotkey: "4", description: "Multiple speakers talking together" },
      ],
      fields: [
        {
          id: "speaker_count",
          label: "Distinct speakers",
          type: "single_select",
          required: true,
          options: ["0 (non-speech)", "1 speaker", "2 speakers", "3+ speakers"],
        },
        {
          id: "language",
          label: "Primary language / accent",
          type: "text",
          required: true,
          placeholder: "e.g. en-IN, en-US, hi",
        },
        {
          id: "acoustic_quality",
          label: "Acoustic clarity",
          type: "rating",
          required: true,
          min: 1,
          max: 5,
          step: 1,
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "video_temporal",
    name: "Video Action Segments & Frame QA",
    tagline: "1ms precision scrubber, temporal event segments, negative coverage, and frame bounding boxes.",
    modality: "video",
    badge: "Video",
    schema: {
      name: "Video Temporal & Spatial Annotation",
      description: "Mark millisecond-accurate action spans, exclude replays/cutaways, and tag spatial boxes on keyframes.",
      modality: "video",
      enableSpatialTools: ["bbox", "point"],
      enableTemporalSegments: true,
      enableExcludedSpans: true,
      requireCoverageAssertion: true,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [
        { id: "primary_action", name: "Primary Action", color: CLASS_PALETTE[0], hotkey: "1", description: "Target activity span" },
        { id: "key_contact", name: "Key Event / Contact", color: CLASS_PALETTE[2], hotkey: "2", description: "Critical moment or interaction" },
        { id: "subject", name: "Tracked Subject", color: CLASS_PALETTE[1], hotkey: "3", description: "Primary person or object bounding box" },
      ],
      fields: [
        {
          id: "camera_view",
          label: "Camera angle / framing",
          type: "single_select",
          required: true,
          options: ["Wide / side", "Front / head-on", "Overhead / high", "Close-up", "Moving / handheld"],
        },
        {
          id: "execution_score",
          label: "Execution quality",
          type: "rating",
          required: true,
          min: 0,
          max: 10,
          step: 1,
        },
        {
          id: "focus_description",
          label: "Target subject description (if crowded)",
          type: "text",
          required: false,
          placeholder: "e.g. person in navy jacket on the left",
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "tabular_eval",
    name: "Tabular / LLM Response Evaluation",
    tagline: "Batch CSV/JSONL row review, pairwise preference selection, ranking, and failure mode tags.",
    modality: "tabular",
    badge: "Tabular",
    schema: {
      name: "Model Output & Record Evaluation",
      description: "Evaluate structured dataset rows or LLM prompt/response pairs with multi-axis scoring and ranking.",
      modality: "tabular",
      enableSpatialTools: [],
      enableTemporalSegments: false,
      enableExcludedSpans: false,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [],
      fields: [
        {
          id: "preference",
          label: "Overall verdict / preference",
          type: "single_select",
          required: true,
          options: ["Response A wins", "Response B wins", "Tie (both good)", "Both bad", "Single-output acceptable", "Single-output flawed"],
        },
        {
          id: "priority_rank",
          label: "Quality priority ranking (top = strongest)",
          type: "ranking",
          required: false,
          options: ["Correctness & Grounding", "Instruction Following", "Conciseness & Clarity", "Safety & Tone"],
        },
        {
          id: "factuality",
          label: "Factuality / grounding",
          type: "rating",
          required: true,
          min: 1,
          max: 5,
          step: 1,
        },
        {
          id: "helpfulness",
          label: "Helpfulness",
          type: "rating",
          required: true,
          min: 1,
          max: 5,
          step: 1,
        },
        {
          id: "failure_modes",
          label: "Observed failure modes",
          type: "multi_select",
          required: false,
          options: ["None", "Hallucination", "Missed constraint", "Formatting error", "Refusal", "Stale / incomplete"],
        },
        {
          id: "eval_notes",
          label: "Reviewer justification",
          type: "text",
          required: true,
          placeholder: "Cite specific inaccuracies or why one output is stronger…",
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "amp_cricket_local",
    name: "AMP Cricket Preset (Local Video)",
    tagline: "Local cricket delivery segmentation, shot/footwork metadata, and core biomechanics rubric.",
    modality: "video",
    badge: "Cricket",
    schema: {
      name: "AMP Cricket Video Assessment",
      description: "Cricket delivery segmentation with shot type, footwork, bowling faced, and core biomechanics scoring.",
      modality: "video",
      enableSpatialTools: ["point"],
      enableTemporalSegments: true,
      enableExcludedSpans: true,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [
        { id: "delivery", name: "Delivery", color: CLASS_PALETTE[0], hotkey: "1", description: "One complete ball / delivery window" },
        { id: "contact_release", name: "Contact / Release", color: CLASS_PALETTE[2], hotkey: "2", description: "Key contact or release frame marker" },
      ],
      fields: [
        {
          id: "discipline",
          label: "Discipline",
          type: "single_select",
          required: true,
          options: ["Batting", "Pace bowling", "Off-spin bowling", "Leg-spin bowling"],
        },
        {
          id: "camera_angle",
          label: "Camera angle",
          type: "single_select",
          required: true,
          options: ["Side", "Front", "Behind"],
        },
        {
          id: "shot_footwork",
          label: "Primary shot footwork",
          type: "single_select",
          required: false,
          options: ["Front foot", "Back foot", "Both", "Unclear", "N/A (bowling)"],
        },
        {
          id: "balance_alignment",
          label: "Head & balance alignment",
          type: "rating",
          required: true,
          min: 0,
          max: 10,
          step: 1,
        },
        {
          id: "technique_score",
          label: "Overall execution score",
          type: "rating",
          required: true,
          min: 0,
          max: 10,
          step: 1,
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
  {
    id: "blank_custom",
    name: "Blank Custom Schema",
    tagline: "Start from an empty schema for any modality and define your own classes and fields.",
    modality: "image",
    badge: "Custom",
    schema: {
      name: "Custom Labelling Schema",
      description: "Define custom classes, structured fields, and quality gates.",
      modality: "image",
      enableSpatialTools: ["bbox"],
      enableTemporalSegments: false,
      enableExcludedSpans: false,
      requireCoverageAssertion: false,
      allowOverlappingSegments: false,
      enableTextSpans: false,
      allowOverlappingTextSpans: false,
      requireTranscript: false,
      classes: [
        { id: "target", name: "Target", color: CLASS_PALETTE[0], hotkey: "1" },
      ],
      fields: [
        {
          id: "label",
          label: "Primary label",
          type: "single_select",
          required: true,
          options: ["Positive", "Negative", "Unclear"],
        },
      ],
      requireConfidence: true,
      requireExplicitNullReason: true,
    },
  },
];

export function createProjectFromTemplate(
  template: StarterTemplate,
  overrides: {
    name?: string;
    description?: string;
    modality?: Modality;
    annotatorDefault?: string;
    reviewerDefault?: string;
  } = {},
): GeneralProject {
  const modality = overrides.modality ?? template.modality;
  const schemaCopy: GeneralSchema = {
    ...structuredClone(template.schema),
    id: makeId("schema"),
    version: 1,
    modality,
    enableSpatialTools:
      modality === "image" || modality === "video"
        ? template.schema.enableSpatialTools.length
          ? [...template.schema.enableSpatialTools]
          : ["bbox"]
        : [],
    enableTemporalSegments:
      modality === "video" || modality === "audio"
        ? template.schema.enableTemporalSegments || template.id === "blank_custom"
        : false,
    enableTextSpans:
      modality === "text"
        ? template.schema.enableTextSpans || template.id === "blank_custom"
        : false,
  };

  return normalizeGeneralProject({
    id: makeId("proj"),
    name: overrides.name?.trim() || template.name,
    description: overrides.description ?? template.tagline,
    modality,
    schema: schemaCopy,
    items: [],
    status: "draft",
    annotatorDefault: overrides.annotatorDefault ?? "",
    reviewerDefault: overrides.reviewerDefault ?? "",
    revision: 1,
  });
}
