import { ChevronDown, Menu } from "lucide-react";

export default function Navbar({ title, onMenu, modelCatalog, aiSelection = "auto", onAISelectionChange }) {
  const choices = (modelCatalog?.providers || []).flatMap((provider) =>
    (provider.models || []).filter((model) => model.available).map((model) => ({
      value: `${provider.id}::${model.model}`,
      label: `${model.label}${model.free_tier ? "" : " · optional / pricing unverified"}`,
    })),
  );
  const selectedExists = aiSelection === "auto" || choices.some((item) => item.value === aiSelection);
  const selected = selectedExists ? aiSelection : "auto";

  return (
    <header className="z-[2] flex h-[61px] shrink-0 items-center gap-3.5 border-b border-border bg-page px-7 max-md:h-14 max-md:gap-2.5 max-md:px-3.5">
      <button className="hidden size-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover max-md:flex" onClick={onMenu} aria-label="Open navigation">
        <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <div className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-ink-secondary max-md:text-xs" title={title || "New conversation"}>{title || "New conversation"}</div>
      <label className="relative ml-auto flex min-h-[34px] items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface-soft">
        <span className="sr-only">AI model</span>
        <select className="max-w-52 appearance-none bg-transparent pr-5 text-xs text-ink-secondary outline-none focus-visible:ring-2 focus-visible:ring-accent" value={selected} onChange={(event) => onAISelectionChange?.(event.target.value)} aria-label="Choose AI model">
          <option value="auto">Auto</option>
          {choices.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2" size={16} strokeWidth={1.75} aria-hidden="true" />
      </label>
    </header>
  );
}
