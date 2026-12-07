export const icon = "size-[18px] shrink-0 stroke-[1.75]";
export const panel = "min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-sm";
export const button = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50";
export const primary = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-accent-strong px-3 text-xs font-semibold text-white transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50";
export const danger = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 text-xs font-medium text-danger transition-colors hover:opacity-80";
export const input = "h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-ink outline-none placeholder:text-ink-muted focus:border-accent focus:ring-2 focus:ring-accent/20";
export function formatDate(value) { return value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"; }
export function formatTokens(value) { return value ? Number(value).toLocaleString() : "Not reported"; }
