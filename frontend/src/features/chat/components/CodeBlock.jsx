import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import iconProps from "./messageIcons";

export default function CodeBlock({ children }) {
  const preRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    const code =
      preRef.current?.querySelector("code")?.innerText || "";

    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("Code copied");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy this code");
    }
  };

  return (
    <div className="relative">
      <button
        className="absolute right-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2 py-1 text-[10px] text-white transition-colors hover:bg-white/20"
        onClick={copyCode}
        aria-label="Copy code block"
      >
        {copied ? (
          <Check {...iconProps("size-[18px] shrink-0 stroke-[1.75]")} />
        ) : (
          <Copy {...iconProps("size-[18px] shrink-0 stroke-[1.75]")} />
        )}
        {copied ? "Copied" : "Copy code"}
      </button>

      <pre ref={preRef}>{children}</pre>
    </div>
  );
}
