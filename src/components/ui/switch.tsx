import { cn } from "@/lib/utils";

/** An on/off switch (role="switch"). */
export function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // 44 px to touch, for a smaller switch.
      className="group inline-flex min-h-11 w-fit items-center justify-self-end disabled:cursor-not-allowed md:justify-self-start"
    >
      <span className={cn("relative h-6 w-10 rounded-full transition-colors group-disabled:opacity-40", checked ? "bg-brand" : "bg-line")}>
        <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform", checked && "translate-x-4")} />
      </span>
    </button>
  );
}
