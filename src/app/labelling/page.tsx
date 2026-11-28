import type { Metadata } from "next";
import { LabellingGate } from "./LabellingGate";
import "./labelling.css";

export const metadata: Metadata = {
    title: "Label Lab — Data Labelling Workspace",
    description:
        "Accuracy-first data labelling studio for video, images, text, audio, and tabular datasets.",
    robots: {
        index: false,
        follow: false,
        nocache: true,
    },
};

export default function LabellingPage() {
    return <LabellingGate />;
}
