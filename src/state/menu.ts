import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Side menu visibility. On phones the menu is an off-canvas drawer (`mobileOpen`, never persisted); on wider
 * screens the top bar's menu button collapses or restores the sidebar column (`collapsed`, remembered).
 */
type MenuState = {
  mobileOpen: boolean;
  collapsed: boolean;
  setMobileOpen: (open: boolean) => void;
  toggleMobile: () => void;
  toggleCollapsed: () => void;
};

export const useMenu = create<MenuState>()(
  persist(
    (set) => ({
      mobileOpen: false,
      collapsed: false,
      setMobileOpen: (mobileOpen) => set({ mobileOpen }),
      toggleMobile: () => set((s) => ({ mobileOpen: !s.mobileOpen })),
      toggleCollapsed: () => set((s) => ({ collapsed: !s.collapsed })),
    }),
    { name: "tz-twin-menu", partialize: (s) => ({ collapsed: s.collapsed }) },
  ),
);

/** Below Tailwind's md breakpoint the sidebar is a drawer. */
export const isMobileViewport = () => window.matchMedia("(max-width: 767.98px)").matches;

/** One handler for every menu button: drawer on phones, collapse on desktop. */
export function toggleMenu() {
  const s = useMenu.getState();
  if (isMobileViewport()) s.toggleMobile();
  else s.toggleCollapsed();
}
