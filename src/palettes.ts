// Every colour in the app comes from here. A palette names six colours; the rest (tints, hover, covers, text on the
// accent) is derived, and text is nudged until it is readable, so an uploaded palette can't make the app unusable.
export type Mode = "light" | "dark";
export type Palette = { name: string; mode: Mode; background: string; surface: string; text: string; muted: string; border: string; accent: string };
const KEYS = ["background", "surface", "text", "muted", "border", "accent"] as const;

const set = (mode: Mode, rows: string[]) => rows.map((r): Palette => {
  const [name, colours] = r.split(": "), [background, surface, text, muted, border, accent] = colours.split(" ").map((c) => "#" + c);
  return { name, mode, background, surface, text, muted, border, accent };
});
const BUILT_IN = [
  //                        background surface text muted border accent
  ...set("light", [
    "Default: eceeed f8f9f8 1d2522 5b6762 d1d7d4 1f5c4a",
    "Neutral: eeeeee fafafa 1f1f1f 616161 d4d4d4 404040",
    "Minimalist Nordic: f1f4f7 ffffff 2b3440 5d6a7a d9e0e8 4a6a8a",
    "Warm Sand: efe6d6 faf4e9 3b2f22 75644f dccdb5 9a5b2c",
    "Matcha & Linen: eef0e2 faf9f0 2c3324 636b55 d6dac3 5b7a35",
    "Coastal Breeze: e6f1f4 f8fcfd 12323d 4d6b76 c5dce3 0b7a8c",
    "Soft Peach: fdebe1 fff8f4 43281f 83604f f2d1c1 c8502f",
    "Swiss Editorial: ffffff f4f4f4 000000 555555 c8c8c8 e30613",
    "Lavender Mist: efedf8 fbfaff 2a2540 635d7e d8d3ec 6d52c1",
    "Golden Hour: fbeecb fffaeb 3d2a0c 7a6136 ecd596 b45f06",
    "Mint & Charcoal: d5f0e4 f3fcf8 23282b 4f5f5b b4dccb 2d3539",
    "Paper & Ink: f3f1ec fdfcf9 16161d 5c5a58 d8d4ca 1b2a6b",
    "Catppuccin Latte: e6e9ef eff1f5 4c4f69 6c6f85 ccd0da 8839ef",
    "Nord Light: e5e9f0 eceff4 2e3440 4c566a c9d1de 5e81ac",
    "Tokyo Night Day: e1e2e7 eff0f4 343b58 5a6080 c4c8da 2e7de9",
    "Gruvbox Light: fbf1c7 f9f5d7 3c3836 665c54 d5c4a1 b57614",
    "Solarized Light: eee8d5 fdf6e3 073642 657b83 d9d2bf 268bd2",
    "Rosé Pine Dawn: faf4ed fffaf3 464261 797593 dfdad9 b4637a",
    "One Light: eaeaeb fafafa 383a42 696c77 d3d3d5 4078f2",
    "Ayu Light: f3f4f5 fcfcfc 5c6166 787b80 dcdfe4 ffaa33",
    "Night Owl Light: f0f0f0 fbfbfb 403f53 5f6b77 d9d9d9 0c969b",
    "Iceberg Light: dcdfe7 e8e9ec 33374c 6b7089 cad0de 2d539e",
    "GitHub Light: f6f8fa ffffff 1f2328 656d76 d0d7de 0969da",
  ]),
  ...set("dark", [
    "Default: 161b19 1c2220 e3e8e5 94a19b 2c3531 6fbf9f",
    "Neutral: 181818 202020 e8e8e8 a0a0a0 343434 d0d0d0",
    "Midnight Indigo: 0f1129 181b3a e4e6fb 9a9fcb 2b3060 8390ff",
    "Cyberpunk Neon: 0c0718 170d2b e9f7ff a494c9 3b2168 ff2fa0",
    "OLED Obsidian: 000000 0b0b0d f2f2f4 9a9aa3 26262b 7fb2ff",
    "Dracula: 282a36 343746 f8f8f2 a9b2d1 44475a bd93f9",
    "Deep Forest: 0d1a12 14251a dfeadd 91a892 254030 8fcf5f",
    "Luxury Onyx: 121113 1b1a1c f1ece0 a69f90 35312b d4af61",
    "Crimson Velvet: 1c0a10 2a1018 fae6e8 c396a0 4c1f2c ff6680",
    "Nordic Night: 1a212b 242d3a e8edf4 9fabbd 37424f 8fb4d9",
    "Ember & Ash: 1b1918 262322 efe8e3 a99f98 3e3835 ff7a3d",
    "Cosmic Violet: 150b26 21123a efe6ff ae9bd0 3d2568 b98cff",
    "Catppuccin Mocha: 1e1e2e 313244 cdd6f4 a6adc8 45475a cba6f7",
    "Nord: 2e3440 3b4252 eceff4 b3bccd 4c566a 88c0d0",
    "Tokyo Night: 1a1b26 24283b c0caf5 9aa5ce 3b4261 7aa2f7",
    "Gruvbox Dark: 282828 3c3836 ebdbb2 a89984 504945 fabd2f",
    "Solarized Dark: 002b36 073642 eee8d5 93a1a1 1b4b57 268bd2",
    "Rosé Pine: 191724 1f1d2e e0def4 908caa 403d52 ebbcba",
    "Monokai: 272822 34352c f8f8f2 a59f85 49483e f92672",
    "One Dark: 282c34 2f343e d7dae0 9da5b4 3e4451 61afef",
    "Ayu Dark: 0b0e14 131721 bfbdb6 8a919e 2b3040 e6b450",
    "Everblush: 141b1e 232a2d dadada b3b9b8 404749 8ccf7e",
    "Night Owl: 011627 0b2942 d6deeb 8badc1 1d3b53 7fdbca",
    "Poimandres: 1b1e28 252b37 e4f0fb a6accd 303340 5de4c7",
    "Oceanic Next: 1b2b34 343d46 d8dee9 a7adba 4f5b66 6699cc",
    "Tomorrow Night: 1d1f21 282a2e c5c8c6 969896 373b41 81a2be",
    "Iceberg: 161821 1e2132 c6c8d1 818596 3d425b 84a0c6",
    "Eldritch: 171928 212337 ebfafa abb4da 3b4166 37f499",
    "GitHub Dark: 0d1117 161b22 e6edf3 8b949e 30363d 2f81f7",
  ]),
];
const HIGH = [...set("light", ["High contrast: ffffff ffffff 000000 2b2b2b 000000 0b4a39"]), ...set("dark", ["High contrast: 000000 000000 ffffff e6e6e6 ffffff 8fdcbc"])];

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export const mix = (a: string, b: string, t: number) => { const y = rgb(b); return hex(rgb(a).map((v, i) => v + (y[i] - v) * t)); };
const lum = (h: string) => rgb(h).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// The colour itself when it already reads on every background, otherwise the closest step towards black or white that does.
const readable = (c: string, on: string[], ratio: number) => {
  const worst = (x: string) => Math.min(...on.map((b) => contrast(x, b)));
  const end = worst("#000000") > worst("#ffffff") ? "#000000" : "#ffffff";
  for (let t = 0; t < 1; t += 0.05) { const x = mix(c, end, t); if (worst(x) >= ratio) return x; }
  return end;
};
const turn = (h: string, deg: number) => {
  const c = rgb(h), max = Math.max(...c), min = Math.min(...c), d = max - min;
  if (!d) return h;
  const hue = (max === c[0] ? (c[1] - c[2]) / d : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4) * 60 + deg;
  return hex([5, 3, 1].map((n) => { const k = (((n + hue / 60) % 6) + 6) % 6; return max - d * Math.max(0, Math.min(k, 4 - k, 1)); }));
};

export const tokens = (p: Palette): Record<string, string> => {
  const dark = p.mode === "dark", { background: bg, surface: card, accent } = p, high = HIGH.includes(p);
  const side = high ? bg : dark ? mix(bg, "#000000", 0.2) : mix(bg, p.text, 0.05);
  const plain = [bg, card, side], ink = (c: string) => (contrast("#ffffff", c) >= 4.5 || contrast("#ffffff", c) > contrast("#101010", c) ? "#ffffff" : "#101010");
  let acc = readable(accent, plain, 3);
  if (contrast(ink(acc), acc) < 4.5) acc = readable(acc, ["#ffffff"], 4.5);   // a mid-tone where neither white nor black text reads
  const under = [...plain, ...plain.map((x) => mix(x, acc, dark ? 0.165 : 0.11))];   // the same surfaces with the tint over them
  const cover = [0, 18, -18, 36, -36, 54].map((deg, i) => (high ? "#0b3a2d" : readable(mix(mix(turn(accent, deg), accent, 0.35), "#000000", (i % 3) * 0.1), ["#ffffff"], 4.5)));
  return {
    bg, card, side, line: p.border, fg: readable(p.text, under, 7), mut: readable(p.muted, under, 4.5),
    acc, accfg: readable(accent, under, 4.5), accon: ink(acc),
    hero: dark ? mix(cover[0], bg, 0.6) : cover[0], acchover: mix(acc, dark ? "#ffffff" : "#000000", 0.12), tint: acc + (dark ? "2a" : "1c"),
    err: readable(dark ? "#f2897f" : "#b3261e", under, 4.5), errbg: dark ? "#f2897f24" : "#b3261e18",
    warnbg: dark ? "#3b2f0c" : "#fff0c2", warnfg: dark ? "#f5dc8e" : "#5a4100", warnline: high ? p.border : dark ? "#c9961e" : "#d9a520",
    ...Object.fromEntries(cover.map((c, i) => ["c" + i, c])),
  };
};

const stored = (): Palette[] => { try { return JSON.parse(localStorage.getItem("palettes") ?? "[]"); } catch { return []; } };
// "my:" keeps an uploaded palette apart from a built-in one with the same name
export const palettes = (mode: Mode) => [...BUILT_IN.map((p) => ({ id: p.name, p })), ...stored().map((p) => ({ id: "my:" + p.name, p }))].filter(({ p }) => p.mode === mode);
export const chosen = (mode: Mode) => { const all = palettes(mode), id = localStorage.getItem("palette:" + mode); return all.find((x) => x.id === id) ?? all[0]; };

export const parsePalette = (text: string): Palette => {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const name = typeof j?.name === "string" ? j.name.trim().slice(0, 40) : "";
  if (!name) throw new Error('The palette needs a "name".');
  if (j.mode !== "light" && j.mode !== "dark") throw new Error('"mode" must be "light" or "dark".');
  const bad = KEYS.filter((k) => !/^#[0-9a-f]{6}$/i.test(j[k]));
  if (bad.length) throw new Error(`Write ${bad.map((k) => `"${k}"`).join(", ")} as a colour like "#1f5c4a".`);
  return { name, mode: j.mode, ...(Object.fromEntries(KEYS.map((k) => [k, j[k].toLowerCase()])) as Pick<Palette, (typeof KEYS)[number]>) };
};
// Uploading a palette again with the same name and mode replaces it.
export const savePalette = (p: Palette) => localStorage.setItem("palettes", JSON.stringify([...stored().filter((x) => x.name !== p.name || x.mode !== p.mode), p]));
export const removePalette = (p: Palette) => localStorage.setItem("palettes", JSON.stringify(stored().filter((x) => x.name !== p.name || x.mode !== p.mode)));

export const DARK = matchMedia("(prefers-color-scheme: dark)"), MORE = matchMedia("(prefers-contrast: more)");
// Paints the saved look on the page. Runs before React renders, so there is no flash of the wrong colours.
export const applyLook = () => {
  const root = document.documentElement, get = (k: string) => localStorage.getItem(k);
  const mode: Mode = get("theme") === "dark" || (get("theme") !== "light" && DARK.matches) ? "dark" : "light";
  const c = get("contrast"), high = c === "on" || c === "high" || (c !== "off" && MORE.matches);
  const accent = get("accent"), { id, p } = chosen(mode);
  let look = high ? HIGH.find((x) => x.mode === mode)! : p;
  // an accent goes on neutral greys: Default's own greys are tinted to match its green
  if (!high && accent && /^#[0-9a-f]{6}$/i.test(accent)) look = { ...(id === "Default" ? palettes(mode).find((x) => x.id === "Neutral")!.p : p), accent };
  const t = tokens(look);
  for (const [k, v] of Object.entries(t)) root.style.setProperty("--" + k, v);
  root.style.colorScheme = mode;
  if (high) root.dataset.contrast = "high"; else delete root.dataset.contrast;
  return t;
};

if (import.meta.env?.DEV) {
  for (const p of [...BUILT_IN, ...HIGH]) {
    const t = tokens(p);
    console.assert([t.bg, t.card, t.side].every((b) => contrast(t.fg, b) >= 7 && contrast(t.mut, b) >= 4.5 && contrast(t.accfg, b) >= 4.5), "unreadable palette", p.name, p.mode);
    console.assert(contrast(t.accon, t.acc) >= 4.5 && contrast("#ffffff", t.c5) >= 4.5, "unreadable button or cover", p.name, p.mode);
  }
  const ok = { name: " A ", mode: "dark", background: "#000000", surface: "#111111", text: "#EEEEEE", muted: "#999999", border: "#333333", accent: "#ff0000" };
  const fails = (x: unknown) => { try { parsePalette(typeof x === "string" ? x : JSON.stringify(x)); return false; } catch { return true; } };
  console.assert(parsePalette(JSON.stringify(ok)).name === "A" && fails("{") && fails(null) && fails({ ...ok, accent: "red" }) && fails({ ...ok, mode: "x" }), "palette files are checked");
}
