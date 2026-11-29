import { useEffect } from "react";
import { Platform } from "react-native";
import { useTheme } from "./theme";

// Ionicons glyphs are Private Use Area characters, so an icon-only button's
// visible text is nothing but these (plus whitespace).
const ICON_GLYPHS_AND_SPACE = /[-\s]/g;
const GAP = 6;

/** The name to show for the icon-only button at `el`, taken from the label
 * it already has for screen readers (accessibilityLabel → aria-label).
 * Buttons that show their own text, and non-interactive elements, get none. */
export function tooltipTarget(el: Element | null): { target: HTMLElement; label: string } | null {
  const target = el?.closest<HTMLElement>("[aria-label]");
  if (!target) return null;
  const interactive = ["BUTTON", "A"].includes(target.tagName) || target.tabIndex >= 0 || target.getAttribute("role") === "button";
  if (!interactive) return null;
  if ((target.textContent ?? "").replace(ICON_GLYPHS_AND_SPACE, "")) return null;
  const label = target.getAttribute("aria-label")?.trim();
  return label ? { target, label } : null;
}

/** Web only: pointing at (or clicking) any icon-only button shows its name
 * straight away, just under it. Covers every button in the app without
 * wiring each one, because they all carry an accessibilityLabel. Mount once
 * near the root. Phones have no hover, so this does nothing there. */
export function WebTooltipHost() {
  const { colors, typography } = useTheme();

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const tip = document.createElement("div");
    tip.setAttribute("role", "tooltip");
    Object.assign(tip.style, {
      position: "fixed",
      zIndex: "2000",
      pointerEvents: "none",
      padding: "4px 8px",
      borderRadius: "6px",
      fontSize: `${typography.caption.fontSize - 1}px`,
      fontWeight: "500",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      whiteSpace: "nowrap",
      background: colors.textPrimary,
      color: colors.background,
      display: "none",
    });
    document.body.appendChild(tip);
    let current: HTMLElement | null = null;

    const hide = () => {
      tip.style.display = "none";
      current = null;
    };
    const show = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const found = tooltipTarget(e.target as Element);
      if (!found) return hide();
      if (found.target === current) return;
      current = found.target;
      tip.textContent = found.label;
      tip.style.display = "block";
      const r = found.target.getBoundingClientRect();
      const { width, height } = tip.getBoundingClientRect();
      const left = Math.min(Math.max(r.left + r.width / 2 - width / 2, 4), window.innerWidth - width - 4);
      const below = r.bottom + GAP + height <= window.innerHeight;
      tip.style.left = `${left}px`;
      tip.style.top = `${below ? r.bottom + GAP : r.top - GAP - height}px`;
    };
    // A click can change the button's own label (Show → Hide password).
    const refresh = () =>
      setTimeout(() => {
        const label = current?.isConnected ? current.getAttribute("aria-label")?.trim() : null;
        if (label) tip.textContent = label;
        else hide();
      }, 50);
    const leave = (e: PointerEvent) => {
      if (!e.relatedTarget) hide(); // pointer left the window
    };

    document.addEventListener("pointerover", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("click", refresh, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("click", refresh, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      tip.remove();
    };
  }, [colors, typography]);

  return null;
}
