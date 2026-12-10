"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { notify } from "@/lib/notify";
import { QRCodeSVG } from "qrcode.react";
import { Surface } from "@/components/ui/Surface";
import { settingsButtonClass } from "@/features/settings/components/ui/fieldStyles";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import { formatTime } from "@/lib/format";
import {
    Smartphone,
    RefreshCw,
    Check,
    Clock,
    Copy,
    Trash2,
    AlertCircle
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { copyText } from "@/lib/clipboard";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { approvalBody, canOpenInApp, deviceLinkQrValue, hasAdminRights, openInAppUrl } from "@/lib/device-link";

interface DeviceLinkCode {
    code: string;
    expiresAt: string;
    expiresIn: number;
}

interface LinkedDevice {
    id: string;
    name: string;
    lastUsed: string;
    createdAt: string;
    /** What the app that uses the key says it is. Older servers: none. */
    clientType?: string | null;
    /** "full": the key administers when its account does. Older servers: none. */
    scope?: "full" | "app";
}

export default function DeviceLinkPage() {
    const router = useRouter();
    const { t, locale } = useLanguage();
    const { isAuthenticated, isLoading: authLoading, user } = useAuth();
    const [linkCode, setLinkCode] = useState<DeviceLinkCode | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [timeRemaining, setTimeRemaining] = useState(0);
    const [codeUsed, setCodeUsed] = useState(false);
    const [devices, setDevices] = useState<LinkedDevice[]>([]);
    const [isLoadingDevices, setIsLoadingDevices] = useState(true);
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pendingRevoke, setPendingRevoke] = useState<LinkedDevice | null>(null);
    const [askingDevice, setAskingDevice] = useState<string | null>(null);
    // The number the asking app shows on its own screen, when it sent one.
    const [pairingNumber, setPairingNumber] = useState<string | null>(null);
    const [answering, setAnswering] = useState(false);
    // The server says whether this approval may give the waiting device administrator rights: only an
    // administrator is offered it, and only for a desktop app. The choice itself starts off, every time.
    const [canGrantAdminRights, setCanGrantAdminRights] = useState(false);
    const [grantAdminRights, setGrantAdminRights] = useState(false);
    // Which device the choice was made for, so that it never carries over to another one.
    const shownDevice = useRef<string | null>(null);

    useEffect(() => {
        if (!authLoading && !isAuthenticated) {
            router.push("/login");
        }
    }, [isAuthenticated, authLoading, router]);

    const loadDevices = useCallback(async () => {
        try {
            const response = await api.request<LinkedDevice[]>("/device-link/devices");
            setDevices(response);
        } catch (err) {
            console.error("Failed to load devices:", err);
            notify.error(t("Failed to load linked devices"));
        } finally {
            setIsLoadingDevices(false);
        }
    }, [t]);

    useEffect(() => {
        if (isAuthenticated) {
            loadDevices();
        }
    }, [isAuthenticated, loadDevices]);

    const generateCode = async () => {
        setIsGenerating(true);
        setError(null);
        setCodeUsed(false);
        setAskingDevice(null);
        setPairingNumber(null);
        setCanGrantAdminRights(false);
        setGrantAdminRights(false);
        shownDevice.current = null;

        try {
            const response = await api.request<DeviceLinkCode>("/device-link/generate", {
                method: "POST",
            });
            setLinkCode(response);
            setTimeRemaining(response.expiresIn);
        } catch (err) {
            setError(err instanceof Error ? err.message : t("Failed to generate code"));
        } finally {
            setIsGenerating(false);
        }
    };

    const expired = timeRemaining <= 0;

    useEffect(() => {
        if (!linkCode || expired || codeUsed) return;

        const timer = setInterval(() => {
            setTimeRemaining((prev) => Math.max(prev - 1, 0));
        }, 1000);

        return () => clearInterval(timer);
    }, [linkCode, expired, codeUsed]);

    useEffect(() => {
        if (!linkCode || expired || codeUsed) return;

        const pollInterval = setInterval(async () => {
            try {
                const status = await api.request<{
                    status: string;
                    deviceName?: string;
                    pairingNumber?: string;
                    canGrantAdminRights?: boolean;
                }>(`/device-link/status/${linkCode.code}`);

                // The name is stored untranslated; the fallback is translated when shown.
                const waiting = status.status === "waiting";
                setAskingDevice(waiting ? (status.deviceName ?? "") : null);
                setPairingNumber(waiting ? (status.pairingNumber ?? null) : null);
                setCanGrantAdminRights(waiting && status.canGrantAdminRights === true);
                // Another device, or none: the switch is off again.
                const device = waiting ? `${status.pairingNumber ?? ""} ${status.deviceName ?? ""}` : null;
                if (device !== shownDevice.current) {
                    shownDevice.current = device;
                    setGrantAdminRights(false);
                }
                if (status.status === "used") {
                    setCodeUsed(true);
                    loadDevices();
                }
            } catch (err) {
                console.error("Failed to check code status:", err);
            }
        }, 2000);

        return () => clearInterval(pollInterval);
    }, [linkCode, expired, codeUsed, loadDevices]);

    const answerDevice = async (answer: "approve" | "deny") => {
        if (!linkCode) return;
        setAnswering(true);
        setError(null);
        try {
            // An approval names the device it is for by its number, and carries the choice only when it was offered.
            const body = answer === "approve" ? approvalBody(pairingNumber, canGrantAdminRights, grantAdminRights) : null;
            const answered = await api.request<{ adminRights?: boolean }>(`/device-link/${answer}/${linkCode.code}`, {
                method: "POST",
                ...(body ? { body: JSON.stringify(body) } : {}),
            });
            if (body?.adminRights === true && answered?.adminRights !== true) {
                notify.info(t("Linked without administrator rights"), {
                    message: t("The server did not give this device administrator rights."),
                });
            }
            setAskingDevice(null);
            setPairingNumber(null);
            setCanGrantAdminRights(false);
            setGrantAdminRights(false);
            shownDevice.current = null;
            if (answer === "deny") {
                setLinkCode(null);
                setTimeRemaining(0);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : t("Could not send your answer"));
        } finally {
            setAnswering(false);
        }
    };

    const copyCode = async () => {
        if (linkCode && (await copyText(linkCode.code))) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const revokeDevice = async (device: LinkedDevice) => {
        try {
            await api.request(`/device-link/devices/${device.id}`, {
                method: "DELETE",
            });
            setDevices((prev) => prev.filter((d) => d.id !== device.id));
        } catch {
            notify.error(t("Couldn't unlink device"), { message: `${device.name} ${t("is still linked. Try again.")}` });
        }
    };

    // Only read once a code is on screen, which is after the page has loaded in the browser.
    const serverUrl = typeof window !== "undefined" ? window.location.origin : "";
    const getQRValue = () => (linkCode ? deviceLinkQrValue(serverUrl, linkCode.code) : "");
    const offerOpenInApp = typeof navigator !== "undefined" && canOpenInApp(navigator.userAgent);

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <GradientSpinner size="md" />
            </div>
        );
    }

    return (
        <div className="min-h-screen pb-24">
            <PageHeader
                eyebrow={t("Devices")}
                title={t("Link a device")}
                description={t("Scan the QR code, or type the code into the app on your phone")}
            />

            <div className="page-shell">
                <div className="max-w-4xl">

                    <div className="grid md:grid-cols-2 gap-8">
                        <Surface padding="lg">
                            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-4 flex items-center gap-2">
                                <Smartphone className="w-5 h-5" />
                                {t("Device Link Code")}
                            </h2>

                            {error && (
                                <div className="mb-4 p-3 bg-danger/10 border border-danger/20 rounded-control text-danger-light text-sm flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4" />
                                    {translate(locale, error)}
                                </div>
                            )}

                            {!linkCode && !isGenerating && (
                                <div className="text-center py-8">
                                    <p className="text-[var(--text-secondary)] mb-4">
                                        {t("Generate a one-time code to link your mobile device")}
                                    </p>
                                    <Button
                                        variant="primary"
                                        onClick={generateCode}
                                    >
                                        {t("Generate Code")}
                                    </Button>
                                </div>
                            )}

                            {isGenerating && (
                                <div className="flex items-center justify-center py-16">
                                    <GradientSpinner size="md" />
                                </div>
                            )}

                            {linkCode && !isGenerating && (
                                <div className="text-center">
                                    {codeUsed ? (
                                        <div className="py-8">
                                            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/20 flex items-center justify-center">
                                                <Check className="w-8 h-8 text-success" />
                                            </div>
                                            <h3 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-2">
                                                {t("Device Linked!")}
                                            </h3>
                                            <p className="text-[var(--text-secondary)] mb-4">
                                                {t("Your device has been successfully connected")}
                                            </p>
                                            <button
                                                onClick={generateCode}
                                                className={settingsButtonClass("secondary", "md", "rounded-pill")}
                                            >
                                                {t("Link Another Device")}
                                            </button>
                                        </div>
                                    ) : expired ? (
                                        <div className="py-8">
                                            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-danger/20 flex items-center justify-center">
                                                <Clock className="w-8 h-8 text-danger-light" />
                                            </div>
                                            <h3 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-2">
                                                {t("Code Expired")}
                                            </h3>
                                            <p className="text-[var(--text-secondary)] mb-4">
                                                {t("Generate a new code to continue")}
                                            </p>
                                            <Button
                                                variant="primary"
                                                onClick={generateCode}
                                            >
                                                <RefreshCw className="w-4 h-4 inline mr-2" />
                                                {t("Generate New Code")}
                                            </Button>
                                        </div>
                                    ) : askingDevice !== null ? (
                                        <div className="py-8" aria-live="polite">
                                            <Smartphone className="w-12 h-12 text-brand-fg mx-auto mb-4" />
                                            <h3 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-2">{askingDevice || t("a device")} {t("wants to link")}</h3>
                                            {pairingNumber ? (
                                                <>
                                                    <p className="text-[var(--text-secondary)] mb-2">{t("Your device shows a number. It must be this one:")}</p>
                                                    <p className="text-3xl font-mono font-bold text-[var(--text-primary)] tracking-widest mb-3">{pairingNumber}</p>
                                                    <p className="text-[var(--text-secondary)] mb-4">{t("Only approve if the numbers match and you started this yourself.")}</p>
                                                </>
                                            ) : (
                                                <p className="text-[var(--text-secondary)] mb-4">{t("Only approve if you entered this code on your device.")}</p>
                                            )}
                                            {canGrantAdminRights && (
                                                <div className="mx-auto mb-4 max-w-sm rounded-control border border-hairline bg-surface-2 px-3 py-2 text-left">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <span id="grant-admin-rights-label" className="text-sm font-medium text-[var(--text-primary)]">
                                                            {t("Give this computer administrator rights")}
                                                        </span>
                                                        <Toggle
                                                            checked={grantAdminRights}
                                                            onChange={setGrantAdminRights}
                                                            disabled={answering}
                                                            aria-labelledby="grant-admin-rights-label"
                                                            aria-describedby="grant-admin-rights-hint"
                                                        />
                                                    </div>
                                                    <p id="grant-admin-rights-hint" className="text-xs text-[var(--text-muted)]">
                                                        {t("Anyone who can use the Kima Hub app on this computer can then manage the server.")}
                                                    </p>
                                                </div>
                                            )}
                                            <div className="flex items-center justify-center gap-3">
                                                <Button variant="primary" disabled={answering} onClick={() => answerDevice("approve")}>
                                                    {answering ? t("Sending...") : t("Approve")}
                                                </Button>
                                                <Button variant="secondary" disabled={answering} onClick={() => answerDevice("deny")}>
                                                    {t("Deny")}
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="bg-white p-4 rounded-card inline-block mb-4">
                                                <QRCodeSVG
                                                    value={getQRValue()}
                                                    size={180}
                                                    level="M"
                                                />
                                            </div>

                                            <div className="mb-4" aria-live="polite">
                                                <p className="text-[var(--text-secondary)] text-sm mb-2">
                                                    {t("Or enter this code manually:")}
                                                </p>
                                                <div className="flex items-center justify-center gap-2">
                                                    <code className="text-3xl font-mono font-bold text-[var(--text-primary)] tracking-widest bg-surface-2 border border-hairline px-4 py-2 rounded-control">
                                                        {linkCode.code}
                                                    </code>
                                                    <button
                                                        onClick={copyCode}
                                                        className={cn(
                                                            "p-2 min-h-[44px] min-w-[44px] rounded-control transition-colors flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                                            copied
                                                                ? "bg-success/20 text-success"
                                                                : "bg-white/[0.05] border border-hairline hover:bg-white/[0.09] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                        )}
                                                        aria-label={copied ? t("Code copied") : t("Copy code")}
                                                    >
                                                        {copied ? (
                                                            <Check className="w-5 h-5" />
                                                        ) : (
                                                            <Copy className="w-5 h-5" />
                                                        )}
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-center gap-2 text-[var(--text-secondary)]">
                                                <Clock className="w-4 h-4" />
                                                <span>
                                                    {t("Expires in")} {formatTime(timeRemaining)}
                                                </span>
                                            </div>

                                            {offerOpenInApp && (
                                                <div className="mt-6">
                                                    <a
                                                        href={openInAppUrl(serverUrl, linkCode.code)}
                                                        className={settingsButtonClass("secondary", "md", "rounded-pill")}
                                                    >
                                                        {t("Open in the app")}
                                                    </a>
                                                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                                                        {t("Works when the Kima Hub app is installed on this device.")}
                                                    </p>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </Surface>

                        <Surface padding="lg">
                            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-4">
                                {t("Linked Devices")}
                            </h2>

                            {isLoadingDevices ? (
                                <div className="flex items-center justify-center py-8">
                                    <GradientSpinner size="sm" />
                                </div>
                            ) : devices.length === 0 ? (
                                <div className="text-center py-8 text-[var(--text-secondary)]">
                                    <Smartphone className="w-12 h-12 mx-auto mb-4 opacity-50" />
                                    <p>{t("No devices linked yet")}</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {devices.map((device) => (
                                        <div
                                            key={device.id}
                                            className="flex items-center justify-between p-3 bg-surface-2 border border-hairline rounded-control"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-full bg-brand-tint flex items-center justify-center">
                                                    <Smartphone className="w-5 h-5 text-brand-fg" />
                                                </div>
                                                <div>
                                                    <p className="text-[var(--text-primary)] font-medium">
                                                        {device.name}
                                                        {user?.role === "admin" && hasAdminRights(device) && (
                                                            <span className="ml-2 inline-block rounded-pill border border-hairline bg-brand-tint px-2 py-0.5 align-middle text-xs font-medium text-brand-fg">
                                                                {t("Administrator rights")}
                                                            </span>
                                                        )}
                                                    </p>
                                                    <p className="text-[var(--text-muted)] text-sm">
                                                        {t("Last used:")}{" "}
                                                        {new Date(device.lastUsed).toLocaleDateString(locale)}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => setPendingRevoke(device)}
                                                className="p-2 min-h-[44px] min-w-[44px] text-[var(--text-secondary)] hover:text-danger-light hover:bg-danger/10 rounded-control transition-colors flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                                aria-label={`${t("Unlink")} ${device.name}`}
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Surface>
                    </div>

                    <Surface padding="lg" className="mt-8">
                        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] mb-4">
                            {t("How to Link Your Device")}
                        </h2>
                        <ol className="space-y-3 text-[var(--text-secondary)]">
                            <li className="flex gap-3">
                                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-tint text-brand-fg text-sm font-bold flex items-center justify-center">
                                    1
                                </span>
                                <span>{t("Open the Kima app on your mobile device")}</span>
                            </li>
                            <li className="flex gap-3">
                                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-tint text-brand-fg text-sm font-bold flex items-center justify-center">
                                    2
                                </span>
                                <span>{t('Tap "Scan QR Code" or "Enter Code" on the login screen')}</span>
                            </li>
                            <li className="flex gap-3">
                                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-tint text-brand-fg text-sm font-bold flex items-center justify-center">
                                    3
                                </span>
                                <span>{t("Scan the QR code above, or manually enter the 6-digit code")}</span>
                            </li>
                            <li className="flex gap-3">
                                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-brand-tint text-brand-fg text-sm font-bold flex items-center justify-center">
                                    4
                                </span>
                                <span>{t("Your device will be automatically logged in and linked to your account")}</span>
                            </li>
                        </ol>
                    </Surface>
                </div>
            </div>

            <ConfirmDialog
                isOpen={pendingRevoke !== null}
                onClose={() => setPendingRevoke(null)}
                onConfirm={() => pendingRevoke && revokeDevice(pendingRevoke)}
                title={t("Unlink this device?")}
                message={`${pendingRevoke?.name ?? t("This device")} ${t("will be signed out and need a new code to link again.")}`}
                confirmText={t("Unlink")}
                variant="danger"
            />
        </div>
    );
}

