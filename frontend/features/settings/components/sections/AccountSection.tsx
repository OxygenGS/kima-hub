"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useState, useEffect } from "react";
import { SettingsSection, SettingsRow, SettingsInput, settingsButtonClass, settingsCodeClass } from "../ui";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { useTwoFactor } from "../../hooks/useTwoFactor";
import { Modal } from "@/components/ui/Modal";
import { InlineStatus, StatusType } from "@/components/ui/InlineStatus";
import { Button } from "@/components/ui/Button";
import { CachedImage } from "@/components/ui/CachedImage";
import { copyText } from "@/lib/clipboard";

export function AccountSection() {
    const { user } = useAuth();
    const { t } = useLanguage();

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [changingPassword, setChangingPassword] = useState(false);
    const [unlinkApps, setUnlinkApps] = useState(false);
    const [showPasswordForm, setShowPasswordForm] = useState(false);
    const [passwordStatus, setPasswordStatus] = useState<StatusType>("idle");
    const [passwordMessage, setPasswordMessage] = useState("");

    const {
        twoFactorEnabled,
        settingUpTwoFactor,
        twoFactorQR,
        twoFactorSecret,
        recoveryCodes,
        showRecoveryCodes,
        load2FAStatus,
        setup2FA,
        enable2FA,
        disable2FA,
        cancel2FASetup,
        closeRecoveryCodes,
    } = useTwoFactor();

    const [twoFactorToken, setTwoFactorToken] = useState("");
    const [disablePassword, setDisablePassword] = useState("");
    const [disableToken, setDisableToken] = useState("");
    const [showDisableFlow, setShowDisableFlow] = useState(false);
    const [tfaStatus, setTfaStatus] = useState<StatusType>("idle");
    const [tfaMessage, setTfaMessage] = useState("");

    useEffect(() => {
        load2FAStatus();
    }, [load2FAStatus]);

    const handleChangePassword = async () => {
        if (!currentPassword || !newPassword || !confirmPassword) {
            setPasswordStatus("error");
            setPasswordMessage(t("All fields required"));
            return;
        }
        if (newPassword.length < 6) {
            setPasswordStatus("error");
            setPasswordMessage(t("Min 6 characters"));
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordStatus("error");
            setPasswordMessage(t("Passwords don't match"));
            return;
        }

        setChangingPassword(true);
        setPasswordStatus("loading");
        try {
            const changed = await api.post<{ token: string; refreshToken: string }>(
                "/auth/change-password",
                // Sent only when asked for: without it the request is the one older servers know.
                unlinkApps ? { currentPassword, newPassword, revokeApiKeys: true } : { currentPassword, newPassword },
            );
            // The change signs out every other device; this one keeps going on the new tokens.
            api.setToken(changed.token, changed.refreshToken);
            setPasswordStatus("success");
            setPasswordMessage(
                unlinkApps
                    ? t("Changed. Other devices are signed out and all apps are unlinked")
                    : t("Changed. Other devices are signed out"),
            );
            setUnlinkApps(false);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setTimeout(() => setShowPasswordForm(false), 1500);
        } catch (error: unknown) {
            setPasswordStatus("error");
            setPasswordMessage(error instanceof Error ? error.message : t("Failed"));
        } finally {
            setChangingPassword(false);
        }
    };

    const handleVerify2FA = async () => {
        setTfaStatus("loading");
        try {
            await enable2FA(twoFactorToken);
            setTfaStatus("success");
            setTfaMessage(t("Enabled"));
            setTwoFactorToken("");
        } catch (error: unknown) {
            setTfaStatus("error");
            setTfaMessage(error instanceof Error ? error.message : t("Invalid code"));
        }
    };

    const handleDisable2FA = async () => {
        setTfaStatus("loading");
        try {
            await disable2FA(disablePassword, disableToken);
            setTfaStatus("success");
            setTfaMessage(t("Disabled"));
            setDisablePassword("");
            setDisableToken("");
            setShowDisableFlow(false);
        } catch (error: unknown) {
            setTfaStatus("error");
            setTfaMessage(error instanceof Error ? error.message : t("Failed"));
        }
    };

    return (
        <>
            <SettingsSection id="account" title={t("Account")}>
                <SettingsRow label={t("Signed in as")} description={user?.role === "admin" ? t("Administrator") : t("Member")}>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{user?.username}</span>
                </SettingsRow>

                <SettingsRow
                    label={t("Password")}
                    description={t("Change your account password")}
                >
                    {!showPasswordForm ? (
                        <button
                            type="button"
                            onClick={() => setShowPasswordForm(true)}
                            className={settingsButtonClass("secondary")}
                        >
                            {t("Change")}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setShowPasswordForm(false)}
                            className={settingsButtonClass("ghost")}
                        >
                            {t("Cancel")}
                        </button>
                    )}
                </SettingsRow>

                {showPasswordForm && (
                    <div className="space-y-3 border-b border-hairline py-4">
                        <SettingsInput
                            type="password"
                            value={currentPassword}
                            onChange={setCurrentPassword}
                            placeholder={t("Current password")}
                        />
                        <SettingsInput
                            type="password"
                            value={newPassword}
                            onChange={setNewPassword}
                            placeholder={t("New password (min 6 characters)")}
                        />
                        <SettingsInput
                            type="password"
                            value={confirmPassword}
                            onChange={setConfirmPassword}
                            placeholder={t("Confirm new password")}
                        />
                        <label htmlFor="password-unlink-apps" className="flex cursor-pointer items-start gap-3">
                            <input
                                id="password-unlink-apps"
                                type="checkbox"
                                checked={unlinkApps}
                                onChange={(e) => setUnlinkApps(e.target.checked)}
                                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-brand"
                            />
                            <span className="min-w-0">
                                <span className="block text-sm text-[var(--text-primary)]">{t("Also unlink all apps and devices")}</span>
                                <span className="block text-xs text-[var(--text-muted)]">
                                    {t("Every app and Subsonic client linked to this account will have to be linked again.")}
                                </span>
                            </span>
                        </label>
                        <div className="flex flex-wrap items-center gap-3">
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={handleChangePassword}
                                disabled={changingPassword || !currentPassword || !newPassword || newPassword !== confirmPassword}
                            >
                                {changingPassword ? t("Changing...") : t("Change Password")}
                            </Button>
                            <InlineStatus
                                status={passwordStatus}
                                message={passwordMessage}
                                onClear={() => setPasswordStatus("idle")}
                            />
                        </div>
                    </div>
                )}

                <SettingsRow
                    label={t("Two-factor authentication")}
                    description={twoFactorEnabled ? t("Enabled") : t("Add extra security to your account")}
                >
                    {!settingUpTwoFactor && !showDisableFlow && (
                        twoFactorEnabled ? (
                            <button
                                type="button"
                                onClick={() => setShowDisableFlow(true)}
                                className={settingsButtonClass("danger")}
                            >
                                {t("Disable")}
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={setup2FA}
                                className={settingsButtonClass("secondary")}
                            >
                                {t("Enable")}
                            </button>
                        )
                    )}
                </SettingsRow>

                {settingUpTwoFactor && (
                    <div className="space-y-4 border-b border-hairline py-4">
                        <p className="text-xs text-[var(--text-muted)]">
                            {t("Scan the QR code with your authenticator app, then enter the code below.")}
                        </p>

                        {twoFactorQR && (
                            <div className="flex justify-center">
                                <div className="rounded-control bg-white p-3">
                                    <CachedImage src={twoFactorQR} alt="2FA QR Code" width={160} height={160} className="w-40 h-40" />
                                </div>
                            </div>
                        )}

                        {twoFactorSecret && (
                            <div className="text-center">
                                <p className="text-xs text-[var(--text-muted)] mb-1">{t("Manual entry code")}</p>
                                <code className={settingsCodeClass + " px-3 py-1"}>
                                    {twoFactorSecret}
                                </code>
                            </div>
                        )}

                        <SettingsInput
                            type="text"
                            value={twoFactorToken}
                            onChange={(v) => setTwoFactorToken(v.replace(/\D/g, "").slice(0, 6))}
                            placeholder={t("Enter 6-digit code")}
                        />

                        <div className="flex flex-wrap items-center gap-3">
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={handleVerify2FA}
                                disabled={twoFactorToken.length !== 6}
                            >
                                {t("Verify")}
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { cancel2FASetup(); setTwoFactorToken(""); }}
                            >
                                {t("Cancel")}
                            </Button>
                            <InlineStatus
                                status={tfaStatus}
                                message={tfaMessage}
                                onClear={() => setTfaStatus("idle")}
                            />
                        </div>
                    </div>
                )}

                {showDisableFlow && (
                    <div className="space-y-3 border-b border-hairline py-4">
                        <p className="text-xs tabular-nums text-warning">
                            {t("Enter your password and current code to disable 2FA.")}
                        </p>
                        <SettingsInput
                            type="password"
                            value={disablePassword}
                            onChange={setDisablePassword}
                            placeholder={t("Password")}
                        />
                        <SettingsInput
                            type="text"
                            value={disableToken}
                            onChange={(v) => setDisableToken(v.replace(/\D/g, "").slice(0, 6))}
                            placeholder={t("6-digit code")}
                        />
                        <div className="flex flex-wrap items-center gap-3">
                            <Button
                                variant="danger"
                                size="sm"
                                onClick={handleDisable2FA}
                                disabled={!disablePassword || disableToken.length !== 6}
                            >
                                {t("Disable 2FA")}
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setShowDisableFlow(false); setDisablePassword(""); setDisableToken(""); }}
                            >
                                {t("Cancel")}
                            </Button>
                            <InlineStatus
                                status={tfaStatus}
                                message={tfaMessage}
                                onClear={() => setTfaStatus("idle")}
                            />
                        </div>
                    </div>
                )}
            </SettingsSection>

            <Modal isOpen={showRecoveryCodes} onClose={closeRecoveryCodes} title={t("Recovery Codes")}>
                <div className="space-y-4">
                    <div className="rounded-control border border-danger/30 bg-danger/10 p-3">
                        <p className="text-xs text-danger-light">
                            {t("Save these codes! You'll need them if you lose your authenticator.")}
                        </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {recoveryCodes.map((code, i) => (
                            <code key={i} className={settingsCodeClass + " px-3 py-2"}>
                                {code}
                            </code>
                        ))}
                    </div>
                    <div className="flex gap-2">
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void copyText(recoveryCodes.join("\n"))}
                        >
                            {t("Copy")}
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={closeRecoveryCodes}
                        >
                            {t("Done")}
                        </Button>
                    </div>
                </div>
            </Modal>
        </>
    );
}
