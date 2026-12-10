"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useState, useEffect } from "react";
import Link from "next/link";
import { SettingsSection, SettingsRow, SettingsInput, settingsButtonClass, settingsCodeClass } from "../ui";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { InlineStatus, StatusType } from "@/components/ui/InlineStatus";
import { Button } from "@/components/ui/Button";
import { copyText } from "@/lib/clipboard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { hasAdminRights } from "@/lib/device-link";

interface ApiKey {
    id: string;
    name: string;
    createdAt: string;
    lastUsed: string | null;
    /** What the app that uses the key says it is, once it has made a request. Older servers and Subsonic clients: none. */
    clientType?: string | null;
    clientVersion?: string | null;
    /**
     * "app": a key an installed app obtained for itself, without administrator rights. "full": made by hand, or a
     * desktop app an administrator gave the rights when approving its link. Older servers: none.
     */
    scope?: "full" | "app";
}

const CLIENT_LABELS = { android: "Android app", desktop: "Desktop app" } as const;

function isKnownClient(type: string): type is keyof typeof CLIENT_LABELS {
    return Object.prototype.hasOwnProperty.call(CLIENT_LABELS, type);
}

export function SubsonicSection() {
    const { user } = useAuth();
    const { t } = useLanguage();

    const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
    const [generating, setGenerating] = useState(false);
    const [newToken, setNewToken] = useState<string | null>(null);
    const [deviceName, setDeviceName] = useState("");
    const [status, setStatus] = useState<StatusType>("idle");
    const [message, setMessage] = useState("");
    const [revoking, setRevoking] = useState<string | null>(null);
    const [serverUrl, setServerUrl] = useState("");

    useEffect(() => {
        api.get<{ publicUrl: string }>("/system-settings/public-config")
            .then((data) => {
                setServerUrl(data.publicUrl || (typeof window !== "undefined" ? window.location.origin : ""));
            })
            .catch(() => {
                if (typeof window !== "undefined") {
                    setServerUrl(window.location.origin);
                }
            });

        loadApiKeys();
    }, []);

    const loadApiKeys = async () => {
        try {
            const data = await api.get<{ apiKeys: ApiKey[] }>("/api-keys");
            setApiKeys(data.apiKeys);
        } catch {
            // Non-fatal — keys list stays empty
        }
    };

    const handleGenerate = async () => {
        const name = deviceName.trim() || "Subsonic";
        setGenerating(true);
        setStatus("loading");
        setMessage("");
        setNewToken(null);
        try {
            const data = await api.post<{ apiKey: string }>("/api-keys", {
                deviceName: name,
            });
            setNewToken(data.apiKey);
            setStatus("success");
            setMessage(t("Token generated"));
            await loadApiKeys();
        } catch (error: unknown) {
            setStatus("error");
            setMessage(error instanceof Error ? error.message : t("Failed to generate token"));
        } finally {
            setGenerating(false);
        }
    };

    const [confirmRevoke, setConfirmRevoke] = useState<{ id: string; name: string } | null>(null);

    const handleRevoke = async (id: string) => {
        setRevoking(id);
        try {
            await api.delete(`/api-keys/${id}`);
            setApiKeys((prev) => prev.filter((k) => k.id !== id));
        } catch {
            setStatus("error");
            setMessage(t("Failed to revoke token"));
        } finally {
            setRevoking(null);
        }
    };

    const formatDate = (dateStr: string) => {
        return new Date(dateStr).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
        });
    };

    return (
        <SettingsSection id="subsonic" title={t("Native Apps")}>
            <SettingsRow
                label={t("Link a device")}
                description={t("Sign an app in with a QR code or a one-time code. Your password is not stored on the device.")}
            >
                <Link href="/device" className={settingsButtonClass("secondary", "sm")}>
                    {t("Link a device")}
                </Link>
            </SettingsRow>

            <SettingsRow
                label={t("Server URL")}
                description={t("Enter this in your Subsonic-compatible client. Admins can set a persistent URL in Storage settings.")}
            >
                <div className="flex items-center gap-2">
                    <span className="text-sm text-[var(--text-primary)] bg-surface-2 border border-hairline px-3 py-2 rounded-control tabular-nums break-all flex-1 min-w-0">
                        {serverUrl}
                    </span>
                    <button
                        type="button"
                        onClick={() => void copyText(serverUrl)}
                        className={settingsButtonClass("secondary", "sm", "shrink-0")}
                    >
                        {t("Copy")}
                    </button>
                </div>
            </SettingsRow>

            <SettingsRow
                label={t("Username")}
                description={t("Use your Kima username in the client")}
            >
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                    {user?.username}
                </span>
            </SettingsRow>

            <SettingsRow
                label={t("API Token")}
                description={t("Generate a token to use as the password in your client")}
            >
                <div className="flex flex-col gap-2">
                    <SettingsInput
                        value={deviceName}
                        onChange={setDeviceName}
                        placeholder={t("Client name (e.g. Amperfy, Symfonium, DSub)")}
                    />
                    <div className="inline-flex items-center gap-3">
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleGenerate}
                            disabled={generating}
                        >
                            {generating ? t("Generating...") : t("Generate Token")}
                        </Button>
                        <InlineStatus
                            status={status}
                            message={message}
                            onClear={() => setStatus("idle")}
                        />
                    </div>
                </div>
            </SettingsRow>

            {newToken && (
                <div className="space-y-3 border-b border-hairline py-4">
                    <p className="text-xs text-warning">
                        {t("Save this key — it won't be shown again.")}
                    </p>
                    <div className="flex items-start gap-2 min-w-0 overflow-hidden">
                        <code className={settingsCodeClass + " min-w-0 flex-1 overflow-hidden break-all px-3 py-2"}>
                            {newToken}
                        </code>
                        <button
                            type="button"
                            onClick={() => void copyText(newToken)}
                            className={settingsButtonClass("secondary", "sm", "shrink-0")}
                        >
                            {t("Copy")}
                        </button>
                    </div>
                </div>
            )}

            {newToken && (
                <SettingsRow
                    label={t("Setup Guide")}
                    description={t("How to connect your client")}
                >
                    <div className="space-y-1 text-xs tabular-nums text-[var(--text-muted)]">
                        <p>{t("1. Server URL — paste the URL above")}</p>
                        <p>{t("2. Username — your Kima username")}</p>
                        <p>{t("3. Password / API key — paste the token above")}</p>
                    </div>
                </SettingsRow>
            )}

            {apiKeys.length > 0 && (
                <SettingsRow
                    label={t("Active Tokens")}
                    description={t("Revoke tokens to disconnect clients")}
                >
                    <div className="space-y-2 w-full">
                        {apiKeys.map((key) => (
                            <div
                                key={key.id}
                                className="flex items-center justify-between gap-4 rounded-control border border-hairline bg-white/[0.03] px-3 py-2"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs tabular-nums text-[var(--text-primary)] truncate">{key.name}</p>
                                    <p className="text-xs tabular-nums text-[var(--text-muted)]">
                                        {key.clientType &&
                                            `${isKnownClient(key.clientType) ? t(CLIENT_LABELS[key.clientType]) : key.clientType}${key.clientVersion ? ` ${key.clientVersion}` : ""} · `}
                                        {t("Created")} {formatDate(key.createdAt)}
                                        {key.lastUsed && ` · ${t("Last used")} ${formatDate(key.lastUsed)}`}
                                        {/* Only worth saying to someone who would expect otherwise. */}
                                        {user?.role === "admin" && key.scope === "app" && ` · ${t("No administrator rights")}`}
                                        {/* And the other way round: an installed app that may administer. */}
                                        {user?.role === "admin" && hasAdminRights(key) && ` · ${t("Administrator rights")}`}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setConfirmRevoke({ id: key.id, name: key.name })}
                                    disabled={revoking === key.id}
                                    type="button"
                                    className={settingsButtonClass("danger", "sm", "shrink-0")}
                                >
                                    {revoking === key.id ? t("Revoking...") : t("Revoke")}
                                </button>
                            </div>
                        ))}
                    </div>
                </SettingsRow>
            )}
            <ConfirmDialog
                isOpen={confirmRevoke !== null}
                onClose={() => setConfirmRevoke(null)}
                onConfirm={() => {
                    if (confirmRevoke) void handleRevoke(confirmRevoke.id);
                    setConfirmRevoke(null);
                }}
                title={t("Revoke this token?")}
                message={`${confirmRevoke?.name ?? t("This token")} stops working at once. The app using it needs a new token to connect again.`}
                confirmText={t("Revoke")}
            />
        </SettingsSection>
    );
}
