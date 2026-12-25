import it, { errors as itErrors } from "./it";

// The English text is the key, so a text without a translation does not compile. English itself needs no table.
type Key = keyof typeof it;
const LANGS: Record<string, { name: string; note: string; texts?: Record<Key, string>; errors?: Record<string, string> }> = {
  en: { name: "English", note: "Always English" },
  it: { name: "Italiano", note: "Sempre in italiano", texts: it, errors: itErrors },
};
export const languages = Object.entries(LANGS).map(([id, l]) => [id, l.name, l.note] as [string, string, string]);

const saved = localStorage.getItem("lang") ?? "", device = navigator.language;
export const langChoice = LANGS[saved] ? saved : "";   // "" follows the device
// What Moodle is asked for. It can be a language Zenith itself doesn't have; a site without it uses its own.
export const moodleLang = langChoice || device.slice(0, 2).toLowerCase();
const lang = LANGS[moodleLang] ? moodleLang : "en";
// Dates keep the device's regional format unless another language was picked.
export const locale = !langChoice || device.toLowerCase().startsWith(langChoice) ? undefined : langChoice;
document.documentElement.lang = lang;
// Texts are read once, when the page loads, so a change starts the page again.
export const setLang = (id: string) => { localStorage.setItem("lang", id); location.reload(); };

const fill = (s: string, args: unknown[]) => s.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)]));
export const tr = (key: Key, ...args: unknown[]) => fill(LANGS[lang].texts?.[key] ?? key, args);
export const count = (n: number, one: Key, many: Key) => (n === 1 ? tr(one) : tr(many, n));

// An error as text. Ours are translated here, because the Rust side only speaks English; Moodle's arrive in moodleLang.
const translate = (m: string, errors: Record<string, string>): string => {
  if (errors[m]) return errors[m];
  for (const k of Object.keys(errors)) if (k.includes("{0}")) {
    const hit = m.match(new RegExp("^" + k.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)") + "$"));
    if (hit) return fill(errors[k], hit.slice(1).map((x) => errors[x] ?? x));
  }
  return m;
};
export const why = (e: unknown) => translate(String(e).replace(/^Error: /, ""), LANGS[lang].errors ?? {});

if (import.meta.env.DEV) {
  const holes = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();
  for (const l of Object.values(LANGS)) for (const [k, v] of Object.entries({ ...l.texts, ...l.errors })) console.assert(holes(k) === holes(v), "a translation lost a placeholder", k);
  console.assert(translate("Can't reach https://a.edu: error sending request", itErrors) === "Impossibile raggiungere https://a.edu: impossibile contattare il server", "nested errors are translated");
  console.assert(translate("Something else", itErrors) === "Something else", "unknown errors stay as they are");
}
