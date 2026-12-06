// Edge function: 1200x630 Open Graph image for a question's share page.
// GET /api/og?id=<question-id>   (no id: the generic brand card, used by the home page)
// Static content only: brand + the two options. It never reads votes, sets cookies or records
// anything, so it is safe for kids questions (kf-*). Plain `.js` with createElement, like card.js (#73).
import { createElement as h } from "react";
import { ImageResponse } from "@vercel/og";
import { QUESTIONS, CATEGORIES } from "./_lib/data.js";
import { LOGO_PATH, SITE_NAME } from "../lib/site.js";
export const config = { runtime: "edge" };

// Home card keeps the brand gradient; question cards derive from their category colour.
const BRAND_GRADIENT = "linear-gradient(135deg, #F472B6 0%, #7C3AED 100%)";
const BOX_BG  = "rgba(255,255,255,0.14)";
const BOX_BORDER = "rgba(255,255,255,0.28)";

// Darken a hex colour by a factor in [0,1] (0 = black, 1 = original).
function darken(hex, f) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

// Two-stop gradient that keeps the lighter end dark enough for white text at WCAG AA (4.5:1).
export function categoryGradient(hex) {
  return `linear-gradient(135deg, ${darken(hex, 0.2)} 0%, ${darken(hex, 0.6)} 100%)`;
}

const truncate = (t, max) => (t.length > max ? t.slice(0, max - 1) + "…" : t);

async function logoDataUri(origin) {
  try {
    const res = await Promise.race([
      fetch(origin + LOGO_PATH),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500))
    ]);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return "data:image/png;base64," + btoa(bin);
  } catch {
    return null;
  }
}

export default async function handler(req) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const question = id ? QUESTIONS.find((q) => q.id === id) : null;
  if (id && !question) return new Response("Question not found", { status: 404 });

  const catColor = question ? CATEGORIES.find((c) => c.id === question.category)?.color : null;
  const bg = catColor ? categoryGradient(catColor) : BRAND_GRADIENT;

  const logo = await logoDataUri(url.origin);
  const flex = (style, ...children) => h("div", { style: { display: "flex", ...style } }, ...children);
  // Big, bold option text; shrink only for long options so it stays at most ~2 lines at iMessage card size.
  const optionSize = (text) => (text.length <= 30 ? 68 : text.length <= 52 ? 58 : 48);
  const option = (text) =>
    flex({ flex: 1, alignItems: "center", background: BOX_BG, border: `2px solid ${BOX_BORDER}`, borderRadius: 28, padding: "0 40px" },
      flex({ color: "#FFFFFF", fontSize: optionSize(text), fontWeight: 800, lineHeight: 1.15 }, text));

  // Brand mark + app name, prominent. The logo is LOGO_PATH (swap the asset when the icon changes).
  const header = flex({ alignItems: "center", gap: 28 },
    logo ? h("img", { src: logo, width: 132, height: 132, style: { borderRadius: 30 } }) : null,
    flex({ color: "#FFFFFF", fontSize: 68, fontWeight: 800, letterSpacing: 1 }, SITE_NAME));

  const body = question
    ? flex({ flex: 1, flexDirection: "column", gap: 10, justifyContent: "center" },
        option(truncate(question.optionA, 90)),
        flex({ justifyContent: "center", color: "rgba(255,255,255,0.85)", fontSize: 30, fontWeight: 800, letterSpacing: 6 }, "OR"),
        option(truncate(question.optionB, 90)))
    : flex({ flex: 1, flexDirection: "column", justifyContent: "center", gap: 18 },
        flex({ color: "#FFFFFF", fontSize: 84, fontWeight: 800, lineHeight: 1.1 }, "Pick a side."),
        flex({ color: "rgba(255,255,255,0.85)", fontSize: 40, fontWeight: 600 }, "Spark real conversations with friends and family."));

  // Category name comes from CATEGORIES, so renamed/replaced categories (#125) show up with no change here.
  const footer = flex({ justifyContent: "space-between", color: "rgba(255,255,255,0.85)", fontSize: 28, fontWeight: 700 },
    flex({}, question ? (CATEGORIES.find((c) => c.id === question.category)?.label ?? "") : "Free, no sign-up"),
    flex({}, "wouldyourather.fyi"));

  const image = new ImageResponse(
    flex({ width: "100%", height: "100%", flexDirection: "column", background: bg, padding: "36px 56px 32px", gap: 16 }, header, body, footer),
    { width: 1200, height: 630 }
  );
  const res = new Response(image.body, image);
  // A card rendered without the logo (self-fetch failed) must not be cached for long.
  res.headers.set("cache-control", logo ? "public, max-age=3600, s-maxage=86400" : "public, max-age=60, s-maxage=60");
  return res;
}
