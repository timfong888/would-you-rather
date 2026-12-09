# Would You Rather — Palette Style Guide

## Principle

Every colour used on a game screen is a **semantic role**, not a raw hex.  
Roles are derived from the category's brand colour via `paletteForCategory(categoryColor, isDark)` in `lib/ctaContrast.ts`.  
Screens never read a raw hex or `colors.textMuted` for real (non-decorative) text.

---

## Semantic roles

| Role | Used for | Min contrast | Measured against |
|------|----------|--------------|-----------------|
| `accentText` | Outline-button text, back/nav links | **4.5 : 1** | Harder of `pageBg` and `surface` (dark: `surface`; light: `pageBg`) |
| `chipText` | Category chip label (drawn on tinted chip bg) | **4.5 : 1** | `catColor`@12.5% composited over `pageBg` |
| `ctaFill` | Primary filled CTA background (share, play another, confirm) | **3.0 : 1** | `pageBg` |
| `onCta` | Text drawn on `ctaFill` | **4.5 : 1** | `ctaFill` |
| `border` | Option outlines, heart badge border, card borders, progress fill | **3.0 : 1** | Harder of `pageBg` and `surface` (dark: `surface`; light: `pageBg`) |

Theme-level typography roles (from `constants/theme.ts`):

| Token | Min contrast | Measured against |
|-------|--------------|-----------------|
| `colors.text` | 7.0 : 1 | `colors.background` |
| `colors.textSecondary` | 4.5 : 1 | `colors.background` |

> **Never use `colors.textMuted` for real text.** Its dark-mode value (#7070A0) scores 3.99 : 1 and its light-mode value (#9090A8) scores 2.59 : 1 — both below AA for body copy.  
> Use `colors.textSecondary` instead (8.77 : 1 dark, 5.49 : 1 light).  
> `colors.textMuted` is acceptable only for purely decorative chrome (ornamental dividers, placeholder chips with no informational content).

---

## Derivation rule

Given a category colour `C` and a boolean `isDark`:

```
pageBg   = isDark ? '#12121F' : '#F5E6F0'
surface  = isDark ? '#1E1E32' : '#FFFFFF'
target   = harder of (pageBg, surface) = isDark ? surface : pageBg

accentText = adjust(C, target,  minRatio=4.5, direction=lighter-on-dark)
chipText   = adjust(C, chipBg,  minRatio=4.5)   where chipBg = composite(C, 12.5%, pageBg)
ctaFill    = adjust(C, pageBg,  minRatio=3.0, then ensure onCta ≥ 4.5)
border     = adjust(C, target,  minRatio=3.0, direction=lighter-on-dark)
```

`adjust` shifts the HSL lightness of `C` in the given direction (lighter on a dark page, darker on a light page) until the WCAG contrast formula yields the target ratio.

The same hue is preserved throughout — the palette stays on-brand for every category.

---

## Applying roles

| Element | Style property | Use |
|---------|---------------|-----|
| Category chip label | `color` | `palette.chipText` |
| Option A/B unselected border | `borderColor` | `palette.border` |
| Option A/B selected border | `borderColor` | `colors.optionA/B` (brand purple / pink) |
| Heart ♥ divider border | `borderColor` | `palette.border` |
| Heart ♥ icon text | `color` | `palette.border` |
| Progress bar fill | `backgroundColor` | `palette.border` |
| Confirm / share CTA fill | `backgroundColor` | `palette.ctaFill` |
| Text on CTA | `color` | `palette.onCta` |
| "NEXT QUESTION →" outline border | `borderColor` | `palette.border` |
| "NEXT QUESTION →" text | `color` | `palette.accentText` |
| "Send one back" outline border | `borderColor` | `palette.border` |
| "Send one back" text | `color` | `palette.accentText` |
| Result banner border | `borderColor` | `palette.border` |
| Match card border | `borderColor` | `palette.border` |
| "QUESTION X OF Y" label | `color` | `colors.textSecondary` |
| "← All Categories" / "✕ Leave" | `color` | `colors.textSecondary` |
| Disclosure text | `color` | `colors.textSecondary` |
| Body option text | `color` | `colors.text` |

---

## Category colour reference

| Category | Color | Dark accentText (≥4.5) | Light accentText (≥4.5) |
|----------|-------|----------------------|------------------------|
| high-life | #C9A84C | lightened if needed | darkened if needed |
| moral-compass | #2D6A4F | … | … |
| midnight-secrets | #7B2FBE | … | … |
| wildest-dreams | #4B1C8C | raw = 1.63 → shift to ~#8B6ED4 | raw = 9.47 → no shift needed |

(Full derivation happens at runtime in `paletteForCategory`; this table shows the concept.)

---

## Test reference

`tests/unit/palette.test.ts` — fails on `main` (before this change) because `paletteForCategory` does not exist there.  
Once merged, every category × both themes × every role must pass its minimum ratio.
