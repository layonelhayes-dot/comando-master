import { useEffect, type RefObject } from "react";

/**
 * Keeps the shell sized to the visible viewport so the composer stays above the
 * on-screen keyboard on phones (iOS does not shrink dvh when the keyboard opens).
 */
export function useViewportHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = ref.current;
    if (!viewport || !element) return;
    const apply = () => {
      element.style.setProperty("--ksi-vh", `${viewport.height}px`);
      element.style.setProperty("--ksi-top", `${viewport.offsetTop}px`);
    };
    apply();
    viewport.addEventListener("resize", apply);
    viewport.addEventListener("scroll", apply);
    return () => {
      viewport.removeEventListener("resize", apply);
      viewport.removeEventListener("scroll", apply);
    };
  }, [ref]);
}
