// Builds the README's pictures: node docs/assets/build.js
// Each picture comes in a light and a dark version (the README picks one with
// <picture> and prefers-color-scheme). Plain SVG, system fonts, no external
// resources, so GitHub can show them as images.
const fs = require("node:fs");
const path = require("node:path");

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const THEMES = {
  light: { ink: "#1f2430", muted: "#5b6478", line: "#d8dbe3", card: "#ffffff", soft: "#f4f6fb", accent: "#3451b2", accentSoft: "#e8ecfa" },
  dark: { ink: "#e6e8ee", muted: "#9aa3b5", line: "#2f3646", card: "#161b26", soft: "#11151e", accent: "#8ea4ff", accentSoft: "#1d2540" },
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const text = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${o.mono ? MONO : SANS}" font-size="${o.size || 16}" font-weight="${o.weight || 400}" fill="${o.fill}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""}>${esc(s)}</text>`;
const svg = (w, h, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">\n<title>${esc(label)}</title>\n${body}\n</svg>\n`;

// A small globe, drawn with lines only.
const globe = (x, y, c) => `<g fill="none" stroke="${c}" stroke-width="2.2"><circle cx="${x + 10}" cy="${y + 13}" r="10"/><ellipse cx="${x + 10}" cy="${y + 13}" rx="4.5" ry="10"/><path d="M${x} ${y + 13}h20"/></g>`;

// Three page versions stacked, the newest on top, and the link they share.
function stack(t) {
  const page = (x, y, label, top) => [
    `<rect x="${x}" y="${y}" width="158" height="112" rx="10" fill="${t.card}" stroke="${top ? t.accent : t.line}" stroke-width="${top ? 2 : 1}"/>`,
    `<rect x="${x + 16}" y="${y + 18}" width="96" height="10" rx="5" fill="${top ? t.accent : t.line}"/>`,
    ...[42, 58, 74, 90].map((dy, i) => `<rect x="${x + 16}" y="${y + dy}" width="${[120, 104, 126, 84][i]}" height="7" rx="3.5" fill="${t.line}"/>`),
    text(x + 144, y + 28, label, { size: 13, weight: 700, mono: true, fill: top ? t.accent : t.muted, anchor: "end" }),
  ].join("\n");
  return [
    page(732, 32, "v1", false), page(750, 50, "v2", false), page(768, 68, "v3", true),
    `<rect x="704" y="208" width="244" height="36" rx="18" fill="${t.card}" stroke="${t.line}"/>`,
    globe(716, 215, t.accent),
    text(748, 231, "your.site/d/k3Jq9xW2aB7c/", { size: 12, mono: true, fill: t.ink }),
  ].join("\n");
}

function hero(t) {
  const pills = ["Private until you share", "Every version kept", "Your hosting account"];
  let px = 48;
  const pill = pills.map((p) => {
    const w = p.length * 8.4 + 28;
    // Centred, so the padding is even whatever font the viewer has.
    const g = `<rect x="${px}" y="214" width="${w}" height="34" rx="17" fill="${t.accentSoft}"/>` + text(px + w / 2, 236, p, { size: 15, weight: 600, fill: t.accent, anchor: "middle" });
    px += w + 12;
    return g;
  }).join("\n");
  return svg(960, 280, [
    `<rect x="0.5" y="0.5" width="959" height="279" rx="18" fill="${t.soft}" stroke="${t.line}"/>`,
    text(48, 108, "Forge", { size: 72, weight: 800, fill: t.ink, spacing: "-1.5" }),
    text(50, 152, "Save the pages your AI makes.", { size: 26, weight: 600, fill: t.ink }),
    text(50, 186, "They stay private on your computer. Share the ones you choose, with a link.", { size: 17, fill: t.muted }),
    pill,
    stack(t),
  ].join("\n"), "Forge: save the pages your AI makes, privately, and share the ones you choose on a small site in your own hosting account.");
}

function terminal() {
  const bg = "#0f131b", ink = "#e6e8ee", dim = "#7f8aa3", prompt = "#8ea4ff", ok = "#5fd39a";
  const lines = [
    ["", "# a store with a host set (forge host)", dim],
    ["$ ", "forge publish report.html"],
    ["", "published report v1 (private)", ok],
    ["", "private: file:///home/you/.forge/private/d/k3Jq9xW2aB7c/index.html"],
    ["", "share it with: forge share report", dim],
    ["", ""],
    ["$ ", "forge share report"],
    ["", "# forge uploads to your host, then reads the site back", dim],
    ["", "shared report (latest v1)", ok],
    ["", "private: file:///home/you/.forge/public/d/k3Jq9xW2aB7c/index.html"],
    ["", "public: https://pages.example.org/d/k3Jq9xW2aB7c/"],
    ["", ""],
    ["$ ", "forge publish report.html --live"],
    ["", "published report v2 (shared)", ok],
    ["", "private: file:///home/you/.forge/public/d/k3Jq9xW2aB7c/index.html"],
    ["", "public: https://pages.example.org/d/k3Jq9xW2aB7c/"],
  ];
  const body = lines.map(([p, s, c], i) => {
    const y = 78 + i * 24;
    return (p ? text(28, y, p, { size: 15, mono: true, fill: prompt }) : "") + text(p ? 46 : 28, y, s, { size: 15, mono: true, fill: c || ink });
  }).join("\n");
  // The frame fits the lines: the last baseline plus the same margin as the top.
  const h = 78 + (lines.length - 1) * 24 + 44;
  return svg(960, h, [
    `<rect x="0.5" y="0.5" width="959" height="${h - 1}" rx="14" fill="${bg}" stroke="#2f3646"/>`,
    `<circle cx="28" cy="26" r="6" fill="#ff5f57"/><circle cx="48" cy="26" r="6" fill="#febc2e"/><circle cx="68" cy="26" r="6" fill="#28c840"/>`,
    text(480, 31, "a terminal, or your agent", { size: 13, fill: dim, anchor: "middle" }),
    body,
  ].join("\n"), "A terminal, on a store with a host set: forge publish report.html prints published report v1 (private) and a private link; forge share report prints the private link and a public link; forge publish --live updates the shared page to v2.");
}

const out = __dirname;
for (const [name, t] of Object.entries(THEMES)) {
  fs.writeFileSync(path.join(out, `hero-${name}.svg`), hero(t));
}
fs.writeFileSync(path.join(out, "terminal.svg"), terminal());
console.log("wrote hero (light and dark) and terminal.svg in " + path.relative(process.cwd(), out) || ".");
