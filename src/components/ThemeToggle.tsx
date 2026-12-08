import { Monitor, Moon, Sun } from "lucide-react";
import { useThemeStore, type ThemePref } from "@/state/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeToggle() {
  const pref = useThemeStore((s) => s.pref);
  const setPref = useThemeStore((s) => s.setPref);
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          role="radio"
          aria-checked={pref === value}
          title={`${label} theme`}
          onClick={() => setPref(value)}
          className={cn(
            "flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-xs text-slate-600 hover:text-slate-900",
            pref === value && "bg-white font-medium text-slate-900 shadow-sm",
          )}
        >
          <Icon className="size-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}
