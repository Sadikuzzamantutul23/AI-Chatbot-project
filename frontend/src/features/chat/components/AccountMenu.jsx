import { useEffect, useRef, useState } from "react";
import { ChevronDown, Files, LogOut, Moon, Settings, Shield, Sun, X } from "lucide-react";

const iconProps = { size: 18, strokeWidth: 1.75, "aria-hidden": true };

export default function AccountMenu({ user, isAdmin, onOpenAdmin, onManageFiles, onThemeToggle, theme, onLogout }) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const userMenuRef = useRef(null);

  useEffect(() => {
    if (!userMenuOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
        setSettingsOpen(false);
      }

      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && event.target.closest?.("[role='menu']")) {
        const items = [...userMenuRef.current.querySelectorAll("[role='menuitem']")];
        if (!items.length) return;
        event.preventDefault();
        const current = items.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      }
    };

    const onPointerDown = (event) => {
      if (!userMenuRef.current?.contains(event.target)) {
        setUserMenuOpen(false);
        setSettingsOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [userMenuOpen]);

  return (
    <div className="relative mt-3 shrink-0 border-t border-border pt-2.5" ref={userMenuRef}>
      {userMenuOpen && (
        <>
          <div className="absolute inset-x-0 bottom-[70px] z-30 grid gap-0.5 rounded-xl border border-border bg-surface p-1.5 shadow-xl" role="menu" aria-label="Account menu">
            <button role="menuitem" onClick={() => setSettingsOpen(true)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover"><Settings {...iconProps} />Settings</button>
            <button role="menuitem" onClick={() => { setUserMenuOpen(false); onManageFiles(); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover"><Files {...iconProps} />Your files</button>
            {isAdmin && <button role="menuitem" onClick={() => { setUserMenuOpen(false); onOpenAdmin(); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover"><Shield {...iconProps} />Admin console</button>}
            <button role="menuitem" onClick={onThemeToggle} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover">{theme === "dark" ? <Sun {...iconProps} /> : <Moon {...iconProps} />}{theme === "dark" ? "Light theme" : "Dark theme"}</button>
            <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-danger hover:bg-danger-soft" onClick={onLogout}><LogOut {...iconProps} />Log out</button>
          </div>

          {settingsOpen && (
            <div className="fixed inset-0 z-40 grid place-items-center bg-scrim p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
              <section className="relative w-full max-w-[420px] rounded-2xl border border-border bg-surface p-7 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="settings-title">
                <button className="absolute right-3 top-3 grid size-[34px] place-items-center rounded-lg text-ink-muted hover:bg-surface-hover" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X {...iconProps} /></button>
                <p className="mb-2 text-left text-[10px] font-bold tracking-[.16em] text-ink-muted">YOUR ACCOUNT</p>
                <h2 className="text-[23px] font-semibold tracking-tight text-ink" id="settings-title">Settings</h2>
                <p className="mb-5 mt-2 text-[13px] text-ink-muted">Your profile details for this Clarity workspace.</p>
                <dl className="mb-5 divide-y divide-border border-y border-border">
                  {[["Name", user?.name || "Account"], ["Email", user?.email], ["Appearance", theme === "dark" ? "Dark theme" : "Light theme"]].map(([label, value]) => <div className="flex justify-between gap-4 py-3 text-[13px]" key={label}><dt className="text-ink-muted">{label}</dt><dd className="m-0 break-all text-right font-medium text-ink">{value}</dd></div>)}
                </dl>
                <button className="w-full rounded-lg bg-accent-strong py-2.5 text-sm font-semibold text-page" onClick={() => setSettingsOpen(false)}>Done</button>
              </section>
            </div>
          )}
        </>
      )}

      <button className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-hover ${userMenuOpen ? "bg-surface-hover" : "bg-transparent"}`} aria-haspopup="menu" aria-expanded={userMenuOpen} onClick={() => { setSettingsOpen(false); setUserMenuOpen((open) => !open); }}>
        <span className="grid size-[34px] shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-strong">{user?.name?.[0]?.toUpperCase() || "U"}</span>
        <span className="flex min-w-0 flex-1 flex-col"><strong className="overflow-hidden text-ellipsis whitespace-nowrap text-xs font-semibold text-ink-secondary">{user?.name || "Account"}</strong><span className="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-ink-muted">{user?.email}</span></span>
        <ChevronDown {...iconProps} className="size-[18px] shrink-0 text-ink-muted" />
      </button>
      <p className="mb-0 mt-1.5 text-center text-[10px] text-ink-muted">Your chats are private and secure.</p>
    </div>
  );
}
