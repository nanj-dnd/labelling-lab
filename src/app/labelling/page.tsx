import type { Metadata } from "next";
import { LabellingGate } from "./LabellingGate";
import "./labelling.css";

export const metadata: Metadata = {
    title: "Labelling Lab",
    description:
        "Accuracy-first data labelling software for images, video, text, audio, and tabular datasets.",
    robots: {
        index: false,
        follow: false,
        nocache: true,
    },
};

export default function LabellingPage() {
    return <LabellingGate />;
}
