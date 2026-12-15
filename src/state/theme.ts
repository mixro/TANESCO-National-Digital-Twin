import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemePref = "light" | "dark" | "system";
export type Theme = "light" | "dark";

type ThemeState = { pref: ThemePref; setPref: (p: ThemePref) => void };

export const useThemeStore = create<ThemeState>()(
  persist((set) => ({ pref: "system", setPref: (pref) => set({ pref }) }), { name: "tz-twin-theme" }),
);

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function resolve(pref: ThemePref, systemDark: boolean): Theme {
  return pref === "system" ? (systemDark ? "dark" : "light") : pref;
}

const useSystemDark = create<{ dark: boolean }>(() => ({ dark: typeof window !== "undefined" && media().matches }));

/** The theme actually in effect. */
export function useTheme(): Theme {
  const pref = useThemeStore((s) => s.pref);
  const systemDark = useSystemDark((s) => s.dark);
  return resolve(pref, systemDark);
}

/** Mount once: keeps <html class="dark"> in sync with the preference and the OS setting. */
export function useApplyTheme() {
  const theme = useTheme();
  useEffect(() => {
    const m = media();
    const on = () => useSystemDark.setState({ dark: m.matches });
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    // Browser chrome and the installed app's status bar follow the app theme, not only the OS one.
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      m.content = theme === "dark" ? "#0e141b" : "#ffffff";
      m.removeAttribute("media");
    }
  }, [theme]);
}
