import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { listen } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Image } from "@tauri-apps/api/image";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { useCourseStack } from "./courseStack";
import * as api from "./api";
import { applyLook, chosen, DARK, mix, MORE, palettes, parsePalette, removePalette, savePalette, tokens, type Mode, type Palette } from "./palettes";
import { count, langChoice, languages, locale, setLang, tr, why } from "./i18n";
import logo from "../docs/icon.png";

const P: Record<string, string> = {
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  lock: "M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4",
  check: "M9 11l3 3L22 4 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  folder: "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z",
  notes: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5",
  down: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
  back: "M19 12H5 M12 19l-7-7 7-7",
  out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
  chev: "M6 9l6 6 6-6",
  dots: "M12 12h.01 M19 12h.01 M5 12h.01",
  x: "M18 6L6 18 M6 6l12 12",
  search: "M21 21l-4.35-4.35 M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z",
  smile: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M8 14s1.5 2 4 2 4-2 4-2 M9 9h.01 M15 9h.01",
  sliders: "M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6",
  trash: "M3 6h18 M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6 M10 11v6 M14 11v6 M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2",
  star: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z",
  eyeoff: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94 M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19 M1 1l22 22",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  ext: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6 M15 3h6v6 M10 14L21 3",
  refresh: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16 M8 16H3v5",
  wifi: "M5 12.55a11 11 0 0 1 14.08 0 M1.42 9a16 16 0 0 1 21.16 0 M8.53 16.11a6 6 0 0 1 6.95 0 M12 20h.01",
};
const Icon = ({ n, s = 18 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === "dots" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={P[n]} /></svg>
);
const modIcon = (m: string) => ({ resource: "file", url: "link", forum: "chat", chat: "chat", folder: "folder", assign: "check", quiz: "check", choice: "check", feedback: "check" } as any)[m] ?? "book";
// The app's name as a mark: the sun crosses the sky from left (0) to right (1), at its zenith halfway.
// Course progress fills the whole arc, so 75% is three quarters of it; the logo and palette previews rest at the zenith.
// The way done, the way left and the horizon never touch, so their different opacities don't add up where they would cross.
const Arc = ({ at = 0.5, w = 44 }: { at?: number; w?: number }) => {
  const a = Math.PI * (1 - Math.min(1, Math.max(0, at))), x = 32 + 22 * Math.cos(a), y = 28 - 22 * Math.sin(a);
  return (
    <svg className="arc" width={w} height={w * 0.625} viewBox="0 0 64 40" aria-hidden="true">
      <path className="way" d={`M${x} ${y}A22 22 0 0 1 54 28`} /><path d={`M10 28A22 22 0 0 1 ${x} ${y}`} /><path className="way" d="M4 37H60" /><circle cx={x} cy={y} r="5" />
    </svg>);
};
// Dragging a file out of the window (desktop). The system needs a file on disk, so `get` saves it first; when the button is
// released before that ends, the copy is ready for the next try.
let dragNote: (m: string) => void = () => {};
const dragOut = (name: string, get: () => Promise<string | undefined>) => (api.isMobile() ? {} : {
  draggable: true,
  onDragStart: (e: React.DragEvent) => {
    e.preventDefault();   // the system drag replaces the WebView's own, which can't carry files
    let held = true;
    const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); };   // letting go over the row must not open the file
    window.addEventListener("mouseup", () => { held = false; }, { once: true });
    window.addEventListener("click", eat, { capture: true, once: true });
    // mousedown, not pointerdown: the system drag hides the button release, so the next press is no new pointerdown
    window.addEventListener("mousedown", () => window.removeEventListener("click", eat, true), { capture: true, once: true });
    get().then((path) => {
      if (!path) return;
      if (held) return api.dragFile(path);
      dragNote(tr("{0} is saved. Drag it again to drop it somewhere.", name));
    }).catch((err) => dragNote(tr("Couldn't drag the file: {0}", why(err))));
  },
});
const size = (b: number) => (b > 1e6 ? (b / 1e6).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
const initials = (n: string) =>
  n.split(/[\s\-–]+/).filter((w) => /^\p{L}{3,}/u.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || n[0]?.toUpperCase() || "?";
const tone = (id: number) => `var(--c${id % 6})`;   // one of the palette's six cover colours
// Moodle's auto-generated covers are data: URIs -> keep our flat colour; real images need the token
// the token is only ever attached to URLs on the Moodle site itself, never to a host named inside course content
const sameOrigin = (site: string, u: string) => { try { return new URL(u, site).origin === new URL(site).origin; } catch { return false; } };
// Same-site Moodle files need the token; plain pluginfile.php only works with a browser session, so use the ws endpoint.
// Relative URLs are made absolute too: on macOS they would otherwise resolve against tauri://localhost and never load.
const tokenised = (u: string, site: string, token: string) => {
  try {
    const abs = new URL(u, site);
    if (abs.origin !== new URL(site).origin) return u;
    if (!/\/(?:webservice\/)?(?:pluginfile|draftfile)\.php(?:\/|$)/.test(abs.pathname)) return abs.toString();
    if (!abs.pathname.includes("/webservice/")) abs.pathname = abs.pathname.replace(/\/(pluginfile|draftfile)\.php/, "/webservice/$1.php");
    abs.searchParams.set("token", token);
    return abs.toString();
  } catch { return u; }
};
const realImage = (u: string | undefined, site: string, token: string) => (u && !u.startsWith("data:") ? tokenised(u, site, token) : null);
const isHtmlFile = (f: api.FileItem) => /\.html?$/i.test(f.filename) || f.mimetype === "text/html";
const isHtmlUrl = (u: URL) => /\.html?$/i.test(u.pathname);
// A plain pluginfile.php URL only authenticates a browser session; the webservice path is the one that accepts a token.
const webserviceUrl = (u: URL) => {
  const x = new URL(u);
  if (x.pathname.includes("/pluginfile.php/") && !x.pathname.includes("/webservice/")) x.pathname = x.pathname.replace("/pluginfile.php/", "/webservice/pluginfile.php/");
  return x.toString();
};
if (import.meta.env.DEV) {
  console.assert(tokenised("/pluginfile.php/1/a.png", "https://m.uni.edu", "t") === "https://m.uni.edu/webservice/pluginfile.php/1/a.png?token=t");
  console.assert(tokenised("https://other.edu/a.png", "https://m.uni.edu", "t") === "https://other.edu/a.png");
}
// Same-site Moodle links the app can show without fetching a full page. A forum link may carry the forum
// instance (f=) or the course module (id=); the other activities only take a course module id.
type ModLink = { kind: "course" | "forum" | "assign" | "chat"; id: number; instance?: boolean };
const moodleLink = (u: URL, site: string): ModLink | null => {
  if (u.origin !== new URL(site).origin) return null;
  const n = (k: string) => Number(u.searchParams.get(k)) || 0;
  if (u.pathname.endsWith("/course/view.php")) return n("id") ? { kind: "course", id: n("id") } : null;
  if (u.pathname.endsWith("/mod/forum/view.php")) {
    if (n("f")) return { kind: "forum", id: n("f"), instance: true };
    return n("id") ? { kind: "forum", id: n("id") } : null;
  }
  if (u.pathname.endsWith("/mod/assign/view.php")) return n("id") ? { kind: "assign", id: n("id") } : null;
  if (u.pathname.endsWith("/mod/chat/view.php")) return n("id") ? { kind: "chat", id: n("id") } : null;
  return null;
};
if (import.meta.env.DEV) {
  console.assert(moodleLink(new URL("https://m.uni.edu/mod/assign/view.php?id=7"), "https://m.uni.edu")?.id === 7, "assignment link is internal");
  console.assert(moodleLink(new URL("https://m.uni.edu/mod/forum/view.php?f=3"), "https://m.uni.edu")?.instance === true, "forum instance link is internal");
  console.assert(moodleLink(new URL("https://m.uni.edu/mod/chat/view.php?id=9"), "https://m.uni.edu")?.kind === "chat", "chat link is internal");
  console.assert(moodleLink(new URL("https://other.edu/course/view.php?id=1"), "https://m.uni.edu") === null, "foreign links stay external");
  console.assert(webserviceUrl(new URL("https://m.uni.edu/pluginfile.php/1/mod_resource/x.html")) === "https://m.uni.edu/webservice/pluginfile.php/1/mod_resource/x.html", "html files use the token endpoint");
}
// Alt+Left / Alt+Right is the desktop convention for back / forward. Plain arrows and text editing stay untouched.
const navKey = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key: string }) =>
  e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey ? (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0) : 0;
if (import.meta.env.DEV) {
  console.assert(navKey({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: "ArrowLeft" }) === -1, "Alt+Left goes back");
  console.assert(navKey({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, key: "ArrowLeft" }) === 0, "plain arrows are left alone");
}
// A two-finger trackpad swipe arrives as horizontal wheel deltas. Firefox goes back on a left swipe; the OS
// scroll direction setting flips which way is positive, so the same delta means the opposite swipe.
const swipeDir = (dx: number, natural: boolean) => (Math.abs(dx) > 120 ? Math.sign(dx) * (natural ? -1 : 1) : 0);
if (import.meta.env.DEV) {
  console.assert(swipeDir(-150, false) === -1 && swipeDir(150, false) === 1 && swipeDir(-40, false) === 0, "swipe left goes back");
  console.assert(swipeDir(150, true) === -1, "natural scrolling flips the swipe");
}
// Saved API answers, so courses that were already opened stay readable without a connection.
// Course ids repeat from one Moodle site to the next, so every account has its own.
const CACHES = "zenith:cache:";
let CACHE = CACHES;
const scopeCache = (id: string) => {
  CACHE = CACHES + id + ":";
  // up to 0.2.7 there was one account and its answers had no id: they belong to the login found now
  if (!api.isDemo()) for (const k of Object.keys(localStorage)) if (k.startsWith(CACHES) && !/^zenith:cache:[0-9a-f]{12}:/.test(k)) {
    const v = localStorage.getItem(k)!; localStorage.removeItem(k);   // first, or a full storage has no room for the copy
    try { localStorage.setItem(CACHE + k.slice(CACHES.length), v); } catch {}
  }
};
const host = (site: string) => site.replace(/^https:\/\//, "");
const accountName = (id: string): string | undefined => { try { return JSON.parse(localStorage.getItem(`${CACHES}${id}:info`) ?? "null")?.fullname; } catch { return undefined; } };
const cacheGet = <T,>(k: string): T | undefined => { try { const v = localStorage.getItem(CACHE + k); return v === null ? undefined : JSON.parse(v) as T; } catch { return undefined; } };
const cacheSet = (k: string, v: unknown) => {
  const s = JSON.stringify(v);
  try { localStorage.setItem(CACHE + k, s); } catch {
    // storage is full: drop the per-course answers (they refill as courses are opened) and try once more. shortcut: no LRU
    for (const x of Object.keys(localStorage)) if (/^zenith:cache:[0-9a-f]{12}:(contents|assigns|html|forum):/.test(x)) localStorage.removeItem(x);
    try { localStorage.setItem(CACHE + k, s); } catch {}
  }
};
const cacheClear = () => { for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE)) localStorage.removeItem(k); };
// A dropped connection must never sign anyone out: only Moodle rejecting the token should.
const authError = (e: unknown) => /invalid\s*token|servicerequireslogin|usernotloggedin/i.test(String(e));
// A saved HTML file links its pictures relative to its own pluginfile folder; make those absolute before sanitising.
const absolutise = (html: string, base: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("[src],[href],[poster]").forEach((el) => {
    for (const a of ["src", "href", "poster"]) {
      const v = el.getAttribute(a);
      if (v && !/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(v)) el.setAttribute(a, new URL(v, base).toString());
    }
  });
  return doc.body.innerHTML;
};
// Everyone signed in: name first, then the server that account is on.
const AccountList = ({ session, onAdd }: { session: api.Session; onAdd: () => void }) => (<>
  {session.accounts.map((a) => {
    const name = accountName(a.id), on = a.id === session.id;
    return <button key={a.id} className={on ? "account on" : "account"} aria-current={on || undefined} onClick={() => { if (!on) void api.switchAccount(a.id); }}>
      <span className="avatar">{initials(name ?? host(a.site))}</span><span className="grow"><b>{name ?? host(a.site)}</b>{name && <small>{host(a.site)}</small>}</span>{on && <Icon n="check" />}</button>;
  })}
  <button className="account" onClick={onAdd}><span className="avatar">+</span><span className="grow">{tr("Add an account")}</span></button>
</>);
const FILTERS: [api.Filter, string][] = [["all", tr("All")], ["inprogress", tr("In progress")], ["future", tr("Future")], ["past", tr("Ended")], ["favourites", tr("Favourites")], ["hidden", tr("Hidden")]];

function Login({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [url, setUrl] = useState(""); const [site, setSite] = useState<{ site: string; config: any } | null>(null);
  const [user, setUser] = useState(""); const [pass, setPass] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.takeSsoError().then((m) => { if (m) { setMsg(why(m)); setBusy(false); } }).catch(() => {});
    const b = listen<string>("sso-error", (e) => { setMsg(why(e.payload)); setBusy(false); });
    return () => { b.then((f) => f()); };
  }, []);
  const sso = site && (site.config.typeoflogin ?? 1) !== 1;
  const connect = async () => {
    setMsg(""); setBusy(true);
    try {
      const s = await api.resolveSite(url);
      if (s.config.typeoflogin === 3) throw new Error(tr("This site signs in inside an embedded browser, which Zenith doesn't support."));
      setSite(s);
    } catch (e) { setMsg(why(e)); }
    setBusy(false);
  };
  const signIn = async () => {
    setMsg(""); setBusy(true);
    try { await api.loginPassword(site!.site, user, pass); onDone(); } catch (e) { setMsg(why(e)); }
    setBusy(false);
  };
  return (
    <div className="login">
      <div className="hero"><Arc w={280} /><h1>Zenith</h1><p>{tr("Your Moodle™ courses and files, always at hand.")}</p><p className="legal">{tr("Independent app, not affiliated with or endorsed by Moodle. The word Moodle and associated Moodle logos are trademarks or registered trademarks of Moodle Pty Ltd or its related affiliates.")}</p></div>
      <div className="panel">
        <h2>{site ? site.config.sitename : tr("Connect to your university")}</h2>
        {!site ? (<>
          <label>{tr("Moodle address")}</label>
          <input autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" placeholder="moodle.university.edu" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && connect()} />
          <button className="primary" disabled={busy || !url} onClick={connect}>{busy ? tr("Connecting…") : tr("Continue")}</button>
        </>) : sso ? (<>
          <p className="muted">{tr("You'll sign in through your institution in your browser, then return here.")}</p>
          <button className="primary" onClick={() => { setMsg(""); api.startSso(site.site, site.config.wwwroot).then(() => setMsg(tr("Finish signing in in your browser. You can close that tab afterwards."))).catch((e) => setMsg(why(e))); }}>{tr("Sign in with your institution")}</button>
        </>) : (<>
          <label>{tr("Username")}</label><input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={user} onChange={(e) => setUser(e.target.value)} />
          <label>{tr("Password")}</label><input type="password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === "Enter" && signIn()} />
          <button className="primary" disabled={busy || !user || !pass} onClick={signIn}>{busy ? tr("Signing in…") : tr("Sign in")}</button>
        </>)}
        {site && <button className="ghost" onClick={() => { setSite(null); setMsg(""); }}>{tr("Use a different site")}</button>}
        {msg && <p className="msg">{msg}</p>}
        {site && sso && msg && <button className="ghost" onClick={() => api.openExternal(`${site.site}/login/logout.php`)}>{tr("Browser says \"guests are not allowed\"? Reset its Moodle session")}</button>}
        {onCancel && <button className="ghost" onClick={onCancel}>{tr("Cancel")}</button>}
      </div>
    </div>
  );
}

const hasContent = (h?: string) => !!h && (/<(img|a)\b/i.test(h) || h.replace(/<[^>]*>|&nbsp;|\s/g, "").length > 0);

// Teachers write this HTML. Images may only come from the Moodle site itself (or data: URIs), so a pasted remote
// picture can't tell another server who is reading. srcset can list several URLs, so it is dropped.
// Moodle sizes emoticons with this class and no width/height; keeping any other class would let content borrow the
// app's own styles (for example the global `.icon` button rules).
const EMOTICON = "emoticon";
let htmlSite = "";
DOMPurify.addHook("afterSanitizeAttributes", (el) => {
  const keep = el.tagName === "IMG" && (el.getAttribute("class") ?? "").split(/\s+/).includes(EMOTICON) ? EMOTICON : "";
  if (keep) el.setAttribute("class", keep); else el.removeAttribute("class");
  for (const a of ["src", "poster", "background"]) {
    const v = el.getAttribute(a);
    if (v && !v.startsWith("data:") && !sameOrigin(htmlSite, v)) el.removeAttribute(a);
  }
});
if (import.meta.env.DEV) {
  const s = DOMPurify.sanitize('<img class="icon emoticon toast" src="/e.png">');
  console.assert(/class="emoticon"/.test(s) && !s.includes("toast") && !s.includes("icon "), "sanitizer keeps only the emoticon class", s);
}

// Moodle HTML (section summaries, labels): sanitised, files get the token, link clicks are routed through onLink
function Html({ html, site, token, onLink }: { html: string; site: string; token: string; onLink: (href: string) => void }) {
  const clean = useMemo(() => {
    htmlSite = site;
    const s = DOMPurify.sanitize(html, { FORBID_ATTR: ["style", "id", "srcset"], FORBID_TAGS: ["style", "form", "input", "button", "image"] });
    // tokenise and absolutise every surviving file URL (relative ones, plain /pluginfile.php and the ws endpoint)
    const doc = new DOMParser().parseFromString(s, "text/html");
    doc.querySelectorAll("[src],[poster]").forEach((el) => {
      for (const a of ["src", "poster"]) {
        const v = el.getAttribute(a);
        if (v) el.setAttribute(a, tokenised(v, site, token));
      }
    });
    return doc.body.innerHTML;
  }, [html, site, token]);
  return <div className="html" dangerouslySetInnerHTML={{ __html: clean }}
    onClick={(e) => { const a = (e.target as HTMLElement).closest("a"); if (!a) return; e.preventDefault(); const h = a.getAttribute("href"); if (h && !h.startsWith("#")) onLink(h); }} />;   // ids are stripped, so a #link has nowhere to go
}

const SUBMISSION: Record<string, string> = { new: tr("Not submitted"), draft: tr("Draft, not submitted yet"), submitted: tr("Submitted"), reopened: tr("Reopened for a new attempt") };
// Moodle sends restriction messages as HTML
const plain = (h: string) => new DOMParser().parseFromString(h, "text/html").body.textContent?.replace(/\s+/g, " ").trim() ?? "";
// An answer as editable text: line breaks survive, formatting does not.
const toText = (h: string) => (new DOMParser().parseFromString(h.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, "$&\n"), "text/html").body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
if (import.meta.env.DEV) console.assert(toText("<p>one</p><p>two<br>three &lt; four</p>") === "one\ntwo\nthree < four");
const when = (t: number) => new Date(t * 1000).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

const pluginOn = (a: api.Assign, what: "file" | "onlinetext") => {
  // Moodle reports submission plugins with plugin = "file" / "onlinetext" (subtype is "assignsubmission").
  // Feedback plugins reuse the type "file", so exclude them.
  const c = a.configs?.find((x) => x.subtype !== "assignfeedback" && x.plugin === what && x.name === "enabled");
  return c?.value === "1";
};

function AssignRow({ a, site, token, onLink, getFile, onSubmitted, onOpen, page, onClose }: { a: api.Assign; site: string; token: string; onLink: (href: string) => void; getFile: (f: api.FileItem, open?: boolean) => Promise<string | undefined>; onSubmitted?: () => void; onOpen?: () => void; page?: boolean; onClose?: () => void }) {
  const [isOpen, setOpen] = useState(false); const [st, setSt] = useState<api.AssignStatus | null>(null); const [err, setErr] = useState("");
  const [text, setText] = useState(""); const [loadedText, setLoadedText] = useState(""); const [picked, setPicked] = useState<string[]>([]); const [saving, setSaving] = useState(false); const [msg, setMsg] = useState(""); const [agreed, setAgreed] = useState(false);
  // Moodle returns the answer as formatted HTML; edit it as plain text and only send it back when changed,
  // so attaching a file to an existing answer never flattens it. shortcut: rich formatting is lost on edit.
  const load = () => api.assignStatus(a.id).then((s) => { setSt(s); const t = toText(s.text ?? ""); setText(t); setLoadedText(t); setErr(""); }).catch((e) => setErr(why(e)));
  const expanded = page || isOpen;
  const toggle = () => { if (page) return; if (onOpen) { onOpen(); return; } setOpen(!isOpen); if (!isOpen && !st) load(); };
  useEffect(() => { if (page && !st) load(); }, [page]);
  const late = a.duedate > 0 && a.duedate * 1000 < Date.now();
  const locked = a.allowsubmissionsfromdate * 1000 > Date.now();   // 0 = no opening date
  const drafts = a.submissiondrafts === 1;
  const canEdit = !a.nosubmissions && st?.canEdit !== false;
  const needsAgree = a.requiresubmissionstatement === 1 && !agreed;
  const choose = async () => {
    try {
      const p = await open({ multiple: true, title: tr("Attach files") });
      const paths = typeof p === "string" ? [p] : p ?? [];
      setPicked([...picked, ...paths]);
    } catch (e) { setMsg(why(e)); }
  };
  // Files dropped over the attachment area are attached exactly like ones picked in the dialog.
  // Tauri handles the native drag itself (the WebView never sees HTML5 drops), so listen to its events.
  const [dragging, setDragging] = useState(false); const zoneRef = useRef<HTMLDivElement>(null);
  const showDrop = expanded && !locked && canEdit && !!st && pluginOn(a, "file");
  // Tauri's docs say drag positions are physical pixels, but only the Windows backend reports device pixels;
  // macOS and GTK already report CSS-scale points.
  const cssPoint = (x: number, y: number) => (/Windows/i.test(navigator.userAgent) ? [x / devicePixelRatio, y / devicePixelRatio] : [x, y]);
  useEffect(() => {
    if (!showDrop) return;
    const hit = (x: number, y: number) => {
      const r = zoneRef.current?.getBoundingClientRect();
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const un = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "leave") { setDragging(false); return; }
      const [x, y] = cssPoint(payload.position.x, payload.position.y);
      const inside = hit(x, y);
      if (payload.type === "drop") {
        setDragging(false);
        if (inside) setPicked((cur) => [...cur, ...payload.paths.filter((x) => !cur.includes(x))]);
        return;
      }
      setDragging(inside);
    });
    return () => { un.then((f) => f()); };
  }, [showDrop, a.id]);
  const dirty = picked.length > 0 || (pluginOn(a, "onlinetext") && text !== loadedText);
  const done = st?.submission === "submitted";
  const idle = !dirty && (!drafts || done);   // nothing to save and nothing left to submit
  const send = async (graded: boolean) => {
    if ((graded || !drafts) && needsAgree) { setMsg(tr("Accept the submission statement before submitting.")); return; }
    if (!pluginOn(a, "onlinetext") && !picked.length && !st?.files?.length) { setMsg(tr("Choose at least one file to submit.")); return; }
    setSaving(true); setMsg("");
    const submitting = graded || !drafts;
    try {
      let itemid: number | undefined;
      if (picked.length) { itemid = 0; for (const path of picked) itemid = await api.uploadDraftFile(path, itemid); }
      // mod_assign_save_submission needs plugindata, so calling it with nothing changed is what raised [invalidparameter]
      if (dirty) await api.saveSubmission(a.id, {
        ...(pluginOn(a, "onlinetext") && text !== loadedText ? { text } : {}),
        ...(itemid !== undefined ? { fileItemId: itemid } : {}),
      });
      // without drafts, saving already submits; with drafts a separate "submit for grading" step is needed
      if (graded && !done) await api.submitForGrading(a.id, agreed);
      await load(); setPicked([]);
      setMsg(submitting ? tr("Submitted for grading.") : tr("Saved."));
      if (submitting) onSubmitted?.();
    } catch (e) {
      const m = why(e);
      setMsg(/accessexception/i.test(m) ? tr("Your Moodle site does not allow this submission from the app. Use Open in browser below.") : m);
    }
    setSaving(false);
  };
  return (<>
    {page && <div className="bar"><button className="icon" onClick={onClose} title={tr("Back")}><Icon n="back" /></button><h1>{a.name}</h1></div>}
    {!page && <button className="item" onClick={toggle}>
      <span className="ico"><Icon n={locked ? "lock" : "check"} /></span>
      <span className="grow">{a.name}{locked && <small>{tr("Locked until {0}", when(a.allowsubmissionsfromdate))}</small>}<small>{a.duedate ? tr(late ? "Was due {0}" : "Due {0}", when(a.duedate)) : tr("No due date")}</small></span>
      <span className={expanded ? "chev" : "chev shut"}><Icon n="chev" /></span>
    </button>}
    {expanded && <div className={page ? "summary pagebody" : "summary"}>
      {hasContent(a.intro) && <Html site={site} html={a.intro!} token={token} onLink={onLink} />}
      {!!a.introattachments?.length && <>
        <h4 className="subhead">{tr("Files from your teacher")}</h4>
        <div className="joinrow">{a.introattachments.map((f) => <button className="btn" key={f.filename} {...dragOut(f.filename, () => getFile({ ...f, type: "file" }, false))} onClick={() => getFile({ ...f, type: "file" })}>{f.filename}</button>)}</div>
      </>}
      <h4 className="subhead">{tr("Your submission")}</h4>
      <p className="status">{err ? tr("Status unavailable: {0}", err) : st ? <span className={done ? "chip" : "chip off"}>{SUBMISSION[st.submission] ?? st.submission}</span> : tr("Loading status…")}{st?.grade ? <span> {tr("Grade {0}", st.grade)}</span> : null}</p>
      {!!st?.files?.length && <div className="joinrow">{st.files.map((f) => <button className="btn" key={f.fileurl} {...dragOut(f.filename, () => getFile({ ...f, type: "file" }, false))} onClick={() => getFile({ ...f, type: "file" })}>{f.filename}</button>)}</div>}
      {!locked && canEdit && st && (pluginOn(a, "file") || pluginOn(a, "onlinetext")) && (
        <div className="submit">
          {pluginOn(a, "onlinetext") && <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Write your answer…")} rows={5} />}
          {pluginOn(a, "file") && <div className={"drop" + (dragging ? " on" : "")} ref={zoneRef}>
            <span>{dragging ? tr("Drop to attach") : tr("Drag files here")}</span>
            <button className="btn" onClick={choose}>{tr("Attach files…")}</button>
            {picked.length > 0 && <div className="joinrow">{picked.map((p) => <span className="chip file" key={p}>
              <button title={p} onClick={() => api.openPicked(p).catch((e) => setMsg(why(e)))}>{p.split(/[\\/]/).pop()}</button>
              <button title={tr("Remove")} aria-label={tr("Remove {0}", p)} onClick={() => setPicked(picked.filter((x) => x !== p))}><Icon n="x" s={12} /></button>
            </span>)}</div>}
          </div>}
          {picked.length > 0 && <small className="muted">{tr("The attached files replace any files already submitted. Leave this empty to keep them.")}</small>}
          {a.requiresubmissionstatement === 1 && <div className="joinrow">
            <label className="agree"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {tr("I accept the submission statement.")}</label>
            <button className="btn" onClick={() => api.openWeb(`${site}/mod/assign/view.php?id=${a.cmid}&action=${drafts ? "submit" : "editsubmission"}`)}>{tr("Read the statement")}</button>
          </div>}
          <div className="joinrow">
            {drafts && <button className="btn" disabled={saving} onClick={() => send(false)}>{saving ? tr("Working…") : tr("Save draft")}</button>}
            <button className="primary" disabled={saving || needsAgree || idle} onClick={() => send(drafts)}>{saving ? tr("Working…") : drafts ? tr("Submit for grading") : done ? tr("Update submission") : tr("Submit")}</button>
          </div>
          {msg && <p className={msg === tr("Saved.") || msg === tr("Submitted for grading.") ? "muted" : "msg"}>{msg}</p>}
        </div>)}
      {!locked && <button className="btn" onClick={() => api.openWeb(`${site}/mod/assign/view.php?id=${a.cmid}`)}>{tr("Open in browser")}</button>}
    </div>}
  </>);
}

type Dl = { id: string; name: string; done: number; total: number | null };

function CourseView({ c, site, token, dir, notify, onLink, onHtml, onForum, onChat, dlMode, setDl, onSubmitted, assignPages, onAssign, middleDownload }: { c: api.Course; site: string; token: string; dir: string | null; notify: (m: string) => void; onLink: (href: string) => void; onHtml: (title: string, url: string) => void; onForum: (title: string, id: number) => void; onChat: (title: string, id: number, cmid: number, courseId: number) => void; dlMode: api.DlMode; setDl: React.Dispatch<React.SetStateAction<Dl | null>>; onSubmitted?: () => void; assignPages: boolean; onAssign: (a: api.Assign, course: string, group: number) => void; middleDownload: boolean }) {
  const [secs, setSecs] = useState<api.Section[] | null>(null); const [err, setErr] = useState(""); const [closed, setClosed] = useState<Record<number, boolean>>({});
  useEffect(() => {
    setSecs(null); setErr("");
    const key = "contents:" + c.id, cached = cacheGet<api.Section[]>(key);
    if (api.isOffline() && cached) { setSecs(cached); return; }
    api.courseContents(c.id).then((s) => { setSecs(s); cacheSet(key, s); })
      .catch((e) => { if (cached && !authError(e)) setSecs(cached); else setErr(!api.isOffline() || authError(e) ? why(e) : tr("You're offline and this course hasn't been opened in the app before.")); });
  }, [c.id]);
  const course = c.shortname || c.fullname;
  const [assigns, setAssigns] = useState<Map<number, api.Assign>>(new Map());   // by course-module id; empty if the site hides the function
  useEffect(() => {
    setAssigns(new Map());
    const key = "assigns:" + c.id, cached = cacheGet<api.Assign[]>(key);
    if (api.isOffline() && cached) { setAssigns(new Map(cached.map((a) => [a.cmid, a]))); return; }
    api.courseAssignments(c.id).then((l) => { setAssigns(new Map(l.map((a) => [a.cmid, a]))); cacheSet(key, l); })
      .catch(() => { if (cached) setAssigns(new Map(cached.map((a) => [a.cmid, a]))); });
  }, [c.id]);
  const [saved, setSaved] = useState<Map<string, string>>(new Map()); const [menu, setMenu] = useState<{ f: api.FileItem; g: number; path?: string; x: number; y: number } | null>(null);
  const dlBusy = useRef(new Set<string>());
  const refreshSaved = () => api.listDownloads().then((l) => setSaved(new Map(l.filter((e) => !e.site || e.site === site).map((e) => [e.course + "::" + e.name, e.path])))).catch(() => {});
  useEffect(() => { refreshSaved(); }, []);
  useEffect(() => { const h = () => setMenu(null); window.addEventListener("click", h); return () => window.removeEventListener("click", h); }, []);
  // Saved under <course>/<activity>/<folder path>, so same-named files in different activities never overwrite each other
  const folderOf = (f: api.FileItem, group: number) => `${course}/${group}${f.filepath && f.filepath !== "/" ? f.filepath : ""}`;
  const lastKey = "lastDoc:" + c.id; const [last, setLast] = useState(() => cacheGet<string>(lastKey));   // the document opened most recently in this course
  const getFile = async (f: api.FileItem, force = false, group = 0, open = true, quiet = false): Promise<string | undefined> => {   // quiet: a drag, which needs no messages while it works
    setMenu(null);
    const folder = group ? folderOf(f, group) : course, key = folder + "::" + f.filename;
    if (open) { cacheSet(lastKey, key); setLast(key); }
    if (dlBusy.current.has(key)) return;   // a second click while it downloads
    // a Moodle-hosted HTML resource is a page, not a bare file: show it in the app with its pictures and links intact.
    // "download only" still saves the raw file.
    if (open && isHtmlFile(f) && sameOrigin(site, f.fileurl)) { onHtml(f.filename, webserviceUrl(new URL(f.fileurl, site))); return; }
    if (api.isOffline() && !saved.has(key)) { notify(tr("{0} isn't downloaded yet — connect to the internet to get it.", f.filename)); return; }
    if (!quiet) notify(tr(open && !force ? "Opening {0}…" : "Downloading {0}…", f.filename));
    dlBusy.current.add(key);
    const id = Date.now() + "-" + Math.random().toString(36).slice(2);
    if (!quiet || !saved.has(key)) setDl({ id, name: f.filename, done: 0, total: null });
    try {
      const r = await api.download(id, f.fileurl, dir ?? "", folder, f.filename, dlMode, f.timemodified, force, open);   // empty dir = default folder; changing it is done in Settings
      if (!quiet) notify(tr(r.reused ? (open ? "Opened saved copy of {0}" : "Already saved: {0}") : "Downloaded {0}", f.filename));
      refreshSaved();
      return r.path;
    } catch (e) { notify(tr("Download failed: {0}", api.isOffline() ? tr("you're offline.") : why(e))); }
    finally { dlBusy.current.delete(key); setTimeout(() => setDl((d) => (d?.id === id ? null : d)), 400); }
  };
  if (err) return (
    <div className="sec pad"><p>{!api.isOffline() ? tr("This course can't be shown in the app (you may not be enrolled).") : tr("You're offline and this course hasn't been saved yet.")}</p>{!api.isOffline() && <small>{err}</small>}<br />
      <button className="primary" onClick={() => api.openWeb(`${site}/course/view.php?id=${c.id}`)}>{tr("Open in browser")}</button></div>);
  if (!secs) return <div className="muted pad">{tr("Loading course…")}</div>;
  // Moodle 4.5+ subsections: the activity sits in its parent section, its content is an extra
  // "delegated" section at the end of the list. Nest it back in place instead of listing it separately.
  const delegated = new Map<number, api.Section>();
  secs.forEach((x) => { if (x.component === "mod_subsection" && x.itemid != null) delegated.set(x.itemid, x); });
  const toggle = (id: number) => setClosed({ ...closed, [id]: !closed[id] });
  const renderMods = (mods: api.Module[]): React.ReactNode => mods.map((m) => {
    if (m.modname === "label") return hasContent(m.description) ? <div className="summary" key={m.id}><Html site={site} html={m.description!} token={token} onLink={onLink} /></div> : null;
    if (m.modname === "subsection") {
      const d = m.instance != null ? delegated.get(m.instance) : undefined;
      if (d) return (
        <div className="subsec" key={m.id}>
          <button className="sechead" onClick={() => toggle(d.id)}><span>{m.name || d.name}</span><span className={closed[d.id] ? "chev shut" : "chev"}><Icon n="chev" /></span></button>
          {!closed[d.id] && <>
            {hasContent(d.summary) && <div className="summary"><Html site={site} html={d.summary!} token={token} onLink={onLink} /></div>}
            {renderMods(d.modules)}
          </>}
        </div>);
    }
    if (m.uservisible === false) return (   // access restriction: show why, and until when if Moodle says
      <div className="item locked" key={m.id}><span className="ico"><Icon n="lock" /></span>
        <span className="grow">{m.name}<small>{tr("Locked")}</small>{m.availabilityinfo && <small>{plain(m.availabilityinfo)}</small>}</span></div>);
    const a = m.modname === "assign" ? assigns.get(m.id) : undefined;
    if (a) return <AssignRow key={m.id} a={a} site={site} token={token} onLink={onLink} getFile={(f, open = true) => getFile(f, false, m.id, open, !open)} onSubmitted={onSubmitted} onOpen={assignPages ? () => onAssign(a, course, m.id) : undefined} />;
    if (m.modname === "forum" && m.instance) return (
      <button className="item" key={m.id} onClick={() => onForum(m.name, m.instance!)}>
        <span className="ico"><Icon n="chat" /></span>
        <span className="grow">{m.name}<small>{tr("latest posts · replies open in your browser")}</small></span>
        <Icon n="chev" s={16} />
      </button>);
    if (m.modname === "chat" && m.instance) return (
      <button className="item" key={m.id} onClick={() => onChat(m.name, m.instance!, m.id, c.id)}>
        <span className="ico"><Icon n="chat" /></span>
        <span className="grow">{m.name}<small>{tr("live chat")}</small></span>
        <Icon n="chev" s={16} />
      </button>);
    const files = (m.contents ?? []).filter((f) => f.type === "file");
    if (files.length) return files.map((f) => {
      const savedPath = saved.get(folderOf(f, m.id) + "::" + f.filename);
      const isSaved = savedPath !== undefined, isLast = last === folderOf(f, m.id) + "::" + f.filename;
      return (
        <div className={isLast ? "item last" : "item"} role="button" key={m.id + (f.filepath ?? "") + f.filename} {...dragOut(f.filename, () => getFile(f, false, m.id, false, true))} onClick={() => getFile(f, false, m.id)}
          onMouseDown={(e) => { if (middleDownload && e.button === 1) e.preventDefault(); }}   // no autoscroll
          onAuxClick={(e) => { if (middleDownload && e.button === 1) getFile(f, false, m.id, false); }}>
          <span className="ico"><Icon n={modIcon(m.modname)} /></span>
          <span className="grow">{m.modname === "folder" ? `${m.name} / ${f.filename}` : m.name}<small>{f.filename} · {size(f.filesize)}{isSaved ? " · " + tr("saved") : ""}{isLast ? " · " + tr("last opened") : ""}</small></span>
          <button className="icon" title={tr("Options")} onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenu({ f, g: m.id, path: savedPath, x: window.innerWidth - r.right, y: r.bottom + 4 }); }}><Icon n="dots" /></button>
        </div>);
    });
    const isUrl = m.modname === "url"; const target = isUrl ? m.contents?.[0]?.fileurl ?? m.url : m.url ?? `${site}/mod/${m.modname}/view.php?id=${m.id}`;
    return (
      <button className="item" key={m.id} onClick={() => target && onLink(target)}>
        <span className="ico"><Icon n={modIcon(m.modname)} /></span><span className="grow">{m.name}<small>{isUrl ? tr("link") : tr("{0} · opens in browser", m.modname)}</small></span><Icon n="link" s={16} />
      </button>);
  });
  return (<div className="stack">{secs.filter((s) => !s.component && (s.modules.length || hasContent(s.summary))).map((s) => (
    <section className="sec" key={s.id}>
      <button className="sechead" onClick={() => toggle(s.id)}>
        <span>{s.name || tr("General")}</span><span className={closed[s.id] ? "chev shut" : "chev"}><Icon n="chev" /></span>
      </button>
      {!closed[s.id] && hasContent(s.summary) && <div className="summary"><Html site={site} html={s.summary!} token={token} onLink={onLink} /></div>}
      {!closed[s.id] && renderMods(s.modules)}
    </section>))}
    {menu && <div className="menu" style={{ position: "fixed", top: menu.y, right: menu.x }} onClick={(e) => e.stopPropagation()}>
      <button onClick={() => getFile(menu.f, false, menu.g, false)}><Icon n="down" s={16} />{tr("Download only")}</button>
      {isHtmlFile(menu.f) && sameOrigin(site, menu.f.fileurl) && <button onClick={() => { setMenu(null); api.openWeb(menu.f.fileurl); }}><Icon n="ext" s={16} />{tr("Open in browser")}</button>}
      {menu.path && <>
        <button className="desk" onClick={() => { setMenu(null); api.revealFile(menu.path!).catch((e) => notify(why(e))); }}><Icon n="folder" s={16} />{tr("Show in folder")}</button>
        <button onClick={() => getFile(menu.f, true, menu.g)}><Icon n="down" s={16} />{tr("Download again")}</button>
      </>}</div>}
  </div>);
}

function HtmlPage({ title, url, site, token, onLink, onClose }: { title: string; url: string; site: string; token: string; onLink: (href: string) => void; onClose: () => void }) {
  const [body, setBody] = useState<string | null>(null); const [err, setErr] = useState("");
  useEffect(() => {
    const key = "html:" + url, cached = cacheGet<string>(key);
    if (api.isOffline() && cached !== undefined) { setBody(cached); return; }
    api.fetchContent(url).then((h) => { setBody(h); cacheSet(key, h); })
      .catch((e) => { if (cached !== undefined) setBody(cached); else setErr(!api.isOffline() ? why(e) : tr("You're offline and this page hasn't been opened before.")); });
  }, [url]);
  const html = useMemo(() => (body === null ? "" : absolutise(body, url)), [body, url]);
  return (<>
    <div className="bar"><button className="icon" onClick={onClose}><Icon n="back" /></button><h1>{title}</h1></div>
    {err ? <div className="sec pad"><p>{err}</p><button className="primary" onClick={() => api.openWeb(url)}>{tr("Open in browser")}</button></div>
      : body === null ? <p className="muted pad">{tr("Loading…")}</p>
      : <section className="sec"><div className="summary"><Html site={site} html={html} token={token} onLink={onLink} /></div></section>}
  </>);
}

function ForumPage({ title, id, site, token, onLink, onClose }: { title: string; id: number; site: string; token: string; onLink: (href: string) => void; onClose: () => void }) {
  const [list, setList] = useState<api.Discussion[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => {
    const key = "forum:" + id, cached = cacheGet<api.Discussion[]>(key);
    if (api.isOffline() && cached) { setList(cached); return; }
    api.forumDiscussions(id).then((d) => { setList(d); cacheSet(key, d); })
      .catch((e) => { if (cached) setList(cached); else setErr(!api.isOffline() ? why(e) : tr("You're offline and these announcements haven't been opened before.")); });
  }, [id]);
  return (<>
    <div className="bar"><button className="icon" onClick={onClose}><Icon n="back" /></button><h1>{title}</h1></div>
    {err ? <div className="sec pad"><p>{err}</p><button className="primary" onClick={() => api.openWeb(`${site}/mod/forum/view.php?f=${id}`)}>{tr("Open in browser")}</button></div>
      : !list ? <p className="muted pad">{tr("Loading…")}</p>
      : !list.length ? <p className="muted pad">{tr("Nothing has been posted here yet.")}</p>
      : <div className="stack">{list.map((d) => (
        <section className="sec" key={d.id}>
          <div className="sechead static"><span>{d.subject}</span><small>{[d.author, d.created ? when(d.created) : "", d.replies ? count(d.replies, "1 reply", "{0} replies") : ""].filter(Boolean).join(" · ")}</small></div>
          {d.message && <div className="summary"><Html site={site} html={d.message} token={token} onLink={onLink} /></div>}
          <div className="summary"><button className="btn" onClick={() => api.openWeb(`${site}/mod/forum/discuss.php?d=${d.id}`)}>{d.replies ? tr("Read the replies") : tr("Open in browser")}</button></div>
        </section>))}</div>}
  </>);
}

// A small, dependency-free emoji set: enough for chat, nothing to download.
const EMOJI = "😀 😃 😄 😁 😆 😅 😂 🙂 🙃 😉 😊 😇 🥰 😍 😘 😋 😜 🤪 🤗 🤔 😐 😴 😷 🤒 👍 👎 👏 🙌 🙏 💪 🔥 ✨ 🎉 ❤️ 😢 😭 😤 🤯 😱 😬 🤝 ✅ ❌ ⏰ 📚".split(" ");
// A message box grows with its text up to five lines, then scrolls. scrollHeight includes the padding but not the border.
const growBox = (el: HTMLTextAreaElement) => {
  el.style.height = "auto";
  const s = getComputedStyle(el), lh = parseFloat(s.lineHeight) || 20;
  const pad = parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
  el.style.height = Math.min(el.scrollHeight, Math.round(lh * 5 + pad)) + "px";
};
function EmojiPicker({ onPick }: { onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="emojiwrap">
      <button className="icon" type="button" title={tr("Emoji")} aria-label={tr("Emoji")} onClick={() => setOpen((v) => !v)}><Icon n="smile" /></button>
      {open && <div className="emojis">{EMOJI.map((e) => <button key={e} type="button" onClick={() => onPick(e)}>{e}</button>)}</div>}
    </div>
  );
}

// A live chat room plus its past sessions. Messages carry only author ids, so names are looked up in
// batches; the room session (chatsid) expires when it stops being polled and is renewed on the next poll.
function ChatPage({ title, id, cmid, courseId, me, site, token, onLink, onClose }: { title: string; id: number; cmid: number; courseId: number; me: number; site: string; token: string; onLink: (href: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [msgs, setMsgs] = useState<api.ChatMessage[]>([]);
  const [names, setNames] = useState(new Map<number, string>());   // names are cosmetic: a miss shows "User 12"
  const [text, setText] = useState("");
  const [err, setErr] = useState("");   // the room could not be opened at all
  const [note, setNote] = useState(""); // temporary: reconnecting, or a message was refused
  const [sending, setSending] = useState(false);
  const [online, setOnline] = useState(false);
  const [sessions, setSessions] = useState<api.ChatSession[] | null>(null);
  const [histErr, setHistErr] = useState("");
  const [openSession, setOpenSession] = useState<api.ChatSession | null>(null);
  const [histMsgs, setHistMsgs] = useState<api.ChatMessage[] | null>(null);
  const sid = useRef<string | null>(null), last = useRef(0), quiet = useRef(false), inFlight = useRef(false);
  const box = useRef<HTMLDivElement>(null), atBottom = useRef(true), refresh = useRef<() => void>(() => {});
  const ta = useRef<HTMLTextAreaElement>(null);
  const asked = useRef(new Set<number>());

  useEffect(() => {
    let dead = false, timer = 0;
    const poll = async () => {
      if (dead || quiet.current || document.hidden || !sid.current) return;
      quiet.current = true;
      try {
        const r = await api.chatLatest(sid.current, last.current);
        if (dead) return;
        last.current = r.last || last.current;
        setOnline(true); setNote("");
        if (r.messages.length) setMsgs((cur) => api.mergeChat(cur, r.messages));
      } catch {
        // silence ends the room session; logging in again gives a new one and the next tick fetches
        if (!dead) setOnline(false);
        try { sid.current = await api.chatLogin(id); last.current = 0; if (!dead) setOnline(true); }
        catch { if (!dead) { setOnline(false); setNote(api.isOffline() ? tr("You're offline.") : tr("Reconnecting…")); } }
      } finally { quiet.current = false; }
    };
    refresh.current = () => void poll();
    api.chatView(id);
    api.chatLogin(id).then((v) => {
      if (dead) return;
      sid.current = v; setOnline(true); setNote("");
      void poll();
      timer = window.setInterval(poll, 4000);
    }).catch((e) => { if (!dead) setErr(api.isOffline() ? tr("Chat needs a connection.") : why(e)); });
    return () => { dead = true; clearInterval(timer); sid.current = null; };
  }, [id]);

  useEffect(() => {
    const ids = [...new Set([...msgs, ...(histMsgs ?? [])].map((m) => m.userid))];
    // a name the site refuses to share stays unknown instead of being asked for again on every message
    const unknown = ids.filter((u) => u && !names.has(u) && !asked.current.has(u));
    if (!unknown.length) return;
    unknown.forEach((u) => asked.current.add(u));
    api.chatNames(courseId, unknown).then((m) => setNames((cur) => new Map([...cur, ...m]))).catch(() => {});
  }, [msgs, histMsgs, names, courseId]);

  useEffect(() => { if (atBottom.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs]);
  useEffect(() => { if (ta.current) growBox(ta.current); }, [text]);
  useEffect(() => {
    if (tab !== "history" || sessions !== null) return;
    api.chatSessions(id).then(setSessions).catch((e) => { setSessions([]); setHistErr(why(e)); });
  }, [tab, id, sessions]);

  const send = async () => {
    const t = text.trim();
    if (!t || inFlight.current || !sid.current) return;
    inFlight.current = true; setSending(true); setNote("");
    try {
      try {
        await api.chatSend(sid.current, t);
      } catch (e) {
        // only a room that logged itself out is worth retrying; retrying anything else could post twice
        if (!/\[(?:notlogged|cantlogin)\]/.test(String(e))) throw e;
        sid.current = await api.chatLogin(id);
        await api.chatSend(sid.current, t);
      }
      setText(""); last.current = 0; refresh.current();
    } catch (e) {
      setNote(why(e));
    } finally { inFlight.current = false; setSending(false); }
  };
  const pickEmoji = (e: string) => {
    const el = ta.current, at = el?.selectionStart ?? text.length, to = el?.selectionEnd ?? at;
    setText(text.slice(0, at) + e + text.slice(to));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + e.length, at + e.length); });
  };
  const openHistory = (s: api.ChatSession) => {
    setOpenSession(s); setHistMsgs(null); setHistErr("");
    api.chatSessionMessages(id, s.start, s.end).then(setHistMsgs)
      .catch((e) => { setHistMsgs([]); setHistErr(why(e)); });
  };
  const row = (m: api.ChatMessage, raw = false) => {
    if (m.system) return <div className="chatmsg sys" key={m.id}>{plain(m.message)}</div>;
    const mine = m.userid === me;
    return (
      <div className={"chatmsg" + (mine ? " mine" : "")} key={m.id}>
        {!mine && <b>{names.get(m.userid) ?? tr("User {0}", m.userid)}</b>}
        {/* live messages arrive formatted; past-session rows come as raw text (a Moodle quirk) */}
        {raw ? <div className="bubble raw">{m.message}</div> : <div className="bubble"><Html site={site} html={m.message} token={token} onLink={onLink} /></div>}
        <small>{m.timestamp ? new Date(m.timestamp * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : ""}</small>
      </div>
    );
  };

  return (<div className="chatpage">
    <div className="bar">
      <button className="icon" onClick={onClose} title={tr("Back")}><Icon n="back" /></button><h1>{title}</h1>
      <span className={"chaton" + (online ? " on" : "")}>{err ? tr("Unavailable") : online ? tr("Connected") : api.isOffline() ? tr("Offline") : tr("Connecting…")}</span>
    </div>
    {err ? <div className="sec pad"><p>{err}</p><button className="primary" onClick={() => api.openWeb(`${site}/mod/chat/view.php?id=${cmid}`)}>{tr("Open in browser")}</button></div> : <>
      <div className="tabs">
        <button className={tab === "chat" ? "tab on" : "tab"} onClick={() => setTab("chat")}>{tr("Chat")}</button>
        <button className={tab === "history" ? "tab on" : "tab"} onClick={() => setTab("history")}>{tr("Past sessions")}</button>
      </div>
      {tab === "chat" ? <div className="chatfill">
        <div className="msgs" ref={box} onScroll={() => { const el = box.current; if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
          {!msgs.length && <p className="muted">{online ? tr("No messages yet. Say hello.") : tr("Connecting…")}</p>}
          {msgs.map((m) => row(m))}
        </div>
        {note && <p className="muted small2">{note}</p>}
        <div className="composer">
          <textarea ref={ta} rows={1} value={text} placeholder={tr("Message…")} aria-label={tr("Message")} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          <EmojiPicker onPick={pickEmoji} />
          <button className="primary" disabled={!text.trim() || sending || !sid.current} onClick={() => void send()}>{sending ? tr("Sending…") : tr("Send")}</button>
        </div>
      </div> : openSession ? <>
        <div className="bar"><button className="icon" onClick={() => { setOpenSession(null); setHistMsgs(null); }} title={tr("Back to sessions")}><Icon n="back" /></button><h1>{when(openSession.start)}</h1></div>
        {histErr ? <p className="msg pad">{histErr}</p>
          : !histMsgs ? <p className="muted pad">{tr("Loading…")}</p>
          : <div className="msgs">{histMsgs.length ? histMsgs.map((m) => row(m, true)) : <p className="muted">{tr("No messages in this session.")}</p>}</div>}
      </> : <>
        {histErr ? <div className="sec pad"><p>{histErr}</p><button className="primary" onClick={() => api.openWeb(`${site}/mod/chat/report.php?id=${cmid}`)}>{tr("Open in browser")}</button></div>
          : !sessions ? <p className="muted pad">{tr("Loading…")}</p>
          : !sessions.length ? <p className="muted pad">{tr("No past sessions.")}</p>
          : <div className="stack"><section className="sec">{sessions.map((s) => (
            <button className="item" key={s.start} onClick={() => openHistory(s)}>
              <span className="ico"><Icon n="chat" /></span>
              <span className="grow">{when(s.start)}<small>{when(s.end)} · {count(s.users.reduce((n, u) => n + u.messagecount, 0), "1 message", "{0} messages")}{s.complete ? "" : " · " + tr("ongoing")}</small></span>
              <Icon n="chev" s={16} />
            </button>))}</section></div>}
      </>}
    </>}
  </div>);
}

// Moodle Messages: the conversation list, plus one conversation at a time. Reading the room marks it read on the
// server; the room polls for new messages with timefrom, which is inclusive, so results are merged by id.
function MessagesPage({ me, site, onOpen }: { me: number; site: string; onOpen: (c: api.Conversation) => void }) {
  const [convs, setConvs] = useState<api.Conversation[] | null>(null);
  const [err, setErr] = useState("");
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<api.Conversation[] | null>(null);
  const [findErr, setFindErr] = useState("");
  const q = query.trim();
  useEffect(() => {
    setPeople(null); setFindErr("");
    if (!q || !me) return;
    let dead = false;
    const t = window.setTimeout(() => api.searchPeople(me, q).then((v) => { if (!dead) setPeople(v); })
      .catch((e) => { if (!dead) setFindErr(api.isOffline() ? tr("Searching people needs a connection.") : why(e)); }), 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q, me]);
  const load = useCallback(() => {
    if (!me) return;
    api.conversations(me).then((v) => { setConvs(v); setErr(""); })
      .catch((e) => { setErr(api.isOffline() ? tr("Messages need a connection.") : why(e)); setConvs((c) => c ?? []); });
  }, [me]);
  useEffect(() => {
    load();
    const t = window.setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(t);
  }, [load]);
  return (<>
    <div className="bar"><h1>{tr("Messages")}</h1><input className="search" type="search" placeholder={tr("Search people…")} aria-label={tr("Search people")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
    {q ? (findErr ? <p className="msg pad" role="alert">{findErr}</p>
      : !people ? <p className="muted pad">{tr("Searching…")}</p>
      : !people.length ? <p className="muted pad">{tr("Nobody found. Your site may only show people who share a course with you.")}</p>
      : <div className="stack"><section className="sec">{people.map((c) => (
        <button className="item" key={c.members[0].id} onClick={() => onOpen(c)}>
          <span className="avatar">{initials(c.members[0].fullname)}</span>
          <span className="grow">{c.members[0].fullname}</span>
          <Icon n="chev" s={16} />
        </button>))}</section></div>)
      : err && !convs?.length ? <div className="sec pad"><p>{err}</p><button className="primary" onClick={() => api.openWeb(`${site}/message/index.php`)}>{tr("Open in browser")}</button></div>
      : !convs ? <p className="muted pad">{tr("Loading…")}</p>
      : !convs.length ? <p className="muted pad">{tr("No conversations yet.")}</p>
      : <div className="stack"><section className="sec">{convs.map((c) => (
        <button className="item" key={c.id} onClick={() => onOpen(c)}>
          <span className="avatar">{initials(api.convName(c, me))}</span>
          <span className="grow">{api.convName(c, me)}<small>{c.last ? plain(c.last.text).slice(0, 100) : tr("No messages yet")}</small></span>
          {c.unread > 0 && <span className="unread" title={tr("{0} unread", c.unread)}>{c.unread}</span>}
          <Icon n="chev" s={16} />
        </button>))}</section></div>}
  </>);
}

function ConversationView({ c, me, site, token, onLink, onBack }: { c: api.Conversation; me: number; site: string; token: string; onLink: (href: string) => void; onBack: () => void }) {
  const [id, setId] = useState(c.id);   // 0 until the first message to someone new
  const [msgs, setMsgs] = useState<api.Msg[]>([]);
  const [names, setNames] = useState(() => new Map(c.members.map((m) => [m.id, m.fullname] as const)));
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const last = useRef(0), busy = useRef(false), sent = useRef(false);
  const box = useRef<HTMLDivElement>(null), atBottom = useRef(true), ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!id) { setLoaded(true); return; }
    let dead = false, timer = 0;
    const take = (r: { messages: api.Msg[]; members: api.MsgUser[] }) => {
      if (dead) return;
      if (r.members.length) setNames((cur) => new Map([...cur, ...r.members.map((m) => [m.id, m.fullname] as const)]));
      if (r.messages.length) {
        setMsgs((cur) => api.mergeMsgs(cur, r.messages));
        last.current = Math.max(last.current, ...r.messages.map((m) => m.time));
        api.markRead(me, id);
      }
    };
    const fetch = (first: boolean) => {
      if (dead || busy.current || document.hidden) return;
      busy.current = true;
      api.conversationMessages(me, id, first ? 0 : last.current)
        .then(take)
        .catch((e) => { if (!dead && first) setNote(api.isOffline() ? tr("Messages need a connection.") : why(e)); })
        .finally(() => { busy.current = false; if (!dead && first) setLoaded(true); });
    };
    fetch(true);
    timer = window.setInterval(() => fetch(false), 5000);
    return () => { dead = true; clearInterval(timer); };
  }, [id, me]);

  useEffect(() => { if (atBottom.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs]);
  useEffect(() => { if (ta.current) growBox(ta.current); }, [text]);

  const send = async () => {
    const t = text.trim();
    if (!t || sent.current) return;
    sent.current = true; setSending(true); setNote("");
    try {
      if (!id) { setId(await api.startConversation(c.members[0].id, t)); setText(""); return; }   // the new id loads the message back
      const made = await api.sendMessage(id, t);
      if (made.length) {
        setMsgs((cur) => api.mergeMsgs(cur, made));
        last.current = Math.max(last.current, ...made.map((m) => m.time));
      }
      setText("");
    } catch (e) { setNote(why(e)); }
    finally { sent.current = false; setSending(false); }
  };
  const pickEmoji = (e: string) => {
    const el = ta.current, at = el?.selectionStart ?? text.length, to = el?.selectionEnd ?? at;
    setText(text.slice(0, at) + e + text.slice(to));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + e.length, at + e.length); });
  };
  const row = (m: api.Msg) => {
    const own = m.from === me;
    return (
      <div className={"chatmsg" + (own ? " mine" : "")} key={m.id}>
        {!own && <b>{names.get(m.from) ?? tr("User {0}", m.from)}</b>}
        <div className="bubble"><Html site={site} html={m.text} token={token} onLink={onLink} /></div>
        <small>{m.time ? new Date(m.time * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : ""}</small>
      </div>
    );
  };

  return (<div className="chatpage">
    <div className="bar"><button className="icon" onClick={onBack} title={tr("Back to messages")}><Icon n="back" /></button><h1>{api.convName(c, me)}</h1>
      {c.type === 2 && <span className="muted small2">{tr("{0} members", c.members.length)}</span>}</div>
    <div className="msgs" ref={box} onScroll={() => { const el = box.current; if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      {!loaded && !msgs.length ? <p className="muted">{tr("Loading…")}</p> : !msgs.length ? <p className="muted">{tr("No messages yet. Say hello.")}</p> : msgs.map(row)}
    </div>
    {note && <p className="muted small2">{note}</p>}
    <div className="composer">
      <textarea ref={ta} rows={1} value={text} placeholder={tr("Message…")} aria-label={tr("Message")} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
      <EmojiPicker onPick={pickEmoji} />
      <button className="primary" disabled={!text.trim() || sending} onClick={() => void send()}>{sending ? tr("Sending…") : tr("Send")}</button>
    </div>
  </div>);
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const has = (hay: string, q: string) => { const h = norm(hay); return norm(q).split(/\s+/).filter(Boolean).every((t) => h.includes(t)); };

function Explore({ site, token, enrolled, notify, onLink, onJoined }: { site: string; token: string; enrolled: Set<number>; notify: (m: string) => void; onLink: (h: string) => void; onJoined: (c: api.Course) => void }) {
  const [qc, setQc] = useState(""); const [qd, setQd] = useState(""); const [qt, setQt] = useState("");
  const [res, setRes] = useState<api.SearchCourse[] | null>(null); const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const [sel, setSel] = useState<api.SearchCourse | null>(null); const [methods, setMethods] = useState<api.EnrolMethod[] | null>(null);
  const [keys, setKeys] = useState<Record<number, string>>({}); const [joining, setJoining] = useState<number | null>(null);
  const [errs, setErrs] = useState<Record<number, string>>({});
  const [cats, setCats] = useState<Map<number, api.Category>>(new Map());
  useEffect(() => { api.categories().then((l) => setCats(new Map(l.map((c) => [c.id, c])))).catch(() => {}); }, []);

  // full category path (faculty > department > programme) when the site lets us list categories
  const pathOf = (id: number) => (cats.get(id)?.path ?? "").split("/").filter(Boolean).map((i) => cats.get(Number(i))?.name).filter(Boolean) as string[];
  const crumbs = (c: api.SearchCourse): string[] => { const p = pathOf(c.categoryid ?? -1); return p.length ? p : c.categoryname ? [c.categoryname] : []; };
  const teachers = (c: api.SearchCourse) => [...new Set((c.contacts ?? []).map((t) => t.fullname))].join(", ")   // Moodle repeats a teacher who has two roles;

  const search = async () => {
    const c = qc.trim(), d = qd.trim(), t = qt.trim();
    if (!c && !d) { notify(t ? tr("Teacher search needs a course name or a department as well.") : tr("Type a course name or a department.")); return; }
    setBusy(true); setSel(null); setNote("");
    try {
      let list: api.SearchCourse[];
      if (c) list = await api.searchCourses(c);
      else {
        if (!cats.size) { setRes([]); setNote(tr("This site doesn't let the app list departments. Search by course name instead.")); setBusy(false); return; }
        const ids = [...cats.values()].filter((k) => (k.coursecount ?? 1) > 0 && has(pathOf(k.id).join(" "), d)).map((k) => k.id);
        if (!ids.length) { setRes([]); setNote(tr("No department matches that name.")); setBusy(false); return; }
        if (ids.length > 25) { setRes([]); setNote(tr("\"{0}\" matches {1} departments. Add more words to narrow it down.", d, ids.length)); setBusy(false); return; }
        list = (await Promise.all(ids.map((id) => api.coursesByCategory(id).catch(() => [] as api.SearchCourse[])))).flat();
      }
      list = [...new Map(list.map((x) => [x.id, x])).values()];
      if (c && d) list = list.filter((x) => has(crumbs(x).join(" "), d));
      if (t) list = list.filter((x) => has(teachers(x), t));
      list.sort((a, b) => a.fullname.localeCompare(b.fullname) || crumbs(a).join().localeCompare(crumbs(b).join()));
      setRes(list);
      if (t && !list.length) setNote(tr("No match. Teacher names come from each course's listed contacts, which some courses leave empty."));
    } catch (e) { notify(why(e)); }
    setBusy(false);
  };
  const choose = (c: api.SearchCourse) => { setSel(c); setMethods(null); setKeys({}); setErrs({}); api.enrolMethods(c.id).then(setMethods).catch(() => setMethods([])); };
  // like Moodle's own "Enrolment options" page: one block per enabled method
  const enabled = (methods ?? []).filter((m) => String(m.status) === "true");
  const selfs = enabled.filter((m) => m.type === "self");
  const NOT_USER_FACING = ["self", "guest", "manual", "cohort", "meta", "database", "ldap", "flatfile", "lti", "imsenterprise", "category", "mnet"];
  const others = enabled.filter((m) => !NOT_USER_FACING.includes(m.type));   // custom plugins: finish in the browser
  const guest = enabled.some((m) => m.type === "guest");
  const asCourse = (c: api.SearchCourse): api.Course => ({ id: c.id, fullname: c.fullname, shortname: c.shortname });
  const join = async (m: api.EnrolMethod) => {
    if (!sel) return;
    setJoining(m.id); setErrs((x) => ({ ...x, [m.id]: "" }));
    try {
      const r = await api.selfEnrol(sel.id, m.id, keys[m.id] ?? "");
      if (!r.status) { const w = r.warnings?.[0]; throw new Error(w ? `${w.message}${w.warningcode ? ` [${w.warningcode}]` : ""}` : tr("Enrolment was refused")); }
      notify(tr("Enrolled in {0}", sel.fullname)); onJoined(asCourse(sel));
    } catch (e) { setErrs((x) => ({ ...x, [m.id]: why(e) })); }
    setJoining(null);
  };
  if (sel) return (
    <div className="stack">
      <div className="bar"><button className="icon" onClick={() => setSel(null)}><Icon n="back" /></button><h1>{sel.fullname}</h1></div>
      <div className="banner" style={{ background: tone(sel.id) }}>{crumbs(sel).join(" › ") || sel.shortname}</div>
      <section className="sec">
        {teachers(sel) && <div className="summary"><b>{tr("Taught by:")}</b> {teachers(sel)}</div>}
        {hasContent(sel.summary) && <div className="summary"><Html site={site} html={sel.summary!} token={token} onLink={onLink} /></div>}
        <div className="summary">
          {enrolled.has(sel.id) ? <p>{tr("You're already enrolled in this course.")}</p>
            : methods === null ? <span className="muted">{tr("Checking enrolment options…")}</span>
            : !selfs.length && !others.length ? <p className="muted">{tr("Enrolment options aren't available in the app for this course.")} {guest ? tr("It allows guest access, so you can view it in the browser.") : tr("Enrolment is managed by your institution.")}</p>
            : (<div>
              {selfs.map((m) => (
                <div className="method" key={m.id}><h4>{m.name || tr("Self enrolment")}</h4>
                  <div className="joinrow">
                    <input type="password" placeholder={tr("Enrolment key (if required)")} value={keys[m.id] ?? ""} onChange={(e) => setKeys({ ...keys, [m.id]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && join(m)} />
                    <button className="primary" disabled={joining !== null} onClick={() => join(m)}>{joining === m.id ? tr("Enrolling…") : tr("Enrol me")}</button>
                  </div>
                  {errs[m.id] && <div className="enrolerr"><p>{errs[m.id]}</p><button className="ghost" onClick={() => api.openWeb(`${site}/enrol/index.php?id=${sel.id}`)}>{tr("Try in browser instead")}</button></div>}
                </div>))}
              {others.map((m) => (
                <div className="method" key={m.id}><h4>{m.name || m.type}</h4><small className="muted" style={{ marginBottom: 8 }}>{tr("custom method")} · {m.type}{m.wsfunction ? ` · ${m.wsfunction}` : ""}</small>
                  <button className="primary" onClick={() => api.openWeb(`${site}/enrol/index.php?id=${sel.id}`)}>{tr("Enrol in browser")}</button></div>))}
            </div>)}
          {methods && methods.length > 0 && !enrolled.has(sel.id) && <small className="muted" style={{ marginTop: 10 }}>{tr("Reported by Moodle: {0}", methods.map((m) => `${m.name || m.type} [${m.type}${String(m.status) === "true" ? "" : ", " + tr("disabled")}${m.wsfunction ? ", " + m.wsfunction : ""}]`).join(" · "))}</small>}
          <div className="joinrow">
            {enrolled.has(sel.id) && <button className="primary" onClick={() => onJoined(asCourse(sel))}>{tr("Open course")}</button>}
            <button className="btn" onClick={() => api.openWeb(`${site}/course/view.php?id=${sel.id}`)}>{tr("Open in browser")}</button>
          </div>
        </div>
      </section>
    </div>);
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") search(); };
  return (
    <>
      <div className="bar"><h1>{tr("Explore courses")}</h1></div>
      <div className="fields">
        <input autoFocus placeholder={tr("Course  (e.g. networks)")} value={qc} onChange={(e) => setQc(e.target.value)} onKeyDown={onEnter} />
        <input placeholder={tr("Department  (e.g. software)")} value={qd} onChange={(e) => setQd(e.target.value)} onKeyDown={onEnter} />
        <input placeholder={tr("Teacher  (combine with the above)")} value={qt} onChange={(e) => setQt(e.target.value)} onKeyDown={onEnter} />
        <button className="primary" disabled={busy} onClick={search}>{busy ? tr("Searching…") : tr("Search")}</button>
      </div>
      {note && <p className="muted pad">{note}</p>}
      {res && !res.length && !note && <p className="muted pad">{tr("No courses found.")}</p>}
      {res && res.length > 0 && <p className="muted" style={{ margin: "14px 0 0" }}>{count(res.length, "1 course", "{0} courses")}{res.length >= 200 ? " " + tr("(showing the first 200, refine your search)") : ""}</p>}
      <div className="grid" style={{ marginTop: 14 }}>{(res ?? []).map((c) => {
        const img = realImage(c.overviewfiles?.[0]?.fileurl, site, token);
        return (
          <div className="course" role="button" key={c.id} onClick={() => choose(c)}>
            <div className="cover" style={{ background: tone(c.id) }}><span>{initials(c.fullname)}</span>{img && <img src={img} onError={(e) => (e.currentTarget.style.display = "none")} />}</div>
            <div className="body"><b>{c.fullname}</b>
              <small>{crumbs(c).slice(-2).join(" › ")}</small>
              {teachers(c) && <small>{teachers(c)}</small>}
              {(enrolled.has(c.id) || c.enrollmentmethods?.includes("self")) && <small className="tagline">{enrolled.has(c.id) ? tr("✓ Enrolled") : tr("Self-enrolment open")}</small>}</div>
          </div>);
      })}</div>
    </>);
}

const MODES: [api.DlMode, string, string][] = [
  ["updated", tr("Re-download only if updated"), tr("Reuse the saved copy unless the file changed on Moodle (recommended).")],
  ["reuse", tr("Always use the saved copy"), tr("Never download again once saved. Fastest, but can show an outdated file.")],
  ["always", tr("Always download again"), tr("Fetch a fresh copy every time and overwrite the saved one.")],
];

type Theme = "system" | "light" | "dark";
const THEMES: [Theme, string, string][] = [["system", tr("System"), tr("Follow your device")], ["light", tr("Light"), tr("Always light")], ["dark", tr("Dark"), tr("Always dark")]];

const ACCENTS: [string, string][] = [["", tr("From the palette")], ["#1d4ed8", tr("Blue")], ["#6d28d9", tr("Violet")], ["#be123c", tr("Rose")], ["#92400e", tr("Amber")], ["#334155", tr("Slate")]];   // palettes.ts adjusts each one until it reads on the background
const SETTINGS_TABS = [["general", tr("General")], ["appearance", tr("Appearance")], ["downloads", tr("Downloads")], ["permissions", tr("Permissions")], ["about", tr("About")]] as const;

type Contrast = "system" | "on" | "off";
const CONTRASTS: [Contrast, string, string][] = [["system", tr("System"), tr("Follow your device")], ["on", tr("On"), tr("Always high contrast")], ["off", tr("Off"), tr("Never")]];

const UPDATE_MODES: [api.UpdateMode, string, string][] = [
  ["auto", tr("Download automatically"), tr("Zenith downloads the update in the background, then asks before installing.")],
  ["ask", tr("Ask before updating"), tr("Zenith checks automatically, then asks before downloading and installing.")],
  ["manual", tr("Manual only"), tr("Only check when you press the button.")],
];

const ASSIGN_PAGES: [boolean, string, string][] = [
  [true, tr("Separate page"), tr("Open each assignment on its own page, like announcements.")],
  [false, tr("Inside the course"), tr("Expand assignments in the course list.")],
];

const INTERNAL_LINKS: [boolean, string, string][] = [
  [true, tr("Open in the app"), tr("Courses, forums and assignments from course text stay inside Zenith.")],
  [false, tr("Open in your browser"), tr("Every Moodle link opens in the system browser.")],
];

const MIDDLE_DOWNLOAD: [boolean, string, string][] = [
  [true, tr("Download only"), tr("A middle click saves the file without opening it.")],
  [false, tr("Do nothing"), tr("Middle clicks on files are ignored.")],
];

type Sort = "name" | "size" | "date";
const SORTS: [Sort, string, string][] = [
  ["name", tr("Name"), tr("A to Z within each course.")],
  ["size", tr("Size"), tr("Largest files first.")],
  ["date", tr("Newest"), tr("Most recently downloaded first.")],
];

function Choices<T extends string | boolean>({ items, value, set }: { items: [T, string, string][]; value: T; set: (v: T) => void }) {
  return <div className="choices">{items.map(([k, t, d]) => <button key={String(k)} aria-pressed={value === k} className={value === k ? "choice on" : "choice"} onClick={() => set(k)}><b>{t}</b><small>{d}</small></button>)}</div>;
}
const Swatches = ({ accent, setAccent }: { accent: string; setAccent: (a: string) => void }) => (
  <div className="swatches">{ACCENTS.map(([c, n]) => <button key={n} aria-pressed={accent === c} aria-label={n} title={n} className={accent === c ? "swatch on" : "swatch"}
    style={{ background: c || chosen(document.documentElement.style.colorScheme as Mode).p.accent }} onClick={() => setAccent(c)} />)}</div>);
// A palette previewed in its own colours: its sky, its sun, its ground.
const Sky = ({ p }: { p: Palette }) => <span className="sky" style={{ background: p.background, color: tokens(p).acc }}><Arc w={64} /></span>;

function Palettes({ mode, pickPalette, remove }: { mode: Mode; pickPalette: (m: Mode, id: string) => void; remove: (p: Palette) => void }) {
  const on = chosen(mode).id;
  return <div className="palettes">{palettes(mode).map(({ id, p }) => (
    <div className={id === on ? "tile on" : "tile"} key={id}>
      <button aria-pressed={id === on} onClick={() => pickPalette(mode, id)}><Sky p={p} /><b style={{ background: p.surface, color: tokens(p).fg }}>{p.name}</b></button>
      {id.startsWith("my:") && <button className="icon" title={tr("Remove {0}", p.name)} aria-label={tr("Remove {0}", p.name)} style={{ color: tokens(p).fg }} onClick={() => remove(p)}><Icon n="x" s={14} /></button>}
    </div>))}</div>;
}

function About() {
  const [version, setVersion] = useState("");
  useEffect(() => { getVersion().then(setVersion).catch(() => {}); }, []);
  const open = (url: string) => api.openExternal(url).catch(() => {});
  return (<div className="stack">
    <section className="sec">
      <div className="setrow abouthead"><img className="aboutlogo" src={logo} alt="" /><div className="grow"><h2>Zenith</h2><small>{tr("Version {0}", version || "…")}</small></div></div>
      <div className="setrow"><div className="grow"><b>{tr("Source code")}</b><small>github.com/zac06/zenith</small></div><button className="btn" onClick={() => open("https://github.com/zac06/zenith")}>GitHub</button></div>
      <div className="setrow"><div className="grow"><b>{tr("Website")}</b><small>zac06.github.io/zenith</small></div><button className="btn" onClick={() => open("https://zac06.github.io/zenith")}>{tr("Open")}</button></div>
    </section>
    <section className="sec">
      <div className="sechead static">{tr("Developer")}</div>
      <div className="setrow"><img className="avatarimg" src="https://github.com/Zac06.png?size=96" alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /><div className="grow"><b>Zaccaria Francescato</b><small>@Zac06</small></div><button className="btn" onClick={() => open("https://github.com/Zac06")}>GitHub</button></div>
    </section>
    <p className="muted small2">{tr("Independent app, not affiliated with or endorsed by Moodle.")}</p>
  </div>);
}

// Android only: may Zenith install apps (its own updates)? null where the platform has no such switch. The user flips it in the
// system settings, so it is read again whenever the app comes back to the front.
function useInstallPerm() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const read = () => api.installPermission().then(setOk).catch(() => setOk(null));
    read();
    window.addEventListener("focus", read); document.addEventListener("visibilitychange", read);
    return () => { window.removeEventListener("focus", read); document.removeEventListener("visibilitychange", read); };
  }, []);
  return ok;
}
const PermRow = ({ title, desc, ok, grant }: { title: string; desc: string; ok: boolean; grant: () => void }) => (
  <div className="setrow perm"><div className="grow"><b>{title}</b><small>{desc}</small></div>
    <span className={ok ? "chip" : "chip warn"}>{ok ? tr("Granted") : tr("Not granted")}</span>
    {!ok && <button className="primary" onClick={grant}>{tr("Grant")}</button>}</div>);
const INSTALL_PERM: [string, string] = [tr("Install updates"), tr("Lets Zenith install a new version it has downloaded. Without it, updating stops with an error.")];

function Settings({ accounts, signOut, dir, pick, reset, mode, setMode, notify, theme, setTheme, contrast, setContrast, updateMode, setUpdateMode, checkNow, checking, canUpdate, accent, setAccent, assignPages, setAssignPages, internalLinks, setInternalLinks, middleDownload, setMiddleDownload, pickPalette, repaint }: { pickPalette: (m: Mode, id: string) => void; repaint: () => void; accounts: React.ReactNode; signOut: () => void; dir: string | null; pick: () => Promise<string | null>; reset: () => void; mode: api.DlMode; setMode: (m: api.DlMode) => void; notify: (m: string) => void; theme: Theme; setTheme: (t: Theme) => void; contrast: Contrast; setContrast: (c: Contrast) => void; updateMode: api.UpdateMode; setUpdateMode: (m: api.UpdateMode) => void; checkNow: () => void; checking: boolean; canUpdate: boolean; accent: string; setAccent: (a: string) => void; assignPages: boolean; setAssignPages: (v: boolean) => void; internalLinks: boolean; setInternalLinks: (v: boolean) => void; middleDownload: boolean; setMiddleDownload: (v: boolean) => void }) {
  const [tab, setTab] = useState<(typeof SETTINGS_TABS)[number][0]>("general");
  const perm = useInstallPerm();
  const upload = async (file?: File) => {
    if (!file) return;
    try {
      const p = parsePalette(await file.text());
      savePalette(p); pickPalette(p.mode, "my:" + p.name);
      notify(tr(p.mode === "light" ? "{0} added to the light palettes" : "{0} added to the dark palettes", p.name));
    } catch (e) { notify(why(e)); }
  };
  const example = () => { const { name: _, mode, ...c } = chosen(document.documentElement.style.colorScheme as Mode).p; return JSON.stringify({ name: "My palette", mode, ...c }, null, 2); };
  const [files, setFiles] = useState<api.DlEntry[] | null>(null); const [confirm, setConfirm] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>((localStorage.getItem("dlSort") as Sort) || "name");
  const changeSort = (v: Sort) => { localStorage.setItem("dlSort", v); setSort(v); };
  const reload = () => api.listDownloads().then(setFiles).catch(() => setFiles([]));
  useEffect(() => { reload(); }, []);
  const [def, setDef] = useState<string | null>(null); useEffect(() => { api.defaultDownloadDir().then(setDef).catch(() => {}); }, []);
  const shownDir = dir ?? def;
  const del = async (paths?: string[]) => { const n = await api.deleteDownloads(paths); notify(count(n, "Deleted 1 file", "Deleted {0} files")); setConfirm(null); reload(); };
  const ask = (key: string, run: () => void) => { if (confirm === key) run(); else { setConfirm(key); setTimeout(() => setConfirm(null), 4000); } };
  const byCourse = new Map<string, api.DlEntry[]>();
  (files ?? []).forEach((f) => { const g = f.course.split("/")[0]; byCourse.set(g, [...(byCourse.get(g) ?? []), f]); });
  const groups = [...byCourse].sort(([a], [b]) => a.localeCompare(b));
  const cmp = (a: api.DlEntry, b: api.DlEntry) => sort === "size" ? b.size - a.size : sort === "date" ? b.at - a.at : a.name.localeCompare(b.name);
  groups.forEach(([, l]) => l.sort(cmp));
  const sum = (l: api.DlEntry[]) => l.reduce((a, f) => a + f.size, 0);
  const plural = (n: number) => count(n, "1 file", "{0} files");
  return (
    <div className="stack">
      <div className="bar"><h1>{tr("Settings")}</h1></div>
      <div className="tabs">{SETTINGS_TABS.filter(([k]) => k !== "permissions" || perm !== null).map(([k, l]) => <button key={k} className={tab === k ? "tab on" : "tab"} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "general" && (<>
      <section className="sec only-phone">
        <div className="sechead static">{tr("Accounts")}</div>
        {accounts}
        <div className="setrow"><div className="grow muted">{tr("Leaves only the account in use. The others stay signed in.")}</div><button className="btn danger" onClick={signOut}>{tr("Sign out")}</button></div>
      </section>
      <section className="sec">
        <div className="sechead static">{tr("Language")}</div>
        <div className="setrow col"><small>{tr("Course names and Moodle's own messages follow it too, where your site has that language.")}</small>
          <Choices items={[["", tr("System"), tr("Follow your device")], ...languages]} value={langChoice} set={(l) => { sessionStorage.setItem("settings", "1"); setLang(l); }} /></div>
      </section>
      <section className="sec">
        <div className="sechead static">{tr("Updates")}</div>
        <div className="setrow col"><b>{tr("When an update is available")}</b>
          <Choices items={UPDATE_MODES} value={updateMode} set={setUpdateMode} /></div>
        <div className="setrow"><div className="grow"><b>{tr("Check for updates now")}</b><small>{canUpdate ? tr("Downloads and installs from GitHub releases.") : tr("In-app install isn't available for this package; updates open the release page.")}</small></div>
          <button className="btn" disabled={checking} onClick={checkNow}>{checking ? tr("Checking…") : tr("Check now")}</button></div>
      </section>
      <section className="sec">
        <div className="sechead static">{tr("Courses")}</div>
        <div className="setrow col"><b>{tr("Assignments")}</b>
          <Choices items={ASSIGN_PAGES} value={assignPages} set={setAssignPages} /></div>
        <div className="setrow col"><b>{tr("Moodle links")}</b>
          <Choices items={INTERNAL_LINKS} value={internalLinks} set={setInternalLinks} /></div>
      </section>
      </>)}
      {tab === "appearance" && (<>
      <section className="sec">
        <div className="sechead static">{tr("Appearance")}</div>
        <div className="setrow col"><b>{tr("Theme")}</b>
          <Choices items={THEMES} value={theme} set={setTheme} /></div>
        <div className="setrow col"><div><b>{tr("High contrast")}</b><small>{tr("Stronger text and borders, plain colours and clear focus outlines")}</small></div>
          <Choices items={CONTRASTS} value={contrast} set={setContrast} /></div>
        <div className="setrow col"><div><b>{tr("Accent colour")}</b><small>{tr("Replaces the palette's own accent until you pick another palette")}</small></div><Swatches accent={accent} setAccent={setAccent} /></div>
      </section>
      <section className="sec">
        <div className="sechead static">{tr("Palettes")}</div>
        {(["light", "dark"] as const).map((m) => <div className="setrow col" key={m}>
          <div><b>{m === "light" ? tr("Light") : tr("Dark")}</b><small>{theme === "system" ? tr(m === "light" ? "Used while your device is light" : "Used while your device is dark") : theme === m ? tr("In use now") : tr(m === "light" ? "Picking one switches Zenith to light" : "Picking one switches Zenith to dark")}</small></div>
          <Palettes mode={m} pickPalette={pickPalette} remove={(p) => { removePalette(p); repaint(); }} /></div>)}
        <div className="setrow col">
          <div className="joinrow"><div className="grow"><b>{tr("Your own palette")}</b><small>{tr("Six colours in a JSON file. Zenith adjusts text that would be hard to read.")}</small></div>
            <label className="btn">{tr("Upload palette…")}<input type="file" accept=".json,application/json" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
          <details><summary>{tr("What the file looks like")}</summary><p className="muted">{tr("This is the palette in use. Copy it, change the colours and upload it. \"mode\" is \"light\" or \"dark\".")}</p><pre>{example()}</pre></details>
        </div>
      </section>
      </>)}
      {tab === "downloads" && (<>
      <section className="sec">
        <div className="sechead static">{tr("Downloads")}</div>
        <div className="setrow desk"><div className="grow"><b>{tr("Download folder")}</b><small>{shownDir ?? "…"}{!dir && shownDir ? " " + tr("(default)") : ""}</small></div>
          <button className="btn" onClick={() => pick()}>{tr("Change…")}</button>
          {dir && <button className="btn" onClick={reset}>{tr("Use default")}</button>}
          {shownDir && <button className="btn" onClick={() => api.openDownloadsDir().catch(() => notify(tr("That folder doesn't exist yet")))}>{tr("Open folder")}</button>}</div>
        <div className="setrow col"><b>{tr("When a file is already saved")}</b>
          <Choices items={MODES} value={mode} set={setMode} /></div>
        <div className="setrow col desk"><b>{tr("Middle-click a file")}</b>
          <Choices items={MIDDLE_DOWNLOAD} value={middleDownload} set={setMiddleDownload} /></div>
      </section>
      <section className="sec">
        <div className="sechead static"><span>{tr("Saved files")}</span><span className="muted">{files ? `${plural(files.length)} · ${size(sum(files))}` : ""}</span></div>
        <div className="setrow col"><b>{tr("Sort by")}</b>
          <Choices items={SORTS} value={sort} set={changeSort} /></div>
        {files && !files.length && <div className="setrow muted">{tr("Nothing downloaded yet.")}</div>}
        {groups.map(([course, list]) => (
          <div key={course} className="coursegroup">
            <div className="setrow"><div className="grow"><b>{course}</b><small>{plural(list.length)} · {size(sum(list))}</small></div>
              <button className="btn danger" onClick={() => ask("c:" + course, () => del(list.map((f) => f.path)))}>{confirm === "c:" + course ? tr("Click to confirm") : tr("Clear course")}</button></div>
            {list.map((f) => (
              <div className="setrow file" key={f.path} {...dragOut(f.name, async () => f.path)}>
                <div className="grow">{f.name}<small>{size(f.size)} · {new Date(f.at * 1000).toLocaleDateString(locale)}</small></div>
                <button className="icon desk" title={tr("Show in folder")} onClick={() => api.revealFile(f.path).catch(() => notify(tr("That file is no longer there")))}><Icon n="folder" /></button>
                <button className="icon" title={tr("Open")} onClick={() => api.openLocal(f.path).catch((e) => notify(why(e)))}><Icon n="file" /></button>
                <button className="icon" title={tr("Delete")} onClick={() => del([f.path])}><Icon n="trash" /></button>
              </div>))}
          </div>))}
        {!!files?.length && <div className="setrow"><div className="grow muted"><span className="desk">{tr("Drag a file onto another app or folder to copy it there.")} </span>{tr("Only files Zenith downloaded are listed or removed; anything else in your folder is never touched. Files saved by older versions aren't tracked.")}</div>
          <button className="btn danger" onClick={() => ask("all", () => del())}>{confirm === "all" ? tr("Click to confirm") : tr("Delete all downloads")}</button></div>}
      </section>
      </>)}
      {tab === "permissions" && (
      <section className="sec">
        <div className="sechead static">{tr("Permissions")}</div>
        <div className="setrow"><div className="grow muted">{tr("Android keeps these switches in its own settings, so Zenith can only open them for you. The status here updates when you come back.")}</div></div>
        <PermRow title={INSTALL_PERM[0]} desc={INSTALL_PERM[1]} ok={perm === true} grant={() => api.grantInstallPermission().catch((e) => notify(why(e)))} />
      </section>)}
      {tab === "about" && <About />}
    </div>);
}

// first-launch setup: look + accessibility, shown once. Signing in to the university happens afterwards, on the normal login screen.
const seenSetup = () => localStorage.getItem("onboarded") === "1" || ["theme", "contrast", "dlMode", "dlDir"].some((k) => localStorage.getItem(k) !== null);

function Setup({ theme, setTheme, contrast, setContrast, accent, setAccent, onDone }: { theme: Theme; setTheme: (t: Theme) => void; contrast: Contrast; setContrast: (c: Contrast) => void; accent: string; setAccent: (a: string) => void; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const perm = useInstallPerm(); const last = perm === null ? 2 : 3;   // the permission step exists on Android only
  return (
    <div className="setup">
      <button className="ghost skip" onClick={onDone}>{tr("Skip")}</button>
      <div className="setupcard">
        {step === 0 && (<>
          <h1>{tr("Welcome to Zenith")}</h1>
          <p className="muted">{tr("Your courses and materials, always at hand. Let's set it up the way you like it. It takes a few seconds.")}</p>
        </>)}
        {step === 1 && (<>
          <h1>{tr("Choose your look")}</h1>
          <p className="muted">{tr("Pick how Zenith should appear, and the colour it uses for highlights. The whole window updates as you choose.")}</p>
          <div className="looks">{THEMES.map(([k, t, d]) => (
            <button key={k} aria-pressed={theme === k} className={theme === k ? "look on" : "look"} onClick={() => setTheme(k)}>
              <span className="skies">{(k === "system" ? ["light", "dark"] as const : [k]).map((m) => <Sky key={m} p={palettes(m)[0].p} />)}</span>
              <b>{t}</b><small>{d}</small>
            </button>))}</div>
          <div className="accrow col"><b>{tr("Accent colour")}</b>
            <Swatches accent={accent} setAccent={setAccent} /></div>
        </>)}
        {step === 2 && (<>
          <h1>{tr("Make it comfortable")}</h1>
          <p className="muted">{tr("Turn on anything that helps you read and navigate more easily.")}</p>
          <div className="accrow col"><div><b>{tr("High contrast")}</b><small>{tr("Stronger text and borders, plain colours and clear focus outlines")}</small></div>
          <Choices items={CONTRASTS} value={contrast} set={setContrast} /></div>
          <p className="muted small2">{tr("You can change all of this later in Settings, where there are more palettes too.")}</p>
        </>)}
        {step === 3 && (<>
          <h1>{tr("Allow updates")}</h1>
          <p className="muted">{tr("Android asks before an app may install another one. Allow it now, so a Zenith update never stops with an error later.")}</p>
          <section className="sec"><PermRow title={INSTALL_PERM[0]} desc={INSTALL_PERM[1]} ok={perm === true} grant={() => api.grantInstallPermission().catch(() => {})} /></section>
          <p className="muted small2">{tr("You can also do this later in Settings → Permissions.")}</p>
        </>)}
        <div className="setupnav">
          {step > 0 ? <button className="btn" onClick={() => setStep(step - 1)}>{tr("Back")}</button> : <span />}
          <div className="pager">{Array.from({ length: last + 1 }, (_, i) => <i key={i} className={i === step ? "on" : ""} />)}</div>
          <button className="primary" onClick={() => (step < last ? setStep(step + 1) : onDone())}>{step === 0 ? tr("Get started") : step < last ? tr("Next") : tr("Continue to login")}</button>
        </div>
      </div>
    </div>);
}

type Due = api.UpcomingAssign & { submitted: boolean | null };
type Overlay = { kind: "html" | "forum" | "assign" | "chat" | "conv"; title: string; url?: string; id?: number; assign?: api.Assign; course?: string; group?: number; cmid?: number; courseId?: number; conv?: api.Conversation };
type View = { token: string; stack: api.Course[]; overlay: Overlay | null; settingsOpen: boolean; explore: boolean; messagesOpen: boolean };

// Windows and X11 show a per-window icon; Wayland and macOS ignore it, so the error is dropped.
async function tintWindowIcon(fill: string) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d")!, s = (p: string) => new Path2D(p);
  x.scale(0.25, 0.25);   // the same geometry as the 1024px src-tauri/icons/icon.svg
  x.fillStyle = fill;
  x.fill(s("M264 64H760A200 200 0 0 1 960 264V760A200 200 0 0 1 760 960H264A200 200 0 0 1 64 760V264A200 200 0 0 1 264 64Z"));
  x.lineWidth = 46; x.lineCap = "round";
  x.strokeStyle = mix(fill, "#ffffff", 0.45); x.stroke(s("M512 366A252 252 0 0 1 764 618")); x.stroke(s("M212 726H812"));
  x.strokeStyle = x.fillStyle = "#ffffff"; x.stroke(s("M260 618A252 252 0 0 1 512 366"));
  x.beginPath(); x.arc(512, 366, 70, 0, Math.PI * 2); x.fill();
  const rgba = new Uint8Array(x.getImageData(0, 0, 256, 256).data);
  const img = await Image.new(rgba, 256, 256);
  await getCurrentWindow().setIcon(img);
  await img.close();
}

export default function App() {
  const [session, setSession] = useState<api.Session | null | undefined>(undefined);
  const [info, setInfo] = useState<api.Info | null>(null); const [courses, setCourses] = useState<api.Course[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(() => { const s = sessionStorage.getItem("settings"); sessionStorage.removeItem("settings"); return !!s; });   // a language change reloads the page and comes back here
  const [dlMode, setDlMode] = useState<api.DlMode>((localStorage.getItem("dlMode") as api.DlMode) || "updated");
  const changeMode = (m: api.DlMode) => { localStorage.setItem("dlMode", m); setDlMode(m); };
  const [assignPages, setAssignPages] = useState(localStorage.getItem("assignPages") !== "off");
  const changeAssignPages = (v: boolean) => { localStorage.setItem("assignPages", v ? "on" : "off"); setAssignPages(v); };
  const [internalLinks, setInternalLinks] = useState(localStorage.getItem("internalLinks") !== "off");
  const changeInternalLinks = (v: boolean) => { localStorage.setItem("internalLinks", v ? "on" : "off"); setInternalLinks(v); };
  const [middleDownload, setMiddleDownload] = useState(localStorage.getItem("middleDownload") !== "off");
  const changeMiddleDownload = (v: boolean) => { localStorage.setItem("middleDownload", v ? "on" : "off"); setMiddleDownload(v); };
  const [theme, setThemeState] = useState<Theme>((localStorage.getItem("theme") as Theme) || "system");
  const [contrast, setContrastState] = useState<Contrast>(() => { const v = localStorage.getItem("contrast"); return v === "on" || v === "high" ? "on" : v === "off" ? "off" : "system"; });   // System by default
  const setTheme = (t: Theme) => { localStorage.setItem("theme", t); setThemeState(t); };
  const [accent, setAccentState] = useState(() => { const v = localStorage.getItem("accent") ?? ""; return ACCENTS.some(([c]) => c === v) ? v : ""; });
  const setAccent = (a: string) => { localStorage.setItem("accent", a); setAccentState(a); };
  const setContrast = (c: Contrast) => { localStorage.setItem("contrast", c); setContrastState(c); };
  const [setup, setSetup] = useState(!seenSetup());
  useEffect(() => { if (session && setup) { localStorage.setItem("onboarded", "1"); setSetup(false); } }, [session]);   // existing users never see it
  const finishSetup = () => { localStorage.setItem("onboarded", "1"); setSetup(false); };
  const [paint, setPaint] = useState(0); const repaint = () => setPaint((n) => n + 1);   // bumped when the chosen or saved palettes change
  const pickPalette = (mode: Mode, id: string) => { localStorage.setItem("palette:" + mode, id); setAccent(""); if (theme !== "system") setTheme(mode); repaint(); };
  useLayoutEffect(() => {
    const f = () => { const { c0 } = applyLook(); if (!api.isMobile()) tintWindowIcon(c0).catch(() => {}); };
    f(); DARK.addEventListener("change", f); MORE.addEventListener("change", f);
    return () => { DARK.removeEventListener("change", f); MORE.removeEventListener("change", f); };
  }, [theme, contrast, accent, paint]);
  const [explore, setExplore] = useState(false); const [enrolledIds, setEnrolledIds] = useState<Set<number>>(new Set());
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [stack, setStack, back, clear] = useCourseStack<api.Course>(); const [q, setQ] = useState("");
  const open_ = stack[stack.length - 1] ?? null;
  const [dir, setDir] = useState<string | null>(null); const [toast, setToast] = useState("");
  useEffect(() => { api.downloadDir().then(setDir).catch(() => {}); }, []);
  const [note, setNote] = useState(() => { const n = sessionStorage.getItem("note") ?? ""; sessionStorage.removeItem("note"); return n; });   // auto-login warnings must survive the app being backgrounded for the browser
  const [offline, setOffline] = useState(api.isOffline());
  const offlineRef = useRef(offline); offlineRef.current = offline;
  const [tick, setTick] = useState(0);   // bumped when the connection comes back, to reload what was served from the cache
  const [dl, setDl] = useState<Dl | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const viewKey = useRef(""); const restoringView = useRef(false);
  const hidx = useRef(0), hmax = useRef(0);   // current entry and the furthest one, to tell if back/forward exists
  const natural = useRef(false); const hintRef = useRef<HTMLDivElement>(null);
  useEffect(() => { api.naturalScroll().then((v) => { natural.current = v; }).catch(() => {}); }, []);
  // Browser history is the screen history: back/forward (buttons, Alt+Arrow, Android back) move through it.
  useLayoutEffect(() => {
    if (!session) return;
    const view: View = { token: session.token, stack, overlay, settingsOpen, explore, messagesOpen };
    const key = JSON.stringify(view);
    if (restoringView.current) { restoringView.current = false; viewKey.current = key; return; }
    if (!viewKey.current) { history.replaceState({ view, i: 0 }, ""); hidx.current = 0; hmax.current = 0; viewKey.current = key; return; }
    if (key === viewKey.current) return;
    hidx.current++; hmax.current = hidx.current;   // a push drops any forward entries
    history.pushState({ view, i: hidx.current }, "");
    viewKey.current = key;
  }, [session, stack, overlay, settingsOpen, explore, messagesOpen]);
  useEffect(() => {
    const f = (e: PopStateEvent) => {
      const v = e.state?.view as View | undefined;
      // Entries from a previous login must not bring another account's courses back.
      if (!v || !session || v.token !== session.token) return;
      hidx.current = e.state?.i ?? 0;
      restoringView.current = true;
      setStack(v.stack); setOverlay(v.overlay); setSettingsOpen(v.settingsOpen); setExplore(v.explore); setMessagesOpen(!!v.messagesOpen);
    };
    window.addEventListener("popstate", f);
    return () => window.removeEventListener("popstate", f);
  }, [session]);
  useEffect(() => {
    if (api.isMobile()) return;   // Alt+Arrow is a desktop shortcut
    const f = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]")) return;
      const dir = navKey(e);
      if (!dir) return;
      e.preventDefault();
      if (dir < 0) history.back(); else history.forward();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  // The WebView has no native swipe gesture (wry disables it), so accumulate the wheel deltas of one gesture.
  useEffect(() => {
    if (api.isMobile()) return;
    let acc = 0, last = 0, lock = 0, release = 0;
    const draw = (dir: number, p: number) => {
      const el = hintRef.current, b = el?.firstElementChild as HTMLElement | null;
      if (!el || !b) return;
      el.dataset.dir = String(dir); el.classList.add("on");
      b.style.setProperty("--tx", `${dir * (1 - p) * 36}px`);   // mostly off the edge, sliding in
      b.style.setProperty("--sc", String(0.8 + p * 0.2));
      b.style.setProperty("--o", String(0.3 + p * 0.7));
    };
    const hide = () => hintRef.current?.classList.remove("on");
    const can = (dir: number) => (dir < 0 ? hidx.current > 0 : hidx.current < hmax.current);
    // shortcut: a 130 ms silence stands in for "fingers lifted" because wheel events carry no gesture end;
    // upgrade to a native gesture once the WebView exposes one.
    const finish = () => {
      const dir = swipeDir(acc, natural.current);
      acc = 0;
      if (!dir || !can(dir)) return hide();
      lock = performance.now() + 150;
      draw(dir, 1); window.setTimeout(hide, 160);
      if (dir < 0) history.back(); else history.forward();
    };
    const f = (e: WheelEvent) => {
      if (e.ctrlKey) return;   // pinch zoom
      // momentum left over from the gesture that just navigated must not start another one
      if (e.timeStamp < lock) { lock = e.timeStamp + 150; return; }
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerWidth : 1;   // lines / pages -> pixels
      const dx = e.deltaX * k, dy = e.deltaY * k;
      if (Math.abs(dx) <= Math.abs(dy)) return;
      // a genuinely sideways-scrollable element keeps its scroll
      for (let el = e.target instanceof Element ? e.target : null; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if ((s.overflowX === "auto" || s.overflowX === "scroll") && el.scrollWidth > el.clientWidth) return;
      }
      if (e.timeStamp - last > 150) acc = 0;   // a pause starts a new gesture
      last = e.timeStamp;
      if (Math.sign(acc) !== Math.sign(dx)) acc = 0;
      acc += dx;
      const way = Math.sign(acc) * (natural.current ? -1 : 1);   // -1 back, +1 forward
      if (can(way)) draw(way, Math.min(Math.abs(acc) / 120, 1)); else hide();
      clearTimeout(release);
      release = window.setTimeout(finish, 130);
    };
    window.addEventListener("wheel", f, { passive: true });
    return () => window.removeEventListener("wheel", f);
  }, []);
  const toastTimer = useRef(0);
  const notify = useCallback((m: string) => { setToast(m); clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(""), 3500); }, []);
  useEffect(() => { dragNote = notify; }, [notify]);
  useEffect(() => {
    // the WebView's own online flag can stay stale on Android, so poll the site as well (and on focus / network events)
    let live = true;
    const check = () => api.reachable().then((ok) => { if (!live) return; if (ok && offlineRef.current) setTick((n) => n + 1); setOffline(!ok); }).catch(() => {});
    const off = () => setOffline(true);
    api.setNetHandler(() => setOffline(true));
    check(); const t = setInterval(() => { if (offlineRef.current) check(); }, 10000);   // only ask the site while offline: a failing call, a focus or a network event notices a drop
    window.addEventListener("online", check); window.addEventListener("offline", off); window.addEventListener("focus", check);
    return () => { live = false; clearInterval(t); window.removeEventListener("online", check); window.removeEventListener("offline", off); window.removeEventListener("focus", check); };
  }, []);
  useEffect(() => { const un = listen<{ id: string; done: number; total: number | null }>("download-progress", (e) => setDl((cur) => (cur && cur.id === e.payload.id ? { ...cur, done: e.payload.done, total: e.payload.total } : cur))); return () => { un.then((f) => f()); }; }, []);
  const [adding, setAdding] = useState(false);
  const refresh = () => api.getSession().then((s) => { if (s) scopeCache(s.id); setSession(s); });
  // Here and not in Login: the browser can finish after the login screen was cancelled, and the new account is active by then.
  useEffect(() => { const un = listen("sso-complete", () => location.reload()); return () => { un.then((f) => f()); }; }, []);
  useEffect(() => { refresh(); }, []);
  useEffect(() => { api.setNoteHandler((m) => setNote(why(m))); }, []);
  useEffect(() => { if (session && info) api.enrolledCourses(info.userid).then((l) => setEnrolledIds(new Set(l.map((c) => c.id)))).catch(() => {}); }, [session, info]);
  const [due, setDue] = useState<Due[]>([]);
  const [dueTick, setDueTick] = useState(0);
  useEffect(() => {
    if (!session || !info) { setDue([]); return; }
    const key = "upcoming:" + info.userid, cached = cacheGet<Due[]>(key);
    if (api.isOffline() && cached) { setDue(cached); return; }
    if (!enrolledIds.size) { setDue(cached ?? []); return; }
    let live = true;
    api.assignmentsForCourses([...enrolledIds])
      .then(async (list) => {
        const next = list.filter((a) => a.duedate * 1000 > Date.now()).sort((a, b) => a.duedate - b.duedate).slice(0, 5);
        const withStatus = await Promise.all(next.map(async (a) => {
          try { return { ...a, submitted: (await api.assignStatus(a.id)).submission === "submitted" }; }
          catch { return { ...a, submitted: null }; }
        }));
        if (!live) return;
        setDue(withStatus); cacheSet(key, withStatus);
      })
      .catch(() => { if (cached) setDue(cached); });
    return () => { live = false; };
  }, [session, info, enrolledIds, dueTick]);
  const [update, setUpdate] = useState<api.UpdateInfo | null>(null);
  const [updatePhase, setUpdatePhase] = useState<"idle" | "checking" | "available" | "downloading" | "ready" | "installing" | "error">("idle");
  const [updateProgress, setUpdateProgress] = useState<api.UpdateProgress | null>(null);
  const [updatePath, setUpdatePath] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState("");
  const updateBusy = useRef(false);
  const phaseRef = useRef(updatePhase); phaseRef.current = updatePhase;   // the 6-hour timer would otherwise see the phase from when it started
  const [updateMode, setUpdateModeState] = useState<api.UpdateMode>(() => { const v = localStorage.getItem("updateMode"); return v === "auto" || v === "manual" ? v : "ask"; });
  const setUpdateMode = (m: api.UpdateMode) => { localStorage.setItem("updateMode", m); setUpdateModeState(m); };
  const [canSelfUpdate, setCanSelfUpdate] = useState(true);
  useEffect(() => { api.canSelfUpdate().then(setCanSelfUpdate).catch(() => setCanSelfUpdate(false)); }, []);
  const canInstall = (u: api.UpdateInfo) => canSelfUpdate && (!api.isMobile() || !!u.apkUrl);
  async function download() {
    setUpdatePhase("downloading"); setUpdateProgress({ done: 0, total: null }); setUpdateError(""); setUpdatePath(null);
    try {
      setUpdatePath(await api.downloadUpdate(setUpdateProgress));
      setUpdatePhase("ready");
    } catch (e) {
      setUpdateError(why(e));
      setUpdatePhase("error");
    }
  }
  async function checkForUpdate(manual: boolean) {
    if (updateBusy.current || phaseRef.current === "downloading" || phaseRef.current === "installing" || (!manual && phaseRef.current === "ready")) return;
    updateBusy.current = true;
    setUpdate(null); setUpdatePhase("checking"); setUpdateError("");
    try {
      const u = await api.checkUpdate();
      if (!u) { setUpdatePhase("idle"); if (manual) notify(tr("Zenith is up to date.")); return; }
      if (!manual && localStorage.getItem("skipVersion") === u.version) { setUpdatePhase("idle"); return; }
      setUpdate(u); setUpdatePhase("available");
      if (updateMode === "auto" && canInstall(u)) void download();
    } catch (e) {
      setUpdatePhase("idle");
      if (manual) notify(tr("Couldn't check for updates: {0}", why(e)));
    } finally {
      updateBusy.current = false;
    }
  }
  async function install() {
    if (!update) return;
    setUpdatePhase("installing"); setUpdateError("");
    try {
      await api.installUpdate(updatePath);
      if (api.isMobile()) { notify(tr("Finish installing in the Android dialog.")); setUpdatePhase("idle"); }
    } catch (e) {
      setUpdateError(why(e));
      setUpdatePhase("error");
    }
  }
  useEffect(() => {
    if (updateMode === "manual") return;
    void checkForUpdate(false);
    const t = setInterval(() => void checkForUpdate(false), 6 * 3600 * 1000);
    return () => clearInterval(t);
  }, [updateMode, canSelfUpdate]);
  const signOut = () => void api.logout(session!.id, cacheClear);
  const expired = () => { sessionStorage.setItem("note", tr("Your login for {0} has expired. Add that account again to use it.", host(session!.site))); signOut(); };
  const [filter, setFilter] = useState<api.Filter>("all"); const [menu, setMenu] = useState<number | null>(null); const [loading, setLoading] = useState(false);
  const loadSeq = useRef(0);
  const load = useCallback((f: api.Filter) => {
    const seq = ++loadSeq.current, stale = () => seq !== loadSeq.current;   // a slower earlier answer must not replace a newer filter's
    setLoading(true);
    const cached = cacheGet<api.Course[]>("courses:" + f);
    if (api.isOffline() && cached) { setCourses(cached); setLoading(false); return Promise.resolve(); }
    return api.listCourses(f)
      .then((cs) => { if (stale()) return; setCourses(cs); cacheSet("courses:" + f, cs); setOffline(false); })
      .catch((e) => {
        if (stale()) return;
        if (authError(e)) expired();
        else if (cached) { setCourses(cached); setOffline(true); }
        else notify(tr("Couldn't load courses: {0}", why(e)));
      })
      .finally(() => { if (!stale()) setLoading(false); });
  }, [notify, session]);
  useEffect(() => { if (session) load(filter); }, [session, filter, tick]);
  useEffect(() => {
    if (!session) return;
    const cached = cacheGet<api.Info>("info");
    if (api.isOffline() && cached) { setInfo(cached); return; }
    api.siteInfo().then((i) => { setInfo(i); cacheSet("info", i); })
      .catch((e) => {
        if (authError(e)) expired();
        else { setOffline(true); if (cached) setInfo(cached); }
      });
  }, [session]);
  const act = async (c: api.Course, what: "fav" | "hide") => {
    setMenu(null);
    try {
      if (what === "fav") await api.setFavourite(c.id, !c.isfavourite);
      else await api.setHidden(info!.userid, c.id, filter !== "hidden" && !c.hidden);
      await load(filter);
    } catch (e) { notify(tr("Couldn't update course: {0}", why(e))); }
  };
  const openCourseById = async (id: number) => {
    if (open_?.id === id) return;
    try {
      const c = courses.find((x) => x.id === id) ?? (await api.courseById(id));
      if (!c) throw new Error("not found");
      setStack((st) => [...st, c]);
    } catch { api.openWeb(`${session!.site}/course/view.php?id=${id}`); }
  };
  // Downloads a file from an assignment page; the course view keeps its own copy for its saved-file menu.
  const openAttachment = async (f: api.FileItem, course: string, group: number, open = true): Promise<string | undefined> => {
    const id = Date.now() + "-" + Math.random().toString(36).slice(2);
    setDl({ id, name: f.filename, done: 0, total: null });
    try {
      const r = await api.download(id, f.fileurl, dir ?? "", `${course}/${group}`, f.filename, dlMode, f.timemodified, false, open);
      if (open) notify(tr(r.reused ? "Opened saved copy of {0}" : "Downloaded {0}", f.filename));
      return r.path;
    } catch (e) { notify(tr("Download failed: {0}", api.isOffline() ? tr("you're offline.") : why(e))); }
    finally { setTimeout(() => setDl((d) => (d?.id === id ? null : d)), 400); }
  };
  const openModuleLink = async (t: ModLink, fallback: string) => {
    try {
      const m = await api.courseModule(t.id);
      if (t.kind === "forum" && m.modname === "forum") { setOverlay({ kind: "forum", title: m.name, id: m.instance }); return; }
      if (t.kind === "chat" && m.modname === "chat") { setOverlay({ kind: "chat", title: m.name, id: m.instance, cmid: m.id, courseId: m.course }); return; }
      if (t.kind === "assign" && m.modname === "assign") {
        if (!assignPages) { setOverlay(null); await openCourseById(m.course); return; }
        const a = (await api.courseAssignments(m.course)).find((x) => x.cmid === m.id);
        if (a) {
          const c = await api.courseById(m.course).catch(() => null);
          setOverlay({ kind: "assign", title: a.name, assign: a, course: c?.shortname || c?.fullname || String(m.course), group: m.id });
          return;
        }
      }
    } catch { /* fall through to the browser */ }
    api.openWeb(fallback);
  };
  // same-site course/forum/assignment links open in the app; everything else in the system browser
  const handleLink = (href: string) => {
    if (!session) return;
    let u: URL; try { u = new URL(href, session.site + "/"); } catch { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    if (internalLinks && isHtmlUrl(u) && sameOrigin(session.site, u.toString())) {
      const name = u.pathname.split("/").pop() || tr("Page");
      setOverlay({ kind: "html", title: name, url: webserviceUrl(u) });
      return;
    }
    const t = internalLinks ? moodleLink(u, session.site) : null;
    if (!t) { api.openWeb(u.toString()); return; }
    if (t.kind === "course") { setOverlay(null); openCourseById(t.id); }
    else if (t.kind === "forum" && t.instance) setOverlay({ kind: "forum", title: tr("Forum"), id: t.id });
    else void openModuleLink(t, u.toString());
  };
  const pick = async () => { const p = await api.pickDownloadDir().catch(() => { notify(tr("Couldn't choose a folder")); return null; }); if (p) { setDir(p); return p; } return null; };
  const resetDir = () => { api.resetDownloadDir().catch(() => {}); setDir(null); };

  // Refresh: every page under <main> starts over (its key changes), the course list and the due list are fetched again
  const [rk, setRk] = useState(0); const [spin, setSpin] = useState(false);
  const doRefresh = () => { setRk((n) => n + 1); setTick((n) => n + 1); setDueTick((n) => n + 1); setSpin(true); setTimeout(() => setSpin(false), 700); };
  const refreshRef = useRef(doRefresh); refreshRef.current = doRefresh;
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) { e.preventDefault(); refreshRef.current(); } };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, []);
  if (session === undefined) return null;
  if (!session) return setup
    ? <Setup theme={theme} setTheme={setTheme} contrast={contrast} setContrast={setContrast} accent={accent} setAccent={setAccent} onDone={finishSetup} />
    : <Login onDone={() => location.reload()} />;
  if (adding) return <Login onDone={() => location.reload()} onCancel={() => setAdding(false)} />;
  const name = info?.fullname ?? accountName(session.id);
  const refreshBtn = <button className={spin ? "icon spin" : "icon"} title={tr("Refresh (F5)")} aria-label={tr("Refresh")} onClick={doRefresh}><Icon n="refresh" /></button>;
  const shown = courses.filter((c) => c.fullname.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="app">
      <aside>
        <div className="brand"><Arc w={32} />Zenith</div>
        <nav>
          <button className={!explore && !settingsOpen && !messagesOpen ? "on" : ""} onClick={() => { setExplore(false); setSettingsOpen(false); setMessagesOpen(false); setOverlay(null); clear(); }}><Icon n="notes" />{tr("My courses")}</button>
          <button className={messagesOpen ? "on" : ""} onClick={() => { setMessagesOpen(true); setExplore(false); setSettingsOpen(false); setOverlay(null); clear(); }}><Icon n="chat" />{tr("Messages")}</button>
          <button className={explore ? "on" : ""} onClick={() => { setExplore(true); setSettingsOpen(false); setMessagesOpen(false); setOverlay(null); clear(); }}><Icon n="search" />{tr("Explore")}</button>
          <button className={settingsOpen ? "on" : ""} onClick={() => { setSettingsOpen(true); setExplore(false); setMessagesOpen(false); setOverlay(null); clear(); }}><Icon n="sliders" />{tr("Settings")}</button>
        </nav>
        <div className="grow" />
        <div className="user"><button className="account" title={tr("Switch account")} popoverTarget="accounts"><span className="avatar">{initials(name ?? "?")}</span><span className="grow"><b>{name}</b><small>{host(session.site).replace(/\./g, ".\u200b")}</small></span></button>
          <button className="icon" title={tr("Sign out")} onClick={signOut}><Icon n="out" /></button></div>
        <div id="accounts" popover="auto" className="menu"><AccountList session={session} onAdd={() => setAdding(true)} /></div>
      </aside>
      <main key={rk}>
        {note && <div className="offline" role="alert"><Icon n="lock" s={16} /><span className="grow">{note}</span><button className="icon" title={tr("Dismiss")} onClick={() => setNote("")}><Icon n="x" s={16} /></button></div>}
        {offline && <div className="offline" role="status"><Icon n="wifi" s={16} /><span>{tr("You're offline. Showing courses and files already saved on this device.")}</span></div>}
        {overlay ? (
          overlay.kind === "conv"
            ? <ConversationView key={overlay.conv!.id} c={overlay.conv!} me={info?.userid ?? 0} site={session.site} token={session.token} onLink={handleLink} onBack={back} />
            : overlay.kind === "forum"
            ? <ForumPage title={overlay.title} id={overlay.id!} site={session.site} token={session.token} onLink={handleLink} onClose={back} />
            : overlay.kind === "chat"
            ? <ChatPage key={overlay.id} title={overlay.title} id={overlay.id!} cmid={overlay.cmid!} courseId={overlay.courseId!} me={info?.userid ?? 0} site={session.site} token={session.token} onLink={handleLink} onClose={back} />
            : overlay.kind === "assign"
            ? <AssignRow key={overlay.assign!.id} page a={overlay.assign!} site={session.site} token={session.token} onLink={handleLink} getFile={(f, open) => openAttachment(f, overlay.course!, overlay.group!, open)} onSubmitted={() => setDueTick((n) => n + 1)} onClose={back} />
            : <HtmlPage title={overlay.title} url={overlay.url!} site={session.site} token={session.token} onLink={handleLink} onClose={back} />
        ) : open_ ? (<>
          <div className="bar"><button className="icon" onClick={back}><Icon n="back" /></button><h1>{open_.fullname}</h1>{refreshBtn}</div>
          <div className="banner" style={{ background: tone(open_.id) }}><span className="grow">{open_.shortname}{open_.progress != null && <small>{tr("{0}% complete", Math.round(open_.progress))}</small>}</span>{open_.progress != null && <Arc at={open_.progress / 100} w={128} />}</div>
          <CourseView key={open_.id} dlMode={dlMode} c={open_} site={session.site} token={session.token} dir={dir} notify={notify} onLink={handleLink}
            onHtml={(title, url) => setOverlay({ kind: "html", title, url })} onForum={(title, id) => setOverlay({ kind: "forum", title, id })} setDl={setDl} onSubmitted={() => setDueTick((n) => n + 1)}
            onChat={(title, id, cmid, courseId) => setOverlay({ kind: "chat", title, id, cmid, courseId })}
            assignPages={assignPages} onAssign={(a, course, group) => setOverlay({ kind: "assign", title: a.name, assign: a, course, group })} middleDownload={middleDownload} />
        </>) : messagesOpen ? (
          <MessagesPage me={info?.userid ?? 0} site={session.site}
            onOpen={(c) => setOverlay({ kind: "conv", title: api.convName(c, info?.userid ?? 0), conv: c })} />
        ) : explore ? (
          <Explore site={session.site} token={session.token} enrolled={enrolledIds} notify={notify} onLink={handleLink}
            onJoined={(c) => { setExplore(false); setStack([c]); setEnrolledIds((s) => new Set(s).add(c.id)); load(filter); }} />
        ) : settingsOpen ? (
          <Settings accounts={<AccountList session={session} onAdd={() => setAdding(true)} />} signOut={signOut} dir={dir} pick={pick} reset={resetDir} mode={dlMode} setMode={changeMode} notify={notify} theme={theme} setTheme={setTheme} contrast={contrast} setContrast={setContrast}
            updateMode={updateMode} setUpdateMode={setUpdateMode} checkNow={() => void checkForUpdate(true)} checking={updatePhase === "checking"} canUpdate={canSelfUpdate} accent={accent} setAccent={setAccent}
            assignPages={assignPages} setAssignPages={changeAssignPages} internalLinks={internalLinks} setInternalLinks={changeInternalLinks}
            middleDownload={middleDownload} setMiddleDownload={changeMiddleDownload} pickPalette={pickPalette} repaint={repaint} />
        ) : (<>
          <div className="bar"><h1>{tr("My courses")}</h1>{refreshBtn}<input className="search" placeholder={tr("Search courses…")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!!due.length && <section className="duecard" aria-label={tr("Upcoming assignments")}>
            <div className="duehead"><b>{tr("Due soon")}</b><small>{tr("{0} upcoming", due.length)}</small></div>
            {due.map((a) => <button className="due" key={a.id} onClick={() => assignPages ? setOverlay({ kind: "assign", title: a.name, assign: a, course: a.courseShort, group: a.cmid }) : openCourseById(a.courseId)}>
              <span className="grow"><b>{a.name}</b><small>{[a.courseShort, when(a.duedate)].filter(Boolean).join(" · ")}</small></span>
              <span className={a.submitted === true ? "chip" : a.submitted === false ? "chip warn" : "chip off"}>{a.submitted === true ? tr("Submitted") : a.submitted === false ? tr("Not submitted") : tr("Status unavailable")}</span>
            </button>)}
          </section>}
          <div className="tabs">{FILTERS.map(([k, l]) => <button key={k} className={filter === k ? "tab on" : "tab"} onClick={() => setFilter(k)}>{l}</button>)}</div>
          {loading ? <p className="muted pad">{tr("Loading…")}</p> : (
            <div className="grid" onClick={() => setMenu(null)}>{shown.map((c) => {
              const img = realImage(c.courseimage, session.site, session.token); const hid = filter === "hidden" || c.hidden;
              return (
                <div className={menu === c.id ? "course open" : "course"} role="button" key={c.id} onClick={() => setStack([c])}>
                  <div className="cover" style={{ background: tone(c.id) }}>
                    <span>{initials(c.fullname)}</span>
                    {img && <img src={img} onError={(e) => (e.currentTarget.style.display = "none")} />}
                  </div>
                  {c.isfavourite && <span className="fav"><Icon n="star" s={15} /></span>}
                  <button className={menu === c.id ? "dots on" : "dots"} title={tr("Options")} onClick={(e) => { e.stopPropagation(); setMenu(menu === c.id ? null : c.id); }}><Icon n="dots" /></button>
                  {menu === c.id && (
                    <div className="menu" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => act(c, "fav")}><Icon n="star" s={16} />{c.isfavourite ? tr("Remove from favourites") : tr("Add to favourites")}</button>
                      <button onClick={() => act(c, "hide")}><Icon n={hid ? "eye" : "eyeoff"} s={16} />{hid ? tr("Show in course list") : tr("Hide from view")}</button>
                      <button onClick={() => { setMenu(null); api.openWeb(`${session.site}/course/view.php?id=${c.id}`); }}><Icon n="ext" s={16} />{tr("Open in browser")}</button>
                    </div>)}
                  <div className="body"><b>{c.fullname}</b>
                    {c.progress != null && <div className="prog"><Arc at={c.progress / 100} /><small>{tr("{0}% complete", Math.round(c.progress))}</small></div>}</div>
                </div>);
            })}</div>)}
          {!shown.length && !loading && <p className="muted pad">{tr("No courses in this view.")}</p>}
        </>)}
      </main>
      {update && updatePhase !== "checking" && (
        <div className="update">
          <div className="grow">
            <b>{updatePhase === "ready" ? tr("Zenith {0} is ready", update.version) : updatePhase === "downloading" ? tr("Downloading Zenith {0}…", update.version) : updatePhase === "installing" ? tr("Installing update…") : updatePhase === "error" ? tr("Couldn't update automatically") : tr("Zenith {0} is available", update.version)}</b>
            <small className={updatePhase === "error" ? "msg" : ""}>{updatePhase === "error" ? updateError : updatePhase === "downloading" ? (updateProgress?.total ? `${Math.round((updateProgress.done / updateProgress.total) * 100)}%` : size(updateProgress?.done ?? 0)) : updatePhase === "ready" ? tr("Install it now, or later.") : tr("A newer version has been released.")}</small>
            {updatePhase === "downloading" && <div className={updateProgress?.total ? "dlbar" : "dlbar indet"}>{updateProgress?.total ? <i style={{ width: `${Math.min(100, Math.round((updateProgress.done / updateProgress.total) * 100))}%` }} /> : <i />}</div>}
          </div>
          {updatePhase === "available" && (canInstall(update) ? <button className="primary" onClick={() => void download()}>{tr("Download")}</button> : <button className="primary" onClick={() => api.openExternal(update.url)}>{tr("Open release page")}</button>)}
          {updatePhase === "ready" && <button className="primary" onClick={() => void install()}>{tr("Install and restart")}</button>}
          {updatePhase === "error" && <button className="primary" onClick={() => api.openExternal(update.url)}>{tr("Open release page")}</button>}
          {updatePhase === "error" && updatePath && <button className="btn" onClick={() => void install()}>{tr("Try install")}</button>}
          {updatePhase !== "downloading" && updatePhase !== "installing" && <button className="icon" title={updatePhase === "error" ? tr("Later") : tr("Skip this version")} onClick={() => { if (updatePhase !== "error") localStorage.setItem("skipVersion", update.version); setUpdate(null); setUpdatePhase("idle"); }}><Icon n="x" /></button>}
        </div>)}
      {(toast || dl) && <div className="toast">{toast || dl?.name}
        {dl && <div className={dl.total ? "dlbar" : "dlbar indet"}>{dl.total ? <i style={{ width: `${Math.min(100, Math.round((dl.done / dl.total) * 100))}%` }} /> : <i />}</div>}
        {dl && <span className="dltext">{dl.total ? tr("{0} of {1}", size(dl.done), size(dl.total)) : size(dl.done)}</span>}
      </div>}
      <div className="swipehint" ref={hintRef} aria-hidden="true"><span className="bub"><Icon n="back" s={22} /></span></div>
    </div>
  );
}
