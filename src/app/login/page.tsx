"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/app/lib/supabase";
import { useAuth } from "@/app/contexts/AuthContext";
import { authReturnPathFromLocation } from "@/app/lib/authReturnPath";
import "./login.css";

/**
 * Annotator sign-in for optional remote sync mode.
 * Local-first workspace mode at `/labelling` works without signing in.
 */
export default function LoginPage() {
    const router = useRouter();
    const { isAuthenticated, authLoading, supabaseConfigured } = useAuth();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!authLoading && isAuthenticated) {
            router.replace(authReturnPathFromLocation());
        }
    }, [authLoading, isAuthenticated, router]);

    const handleLogin = async (event: React.FormEvent) => {
        event.preventDefault();
        setLoading(true);
        setError(null);

        try {
            const { error: signInError } =
                await supabase.auth.signInWithPassword({ email, password });
            if (signInError) throw signInError;
            router.push(authReturnPathFromLocation());
        } catch (caught) {
            setError(
                caught instanceof Error
                    ? caught.message
                    : "Invalid email or password.",
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="amp-login">
            <form className="amp-login-card" onSubmit={handleLogin}>
                <div className="amp-login-mark">labelling lab</div>
                <h1>Remote Sync Sign-In</h1>
                <p className="amp-login-sub">
                    Sign in with your Supabase annotator account for remote sync, or continue in local-first mode.
                </p>

                {!supabaseConfigured && (
                    <p className="amp-login-error" role="status">
                        Supabase is not configured in this environment. Set{" "}
                        <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                        <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY</code>{" "}
                        to enable remote login.
                    </p>
                )}

                <label htmlFor="amp-login-email">Email</label>
                <input
                    id="amp-login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={!supabaseConfigured}
                />

                <label htmlFor="amp-login-password">Password</label>
                <input
                    id="amp-login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={!supabaseConfigured}
                />

                {error ? (
                    <p className="amp-login-error" role="alert">
                        {error}
                    </p>
                ) : null}

                <button type="submit" disabled={loading || !supabaseConfigured}>
                    {loading ? "Signing in…" : "Sign in"}
                </button>

                <p className="amp-login-sub" style={{ marginTop: 16, marginBottom: 0 }}>
                    <Link href="/labelling">← Open local-first workspace</Link>
                </p>
            </form>
        </main>
    );
}
