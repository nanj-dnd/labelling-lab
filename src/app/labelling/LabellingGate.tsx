"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LabelLab } from "./LabelLab";
import { GeneralLab } from "./components/GeneralLab";
import { useAuth } from "@/app/contexts/AuthContext";
import { isSupabaseConfigured, supabase } from "@/app/lib/supabase";

type GateState = "checking" | "ready" | "error" | "unconfigured";
type StorageMode = "local" | "remote";
type WorkspaceMode = "general" | "amp_cricket";

/**
 * Where "exit lab" drops the annotator once the secure session is torn down.
 */
const LAB_EXIT_PATH = "/login";

interface LabelLabSessionResponse {
    viewer: { id: string; email: string; name: string };
    expiresAt: string;
}

async function establishLabelLabSession(accessToken: string) {
    const response = await fetch("/labelling/api/session", {
        method: "POST",
        credentials: "same-origin",
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "X-AMP-Lab-CSRF": "1",
        },
    });

    const payload = (await response.json().catch(() => null)) as
        | (Partial<LabelLabSessionResponse> & {
              error?: string;
              detail?: string;
          })
        | null;

    if (!response.ok) {
        throw new Error(
            payload?.detail ??
                payload?.error ??
                "Could not open the secure labeling workspace.",
        );
    }

    if (!payload?.expiresAt || !Number.isFinite(Date.parse(payload.expiresAt))) {
        throw new Error("The secure labeling session returned an invalid expiry.");
    }

    return payload as LabelLabSessionResponse;
}

async function clearLabelLabSession() {
    await fetch("/labelling/api/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "X-AMP-Lab-CSRF": "1" },
    });
}

export function LabellingGate() {
    const router = useRouter();
    const { authLoading, isAuthenticated } = useAuth();
    const [storageMode, setStorageMode] = useState<StorageMode>("local");
    const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("general");
    const [gateState, setGateState] = useState<GateState>("ready");
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const [sessionExpiresAt, setSessionExpiresAt] = useState("");

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get("mode") === "remote") {
            const timer = window.setTimeout(() => {
                setStorageMode("remote");
                setWorkspaceMode("amp_cricket");
                setGateState("checking");
            }, 0);
            return () => window.clearTimeout(timer);
        }
        return undefined;
    }, []);

    const openSession = useCallback(async () => {
        if (!isSupabaseConfigured()) {
            setGateState("unconfigured");
            return;
        }
        setGateState("checking");
        setError("");

        const {
            data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
            await clearLabelLabSession().catch(() => undefined);
            router.replace("/login?next=%2Flabelling%3Fmode%3Dremote");
            return;
        }

        try {
            const labSession = await establishLabelLabSession(
                session.access_token,
            );
            setSessionExpiresAt(labSession.expiresAt);
            setGateState("ready");
        } catch (caught) {
            setError(
                caught instanceof Error
                    ? caught.message
                    : "Could not open the secure labeling workspace.",
            );
            setGateState("error");
        }
    }, [router]);

    useEffect(() => {
        if (storageMode !== "remote") return undefined;
        if (!isSupabaseConfigured()) {
            const timer = window.setTimeout(() => {
                setGateState("unconfigured");
            }, 0);
            return () => window.clearTimeout(timer);
        }
        if (authLoading) return undefined;
        if (!isAuthenticated) {
            void clearLabelLabSession()
                .catch(() => undefined)
                .finally(() =>
                    router.replace("/login?next=%2Flabelling%3Fmode%3Dremote"),
                );
            return undefined;
        }
        const timer = window.setTimeout(() => {
            void openSession();
        }, 0);
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
            if (event !== "TOKEN_REFRESHED" || !session?.access_token) return;
            void establishLabelLabSession(session.access_token)
                .then((labSession) => setSessionExpiresAt(labSession.expiresAt))
                .catch((caught) => {
                    setError(
                        caught instanceof Error
                            ? caught.message
                            : "Your secure labeling session expired.",
                    );
                    setGateState("error");
                });
        });
        return () => {
            window.clearTimeout(timer);
            subscription.unsubscribe();
        };
    }, [attempt, authLoading, isAuthenticated, openSession, router, storageMode]);

    useEffect(() => {
        if (storageMode !== "remote" || gateState !== "ready" || !sessionExpiresAt) {
            return undefined;
        }
        const expiresAtMs = Date.parse(sessionExpiresAt);
        if (!Number.isFinite(expiresAtMs)) return undefined;

        const refreshDelayMs = Math.max(
            5_000,
            expiresAtMs - Date.now() - 90_000,
        );
        const timer = window.setTimeout(() => {
            void supabase.auth
                .getSession()
                .then(async ({ data: { session } }) => {
                    if (!session?.access_token) {
                        await clearLabelLabSession().catch(() => undefined);
                        router.replace("/login?next=%2Flabelling%3Fmode%3Dremote");
                        return;
                    }
                    const labSession = await establishLabelLabSession(
                        session.access_token,
                    );
                    setSessionExpiresAt(labSession.expiresAt);
                })
                .catch((caught) => {
                    setError(
                        caught instanceof Error
                            ? caught.message
                            : "Your secure labeling session expired.",
                    );
                    setGateState("error");
                });
        }, refreshDelayMs);

        return () => window.clearTimeout(timer);
    }, [gateState, router, sessionExpiresAt, storageMode]);

    const exitLab = useCallback(async () => {
        try {
            if (storageMode === "remote") {
                await clearLabelLabSession();
                router.push(LAB_EXIT_PATH);
                return;
            }
        } finally {
            setStorageMode("local");
            setWorkspaceMode("general");
            setGateState("ready");
        }
    }, [router, storageMode]);

    const switchToLocal = useCallback(() => {
        setStorageMode("local");
        setWorkspaceMode("general");
        setGateState("ready");
        setError("");
    }, []);

    const switchToRemote = useCallback(() => {
        setStorageMode("remote");
        setGateState("checking");
        setAttempt((v) => v + 1);
    }, []);

    if (storageMode === "local") {
        return (
            <div className="amp-labelling">
                {workspaceMode === "general" ? (
                    <GeneralLab
                        storageMode="local"
                        onSwitchToRemote={switchToRemote}
                        onOpenAmpCricketPreset={() => setWorkspaceMode("amp_cricket")}
                    />
                ) : (
                    <main className="amp-labelling amp-session-gate">
                        <section className="amp-session-card" aria-live="polite">
                            <div className="amp-session-mark">labelling lab</div>
                            <h1>Cricket Biomechanics Preset</h1>
                            <p>
                                The full remote Cricket Lab connects via Supabase &amp;{" "}
                                <code>AMP_LABEL_LAB_API_ORIGIN</code>. You can connect Remote Sync now, or use the{" "}
                                <strong>Cricket Preset (Local Video)</strong> template inside Labelling Lab.
                            </p>
                            <div className="dual-gate-actions">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setStorageMode("remote");
                                        setWorkspaceMode("amp_cricket");
                                        setGateState("checking");
                                        setAttempt((v) => v + 1);
                                    }}
                                >
                                    Connect Remote Sync
                                </button>
                                <button
                                    type="button"
                                    className="gate-secondary-btn"
                                    onClick={() => setWorkspaceMode("general")}
                                >
                                    ← Return to Labelling Lab
                                </button>
                            </div>
                        </section>
                    </main>
                )}
            </div>
        );
    }

    if (gateState === "ready") {
        return (
            <div className="amp-labelling">
                {workspaceMode === "amp_cricket" ? (
                    <>
                        <LabelLab onExit={exitLab} />
                        <div className="workspace-floating-switch">
                            <button
                                type="button"
                                onClick={() => setWorkspaceMode("general")}
                            >
                                ← Labelling Lab
                            </button>
                            <button type="button" onClick={switchToLocal}>
                                Local mode
                            </button>
                        </div>
                    </>
                ) : (
                    <GeneralLab
                        storageMode="remote"
                        onSwitchToRemote={switchToLocal}
                        onOpenAmpCricketPreset={() => setWorkspaceMode("amp_cricket")}
                        onExit={exitLab}
                    />
                )}
            </div>
        );
    }

    return (
        <main className="amp-labelling amp-session-gate">
            <section className="amp-session-card" aria-live="polite">
                <div className="amp-session-mark">labelling lab</div>
                {gateState === "checking" ? (
                    <>
                        <span className="amp-session-spinner" aria-hidden="true" />
                        <h1>Connecting Remote Sync</h1>
                        <p>Establishing your secure remote labeling session…</p>
                        <button
                            type="button"
                            className="gate-secondary-btn"
                            onClick={switchToLocal}
                        >
                            Use local-first mode instead
                        </button>
                    </>
                ) : gateState === "unconfigured" ? (
                    <>
                        <h1>Remote Sync Not Configured</h1>
                        <p>
                            Supabase credentials are not set in <code>.env.local</code>.
                            Local-first workspace mode requires no configuration and supports all 5 modalities.
                        </p>
                        <button type="button" onClick={switchToLocal}>
                            Open local-first workspace
                        </button>
                    </>
                ) : (
                    <>
                        <h1>Remote Session Could Not Open</h1>
                        <p>{error}</p>
                        <div className="dual-gate-actions">
                            <button
                                type="button"
                                onClick={() => setAttempt((value) => value + 1)}
                            >
                                Try again
                            </button>
                            <button
                                type="button"
                                className="gate-secondary-btn"
                                onClick={switchToLocal}
                            >
                                Switch to local-first mode
                            </button>
                        </div>
                    </>
                )}
            </section>
        </main>
    );
}
