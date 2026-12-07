import { useState } from "react";
import { api } from "../../../lib/api";
import { formatDate, input, panel, primary } from "../adminStyles";
import { Detail } from "../adminComponents";

export default function SettingsSection({ profile, onNotice, onError }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); onError(""); onNotice("");
    if (newPassword !== confirmPassword) { onError("The new passwords do not match."); return; }
    setBusy(true);
    try { await api.patch("/api/admin/profile/password", { current_password: currentPassword, new_password: newPassword }); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); onNotice("Admin password changed."); }
    catch (requestError) { onError(requestError.response?.data?.detail || "Could not change the password."); }
    finally { setBusy(false); }
  };
  return <div className="grid grid-cols-[minmax(0,.9fr)_minmax(270px,1fr)] items-start gap-3 max-lg:grid-cols-1"><section className={panel}><h2 className="m-0 text-sm font-semibold text-ink">Admin profile</h2><p className="mb-3 mt-1 text-[11px] text-ink-muted">Signed in administrator account.</p>{[["Name", profile?.name], ["Email", profile?.email], ["Role", "Administrator"], ["Registered", formatDate(profile?.created_at)]].map(([label, value]) => <Detail key={label} label={label} value={value} />)}</section><section className={panel}><h2 className="m-0 text-sm font-semibold text-ink">Change password</h2><p className="mb-4 mt-1 text-[11px] text-ink-muted">Confirm your current password before setting a new one.</p><form className="grid gap-3" onSubmit={submit}>{[["Current password", currentPassword, setCurrentPassword], ["New password", newPassword, setNewPassword], ["Confirm new password", confirmPassword, setConfirmPassword]].map(([label, value, setter]) => <label className="grid gap-1.5 text-xs font-medium text-ink-secondary" key={label}>{label}<input className={input} type="password" minLength="8" maxLength="128" required value={value} onChange={(event) => setter(event.target.value)} /></label>)}<button className={`${primary} mt-1 w-fit`} disabled={busy}>{busy ? "Updating…" : "Update password"}</button></form></section></div>;
}
