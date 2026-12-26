use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;
#[cfg(target_os = "android")]
use tauri_plugin_android_native::AndroidNativeExt;
#[cfg(target_os = "ios")]
use tauri_plugin_ios_native::IosNativeExt;

const SERVICE: &str = "moodle_mobile_app";
const SCHEME: &str = "zenith";

/// One client for the whole app, so connections are reused instead of a new TLS handshake for every call.
fn http() -> &'static reqwest::Client {
    static C: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("Zenith/0.2")
            .connect_timeout(std::time::Duration::from_secs(15))
            .build()
            .expect("http client")
    })
}

/// reqwest prints the full URL in its errors, and our file URLs carry the login token: never show that part.
fn net_err(e: reqwest::Error) -> String {
    e.without_url().to_string()
}

/// A saved file has no "downloaded from the internet" mark, so only formats the system shows rather than runs are
/// started by a click. Everything else (programs, scripts, macro-enabled Office, svg, ...) is shown in its folder.
const OPENABLE: &[&str] = &[
    // documents
    "pdf", "txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "toml", "log", "tex", "rst", "doc",
    "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "epub",
    // images: svg can carry script, so it is left out on purpose
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "heic", "ico",
    // audio and video
    "mp3", "m4a", "aac", "ogg", "opus", "wav", "flac", "mp4", "m4v", "mkv", "webm", "mov", "avi",
    // archives (opening one runs nothing inside it)
    "zip", "7z", "rar", "tar", "gz", "bz2", "xz", "zst",
    // plain source read in an editor
    "rs", "c", "h", "cc", "cpp", "hpp", "java", "kt", "go", "swift", "ts", "tsx", "jsx", "html", "htm", "css",
];

/// Serialises read-modify-write of downloads.json, so two downloads finishing together keep both entries.
static MANIFEST: Mutex<()> = Mutex::new(());

/// `zenith --fresh` (desktop, for debugging) starts like a first install: the web view's storage (settings, caches), the saved-files
/// list and the downloads live in a temporary folder, and the login only in memory. The real ones are never read or changed, and the
/// folder is deleted when the app closes.
static FRESH: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();
fn fresh_dir() -> Option<&'static std::path::Path> {
    FRESH.get().map(|p| p.as_path())
}

#[derive(Clone, Serialize, Deserialize)]
struct Session {
    site: String,
    token: String,
    #[serde(default)]
    private_token: Option<String>,
}
impl Session {
    /// Names the account in the page (which keeps saved pages per account) without giving the token away.
    fn id(&self) -> String {
        format!("{:x}", md5::compute(format!("{}\n{}", self.site, self.token)))[..12].to_string()
    }
}

/// Every signed-in account, saved together as one secret. `active` is the one in use.
/// shortcut: Windows limits a keychain entry to 2560 bytes, about 6 accounts; past that `secret` falls back to its
/// private file. Give each account its own entry if anyone gets there.
#[derive(Default, Serialize, Deserialize)]
struct Accounts {
    active: usize,
    list: Vec<Session>,
}
impl Accounts {
    fn parse(json: &str) -> Self {
        serde_json::from_str(json)
            // up to 0.2.7 the secret was a single login
            .or_else(|_| serde_json::from_str::<Session>(json).map(|s| Accounts { active: 0, list: vec![s] }))
            .unwrap_or_default()
    }
    fn load(app: &AppHandle) -> Self {
        secret::get(app).map(|j| Self::parse(&j)).unwrap_or_default()
    }
    fn save(&self, app: &AppHandle) {
        if self.list.is_empty() {
            secret::del(app);
        } else if let Ok(json) = serde_json::to_string(self) {
            secret::set(app, &json);
        }
    }
    fn current(&self) -> Option<Session> {
        self.list.get(self.active).or(self.list.first()).cloned()
    }
    /// Adds an account and makes it the active one. Moodle hands the same token out again to the same user.
    fn add(&mut self, mut s: Session) {
        match self.list.iter().position(|x| x.id() == s.id()) {
            Some(i) => {
                s.private_token = s.private_token.or(self.list[i].private_token.take());
                self.list[i] = s;
                self.active = i;
            }
            None => {
                self.list.push(s);
                self.active = self.list.len() - 1;
            }
        }
    }
    fn select(&mut self, id: &str) -> bool {
        let i = self.list.iter().position(|x| x.id() == id);
        self.active = i.unwrap_or(self.active);
        i.is_some()
    }
    /// Removing the active account moves on to the first of the others.
    fn remove(&mut self, id: &str) {
        let current = self.current().map(|s| s.id());
        self.list.retain(|x| x.id() != id);
        self.active = self.list.iter().position(|x| Some(x.id()) == current).unwrap_or(0);
    }
}

#[derive(Default)]
struct AppState {
    /// The active account. Hold this lock while changing the saved accounts, so two changes can't overwrite each other.
    session: Mutex<Option<Session>>,
    /// When each account (by id) last got a browser login key.
    last_autologin: Mutex<HashMap<String, std::time::Instant>>,
    // deep links handled before the page loads cannot reach a listener, so the error waits here for the login screen
    sso_error: Mutex<Option<String>>,
}

/// Where the logins are kept: the OS keychain (Windows, macOS, iOS, Linux), or, when there is no usable
/// keychain backend (a bare Linux desktop with no Secret Service), a private file in the app's config folder.
/// The file is readable by the user alone (0600) but not encrypted; a keychain password would be no better,
/// since the app would have to remember it anyway.
#[cfg(not(target_os = "android"))]
mod secret {
    use tauri::{AppHandle, Manager};
    fn entry() -> Result<keyring::Entry, String> {
        keyring::Entry::new("zenith", "session").map_err(|e| e.to_string())
    }
    fn file(app: &AppHandle) -> Option<std::path::PathBuf> {
        app.path().app_config_dir().ok().map(|d| d.join("session.json"))
    }
    pub fn load_file(p: &std::path::Path) -> Option<String> {
        std::fs::read_to_string(p).ok().filter(|s| !s.is_empty())
    }
    pub fn save_file(p: &std::path::Path, v: &str) -> std::io::Result<()> {
        if let Some(d) = p.parent() {
            std::fs::create_dir_all(d)?;
        }
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            o.mode(0o600); // the token is a credential: keep it out of other users' reach
        }
        use std::io::Write;
        o.open(p)?.write_all(v.as_bytes())
    }
    static MEM: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None); // the login in `--fresh` mode
    pub fn set(app: &AppHandle, v: &str) {
        if super::fresh_dir().is_some() {
            if let Ok(mut m) = MEM.lock() {
                *m = Some(v.to_string());
            }
            return;
        }
        if entry().is_ok_and(|e| e.set_password(v).is_ok()) {
            // a fallback file from when the keychain was unavailable must not survive as a second copy
            if let Some(p) = file(app) {
                let _ = std::fs::remove_file(p);
            }
            return;
        }
        if let Some(p) = file(app) {
            if let Err(e) = save_file(&p, v) {
                eprintln!("could not save the login: {e}");
            }
        }
    }
    pub fn get(app: &AppHandle) -> Option<String> {
        if super::fresh_dir().is_some() {
            return MEM.lock().ok()?.clone();
        }
        // the file only exists because the keychain failed, so it holds the newest login
        file(app).and_then(|p| load_file(&p)).or_else(|| entry().ok()?.get_password().ok())
    }
    pub fn del(app: &AppHandle) {
        if super::fresh_dir().is_some() {
            if let Ok(mut m) = MEM.lock() {
                *m = None;
            }
            return;
        }
        if let Ok(e) = entry() {
            let _ = e.delete_credential();
        }
        if let Some(p) = file(app) {
            let _ = std::fs::remove_file(p);
        }
    }
}

/// Android has no keyring backend: the login is encrypted with a key that stays in the Android Keystore, which is backed
/// by the phone's secure hardware when it has any (see the android-native plugin).
#[cfg(target_os = "android")]
mod secret {
    use tauri::{AppHandle, Manager};
    use tauri_plugin_android_native::AndroidNativeExt;
    pub fn set(app: &AppHandle, v: &str) {
        if let Err(e) = app.android_native().secret_set(v) {
            eprintln!("could not save the login: {e}");
        }
    }
    pub fn get(app: &AppHandle) -> Option<String> {
        // an earlier build kept the login as a plain file: don't leave it lying around
        if let Ok(d) = app.path().app_data_dir() {
            let _ = std::fs::remove_file(d.join("session.json"));
        }
        app.android_native().secret_get()
    }
    pub fn del(app: &AppHandle) {
        app.android_native().secret_delete()
    }
}

fn normalize_site(input: &str) -> String {
    let mut s = input.trim().to_string();
    // the scheme is case-insensitive, and a phone keyboard likes to capitalise the first letter
    match s.find("://").filter(|&i| s[..i].chars().all(|c| c.is_ascii_alphabetic())) {
        Some(i) => {
            let scheme = s[..i].to_ascii_lowercase();
            s.replace_range(..i, &scheme);
        }
        None => s = format!("https://{s}"),
    }
    let start = s.find("://").map(|i| i + 3).unwrap_or(0);
    // cut known Moodle sub-paths, but only on whole path segments (so "/mycampus" is preserved)
    let mut cut_at = s.len();
    for cut in [
        "/login",
        "/my",
        "/course",
        "/index.php",
        "/webservice",
        "/admin",
    ] {
        for (i, _) in s[start..].match_indices(cut) {
            let rest = &s[start + i + cut.len()..];
            if rest.is_empty() || rest.starts_with(['/', '?', '#']) {
                cut_at = cut_at.min(start + i);
                break;
            }
        }
    }
    // a pasted browser address can carry "?lang=it" or "#top"; neither belongs in the base address
    if let Some(i) = s[start..].find(['?', '#']) {
        cut_at = cut_at.min(start + i);
    }
    s.truncate(cut_at);
    s.trim_end_matches('/').to_string()
}

/// A password or token must never travel over plain http, so only https sites are accepted.
fn require_https(site: &str) -> Result<(), String> {
    if site.starts_with("https://") {
        Ok(())
    } else {
        Err("Only https:// sites are supported, so your login is never sent unencrypted.".into())
    }
}

/// Same scheme + host + port as the site. A plain `starts_with` would accept "https://moodle.uni.edu.evil.com".
fn same_origin(site: &str, url: &str) -> bool {
    match (reqwest::Url::parse(site), reqwest::Url::parse(url)) {
        (Ok(a), Ok(b)) => a.origin() == b.origin(),
        _ => false,
    }
}

fn store(app: &AppHandle, session: Session) {
    let state = app.state::<AppState>();
    let mut active = state.session.lock().unwrap();
    // read from the secret: a login link can start the app, before anything else has loaded the accounts
    let mut all = Accounts::load(app);
    if let Some(old) = all.current() {
        // files saved up to 0.2.7 don't say which site they came from: it was the only account there was
        let _lock = MANIFEST.lock().unwrap_or_else(|e| e.into_inner());
        let mut m = load_manifest(app);
        m.iter_mut().filter(|e| e.site.is_empty()).for_each(|e| e.site = old.site.clone());
        save_manifest(app, &m);
    }
    all.add(session);
    all.save(app);
    *active = all.current();
}

/// Returns { site, config } where config.typeoflogin: 1=app, 2=browser SSO, 3=embedded
#[tauri::command]
async fn resolve_site(input: String) -> Result<Value, String> {
    let site = normalize_site(&input);
    require_https(&site)?;
    let body = serde_json::json!([{ "index": 0, "methodname": "tool_mobile_get_public_config", "args": {} }]);
    let resp = http()
        .post(format!("{site}/lib/ajax/service-nologin.php"))
        .timeout(std::time::Duration::from_secs(20))
        .query(&[("info", "tool_mobile_get_public_config")])
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Can't reach {site}: {}", net_err(e)))?;
    let status = resp.status();
    let text = resp.text().await.map_err(net_err)?;
    let v: Value = serde_json::from_str(&text).map_err(|_| {
        format!(
            "{site} didn't return Moodle JSON (HTTP {status}). Is the URL the Moodle base address?"
        )
    })?;
    let first = v.get(0).ok_or("Empty response from site")?;
    if first["error"].as_bool().unwrap_or(false) {
        let msg = first["exception"]["message"]
            .as_str()
            .unwrap_or("unknown error");
        return Err(format!("Site rejected the request: {msg}"));
    }
    // Use the site's canonical address: Moodle builds file URLs from $CFG->wwwroot, and the login signature is
    // made from it too. The address the user typed may be an alias that redirects.
    let canonical = first["data"]["httpswwwroot"]
        .as_str()
        .filter(|s| s.starts_with("https://"))
        .or_else(|| {
            first["data"]["wwwroot"]
                .as_str()
                .filter(|s| s.starts_with("https://"))
        })
        .map(|s| normalize_site(s))
        .unwrap_or(site);
    Ok(serde_json::json!({ "site": canonical, "config": first["data"] }))
}

#[tauri::command]
fn start_sso(app: AppHandle, site: String, wwwroot: Option<String>) -> Result<(), String> {
    require_https(&site)?;
    let passport = uuid::Uuid::new_v4().simple().to_string();
    // Moodle signs the callback with md5($CFG->wwwroot . $passport), which can differ from the address the user
    // typed (www, redirects, proxy). Keep the site's own wwwroot for the signature.
    let signature_site = wwwroot.filter(|w| !w.is_empty()).unwrap_or_else(|| site.clone());
    save_pending(&pending_dir(&app)?, &site, &signature_site, &passport)?;
    let url = format!(
        "{site}/admin/tool/mobile/launch.php?service={SERVICE}&passport={passport}&urlscheme={SCHEME}"
    );
    launch(&app, &url)
}

/// The login attempt (site, passport) is kept on disk, because Android can close the app while the browser is open: the
/// callback then starts the app again and still has to match the attempt it belongs to.
fn pending_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = match fresh_dir() {
        Some(d) => d.to_path_buf(),
        None => app.path().app_data_dir().map_err(|e| e.to_string())?,
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}
/// A login attempt older than this cannot complete: 10 minutes is enough for a browser login and 2FA.
const PENDING_TTL: u64 = 10 * 60;

fn save_pending(dir: &std::path::Path, site: &str, signature_site: &str, passport: &str) -> Result<(), String> {
    std::fs::write(
        dir.join("sso_pending.json"),
        format!("{site}\n{signature_site}\n{passport}\n{}", now_secs()),
    )
    .map_err(|e| e.to_string())
}
/// Reading leaves the attempt in place, so a stale callback can be followed by the real one; success clears it.
fn read_pending(dir: &std::path::Path) -> Option<(String, String, String)> {
    let text = std::fs::read_to_string(dir.join("sso_pending.json")).ok()?;
    let mut lines = text.lines();
    let site = lines.next()?.to_string();
    let signature_site = lines.next()?.to_string();
    let passport = lines.next()?.to_string();
    // older files had no timestamp; treat them as expired
    let at = lines.next()?.parse::<u64>().ok()?;
    if now_secs().saturating_sub(at) > PENDING_TTL {
        clear_pending(dir);
        return None;
    }
    Some((site, signature_site, passport))
}
fn clear_pending(dir: &std::path::Path) {
    let _ = std::fs::remove_file(dir.join("sso_pending.json"));
}

fn callback_matches(signature: &str, site: &str, signature_site: &str, passport: &str) -> bool {
    let expected = |base: &str| format!("{:x}", md5::compute(format!("{base}{passport}")));
    signature == expected(signature_site) || signature == expected(site)
}

fn sso_fail(app: &AppHandle, msg: &str) {
    *app.state::<AppState>().sso_error.lock().unwrap() = Some(msg.to_string());
    let _ = app.emit("sso-error", msg);
}

fn handle_url(app: &AppHandle, url: &str) {
    let Some(b64) = url.strip_prefix(&format!("{SCHEME}://token=")) else {
        return;
    };
    let b64 = b64.trim_end_matches(|c| matches!(c, '/' | '#' | '?'));
    let b64 = b64
        .replace("%3D", "=")
        .replace("%3d", "=")
        .replace("%2B", "+")
        .replace("%2b", "+")
        .replace("%2F", "/")
        .replace("%2f", "/")
        .replace(' ', "+"); // a few browsers turn a literal + into a space
    let decoded = STANDARD
        .decode(b64)
        .ok()
        .and_then(|b| String::from_utf8(b).ok());
    let dir = pending_dir(app).ok();
    let pending = dir.as_ref().and_then(|d| read_pending(d));
    let (Some(decoded), Some((site, signature_site, passport))) = (decoded, pending) else {
        sso_fail(app, "Unexpected login callback");
        return;
    };
    let parts: Vec<&str> = decoded.split(":::").collect();
    if parts.len() < 2 || !callback_matches(parts[0], &site, &signature_site, &passport) {
        sso_fail(app, "Login callback failed verification");
        return;
    }
    if let Some(d) = &dir {
        clear_pending(d);
    }
    *app.state::<AppState>().sso_error.lock().unwrap() = None;
    store(
        app,
        Session {
            site,
            token: parts[1].to_string(),
            private_token: parts.get(2).map(|p| p.to_string()),
        },
    );
    // bring the app back to the front now that the browser login is done (a phone already does this when the link opens the app)
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    let _ = app.emit("sso-complete", ());
}

#[tauri::command]
async fn login_password(
    app: AppHandle,
    site: String,
    username: String,
    password: String,
) -> Result<(), String> {
    require_https(&site)?;
    let res: Value = http()
        .post(format!("{site}/login/token.php"))
        .timeout(std::time::Duration::from_secs(20))
        .form(&[
            ("username", username),
            ("password", password),
            ("service", SERVICE.to_string()),
        ])
        .send()
        .await
        .map_err(net_err)?
        .json()
        .await
        .map_err(|_| "The site did not answer like Moodle. Check the address.".to_string())?;
    match res.get("token").and_then(|t| t.as_str()) {
        Some(t) => {
            store(
                &app,
                Session {
                    site,
                    token: t.into(),
                    private_token: res
                        .get("privatetoken")
                        .and_then(|p| p.as_str())
                        .map(String::from),
                },
            );
            Ok(())
        }
        None => Err(res
            .get("error")
            .and_then(|e| e.as_str())
            .unwrap_or("Login failed")
            .into()),
    }
}

/// navigator.onLine and the online/offline events are unreliable in the Android WebView, so ask the network:
/// any HTTP answer from the site counts as online.
#[tauri::command]
async fn reachable(state: State<'_, AppState>) -> Result<bool, String> {
    let Some(s) = state.session.lock().unwrap().clone() else { return Ok(true) };
    Ok(http().head(&s.site).timeout(std::time::Duration::from_secs(5)).send().await.is_ok())
}

/// Generic Moodle web-service call. Nested params use Moodle's flat syntax, e.g. "courseids[0]".
#[tauri::command]
async fn ws_call(
    state: State<'_, AppState>,
    function: String,
    params: HashMap<String, String>,
) -> Result<Value, String> {
    let s = state
        .session
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not logged in")?;
    let mut form = params;
    form.insert("wstoken".into(), s.token);
    form.insert("wsfunction".into(), function);
    form.insert("moodlewsrestformat".into(), "json".into());
    form.insert("moodlewssettingfilter".into(), "true".into()); // resolves multilingual names/summaries
    // file URLs must point at the token-authenticated endpoint; plain pluginfile.php needs a browser session
    form.insert("moodlewssettingfileurl".into(), "true".into());
    let v: Value = http()
        .post(format!("{}/webservice/rest/server.php", s.site))
        .timeout(std::time::Duration::from_secs(60))
        .form(&form)
        .send()
        .await
        .map_err(net_err)?
        .json()
        .await
        .map_err(net_err)?;
    if let Some(msg) = v.get("message").and_then(|m| m.as_str()) {
        if v.get("exception").is_some() {
            let code = v.get("errorcode").and_then(|c| c.as_str()).unwrap_or("");
            return Err(if code.is_empty() {
                msg.to_string()
            } else {
                format!("{msg} [{code}]")
            });
        }
    }
    Ok(v)
}

#[derive(Serialize, Deserialize, Clone)]
struct DlEntry {
    path: String,
    course: String,
    name: String,
    size: u64,
    at: u64,
    /// The Moodle site it came from; empty for files saved up to 0.2.7, until `store` fills it in.
    #[serde(default)]
    site: String,
}
/// Where a file goes: <dir>/<parts>/<file>, or <dir>/<site>/<parts>/<file> if another site's file already has that
/// place, since two sites can use the same course name and activity number.
fn place_for(m: &[DlEntry], dir: &std::path::Path, site: &str, parts: &[String], file: &str) -> std::path::PathBuf {
    let under = |mut p: std::path::PathBuf| {
        p.extend(parts);
        p.join(file)
    };
    let usual = under(dir.to_path_buf());
    let own = under(dir.join(clean_name(site.trim_start_matches("https://"))));
    let saved_by = |p: &std::path::Path| m.iter().find(|e| std::path::Path::new(&e.path) == p).map(|e| e.site.as_str());
    let taken = saved_by(&usual).map_or(false, |s| !s.is_empty() && s != site);
    if taken || saved_by(&own) == Some(site) { own } else { usual }
}

fn manifest_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    let d = fresh_dir().map(|d| d.to_path_buf()).or_else(|| app.path().app_data_dir().ok())?;
    std::fs::create_dir_all(&d).ok()?;
    Some(d.join("downloads.json"))
}
fn load_manifest(app: &AppHandle) -> Vec<DlEntry> {
    manifest_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|j| serde_json::from_str(&j).ok())
        .unwrap_or_default()
}
fn save_manifest(app: &AppHandle, m: &[DlEntry]) {
    let Some(p) = manifest_path(app) else { return };
    let Ok(j) = serde_json::to_string(m) else { return };
    let tmp = p.with_extension("json.tmp");
    if std::fs::write(&tmp, &j).is_err() {
        return;
    }
    // shortcut: on Windows a crash between removing and renaming loses the saved list (the files stay), upgrade
    // with a journal if that ever matters
    #[cfg(windows)]
    let _ = std::fs::remove_file(&p);
    let _ = std::fs::rename(&tmp, &p);
}
fn settings_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    manifest_path(app).map(|p| p.with_file_name("download_dir.txt"))
}
/// The folder chosen in Settings; kept here so the page cannot name an arbitrary write path.
fn chosen_dir(app: &AppHandle) -> Option<std::path::PathBuf> {
    settings_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(std::path::PathBuf::from)
}
#[cfg(desktop)]
fn download_folder(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    match chosen_dir(app) {
        Some(p) => Ok(p),
        None => default_dir(app),
    }
}
/// A temp name of our own for each transfer: two downloads of the same file must not write the same `.part`.
fn part_path(path: &std::path::Path) -> std::path::PathBuf {
    let mut p = path.as_os_str().to_os_string();
    p.push(format!(".{}.part", uuid::Uuid::new_v4().simple()));
    std::path::PathBuf::from(p)
}

/// A file name that is safe on every OS, including Windows' reserved device names and its dropped trailing dots.
fn clean_name(x: &str) -> String {
    let c: String = x
        .chars()
        .map(|c| if "/\\:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    let c = c.trim().trim_end_matches(['.', ' ']).to_string();
    if c.is_empty() || c == "." || c == ".." {
        return "_".into();
    }
    let stem = c.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && matches!(stem.as_bytes()[3], b'1'..=b'9'));
    if reserved {
        format!("_{c}")
    } else {
        c
    }
}
fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Records a saved file. `only_new` keeps the original date when a copy was already on disk.
fn track(app: &AppHandle, path: &str, site: &str, course: &str, name: &str, only_new: bool) {
    let _lock = MANIFEST.lock().unwrap_or_else(|e| e.into_inner());
    let mut m = load_manifest(app);
    if only_new && m.iter().any(|e| e.path == path) {
        return;
    }
    m.retain(|e| e.path != path);
    let size = std::fs::metadata(path).map(|md| md.len()).unwrap_or(0);
    m.push(DlEntry {
        path: path.to_string(),
        course: course.to_string(),
        name: name.to_string(),
        size,
        at: now_secs(),
        site: site.to_string(),
    });
    save_manifest(app, &m);
}
fn emit_progress(app: &AppHandle, id: &str, done: u64, total: Option<u64>) {
    let _ = app.emit(
        "download-progress",
        serde_json::json!({ "id": id, "done": done, "total": total }),
    );
}

/// Opens a file path or web URL with the OS default handler.
/// Inside an AppImage, AppRun puts the bundle's own libraries and data dirs into the environment. A viewer or
/// browser started with that environment can fail on incompatible libraries (silently, since the launch itself
/// succeeds), so on Linux we start xdg-open ourselves with the bundle's entries stripped out.
fn launch(app: &AppHandle, target: &str) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        use std::process::{Command, Stdio};
        let mut cmd = Command::new("xdg-open");
        cmd.arg(target)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if let Some(dir) = std::env::var("APPDIR").ok().filter(|d| !d.is_empty()) {
            for (k, v) in std::env::vars() {
                if matches!(k.as_str(), "APPDIR" | "APPIMAGE" | "ARGV0" | "OWD") {
                    cmd.env_remove(&k);
                    continue;
                }
                if v.contains(&dir) {
                    let kept: Vec<&str> = v
                        .split(':')
                        .filter(|p| !p.starts_with(dir.as_str()))
                        .collect();
                    if kept.is_empty() {
                        cmd.env_remove(&k);
                    } else {
                        cmd.env(&k, kept.join(":"));
                    }
                }
            }
        }
        if let Ok(mut child) = cmd.spawn() {
            // xdg-open exits within moments, with an error code, when nothing can open the target
            for _ in 0..12 {
                match child.try_wait() {
                    Ok(Some(st)) if !st.success() => {
                        return Err("Couldn't open that. It may be missing, or no app is set up for this type.".into())
                    }
                    Ok(Some(_)) => return Ok(()),
                    _ => std::thread::sleep(std::time::Duration::from_millis(50)),
                }
            }
            // shortcut: a viewer still running after 0.6 s counts as opened, upgrade if a desktop reports failures later
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            return Ok(());
        }
    }
    if target.starts_with("http://") || target.starts_with("https://") {
        app.opener()
            .open_url(target.to_string(), None::<&str>)
            .map_err(|e| e.to_string())
    } else {
        open_file(app, target)
    }
}

/// The opener plugin can only open URLs on a phone, so a saved file goes to the app the user picks (Android's "open with"
/// list) or to the system viewer (iOS: Quick Look, whose Share button has "Open in…" and "Save to Files").
#[cfg(target_os = "android")]
fn open_file(app: &AppHandle, path: &str) -> Result<(), String> {
    app.android_native().open_file(path)
}
#[cfg(target_os = "ios")]
fn open_file(app: &AppHandle, path: &str) -> Result<(), String> {
    app.ios_native().open_file(path)
}
#[cfg(desktop)]
fn open_file(app: &AppHandle, path: &str) -> Result<(), String> {
    app.opener()
        .open_path(path.to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}

/// Opens a saved course file with its default app when the format is on the allow-list; otherwise shows it in its folder.
fn open_saved(app: &AppHandle, path: &str) -> Result<(), String> {
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if OPENABLE.contains(&ext.as_str()) {
        return launch(app, path);
    }
    #[cfg(desktop)]
    return reveal_path(app, path);
    #[cfg(mobile)]
    return Ok(());
}

/// The page may only open files this app saved: a path is trusted only when downloads.json lists it and it exists.
fn is_ours(app: &AppHandle, path: &str) -> bool {
    std::path::Path::new(path).is_file() && load_manifest(app).iter().any(|e| e.path == path)
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened".into());
    }
    launch(&app, &url)
}

fn default_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    if let Some(d) = fresh_dir() {
        return Ok(d.join("downloads"));
    }
    // A phone has no Downloads folder an app can write to without extra permissions: files stay in the app's own storage
    let (base, name) = if cfg!(mobile) {
        (app.path().app_data_dir(), "downloads")
    } else {
        (app.path().download_dir().or_else(|_| app.path().home_dir()), "Zenith")
    };
    base.map(|p| p.join(name)).map_err(|e| e.to_string())
}
/// `zenith --screenshot`: the UI shows invented courses and a made-up user instead of the real account.
#[tauri::command]
fn screenshot_mode() -> bool {
    std::env::args().any(|a| a == "--screenshot")
}
/// Lets the UI hide what a phone cannot do (choosing a download folder).
#[tauri::command]
fn is_mobile() -> bool {
    cfg!(mobile)
}

/// The OS scroll-direction setting flips the sign of a two-finger swipe's wheel deltas, so the frontend
/// needs it to keep "swipe left goes back" true. Falls back to traditional scrolling.
#[tauri::command]
fn natural_scroll() -> bool {
    #[cfg(target_os = "linux")]
    {
        let de = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().to_lowercase();
        let (cmd, args): (&str, &[&str]) = if de.contains("kde") || de.contains("plasma") {
            ("kreadconfig6", &["--file", "kcminputrc", "--group", "Touchpad", "--key", "NaturalScroll"])
        } else {
            ("gsettings", &["get", "org.gnome.desktop.peripherals.touchpad", "natural-scroll"])
        };
        return std::process::Command::new(cmd)
            .args(args)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "true")
            .unwrap_or(false);
    }
    #[cfg(target_os = "macos")]
    {
        return std::process::Command::new("defaults")
            .args(["read", "-g", "com.apple.swipescrolldirection"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "1")
            .unwrap_or(true);
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    {
        true
    }
}
#[tauri::command]
fn default_download_dir(app: AppHandle) -> Result<String, String> {
    default_dir(&app).map(|p| p.to_string_lossy().to_string())
}

/// The folder chosen in Settings, or null when the default is used.
#[tauri::command]
fn download_dir(app: AppHandle) -> Option<String> {
    chosen_dir(&app).map(|p| p.to_string_lossy().to_string())
}

/// Asks the OS for the download folder. The choice stays here, not in the page.
#[tauri::command]
async fn pick_download_dir(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_dialog::DialogExt;
        let Some(p) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let p = p.into_path().map_err(|e| e.to_string())?;
        let s = p.to_string_lossy().to_string();
        if let Some(f) = settings_path(&app) {
            std::fs::write(f, &s).map_err(|e| e.to_string())?;
        }
        return Ok(Some(s));
    }
    #[cfg(mobile)]
    {
        let _ = &app;
        return Ok(None);
    }
}

#[tauri::command]
fn reset_download_dir(app: AppHandle) {
    #[cfg(desktop)]
    if let Some(p) = settings_path(&app) {
        let _ = std::fs::remove_file(p);
    }
    #[cfg(mobile)]
    let _ = &app;
}

/// Saves a Moodle file to <dir>/<subdir>/<filename> and opens it with the OS default app.
/// mode: "always" = download every time, "reuse" = open the saved copy if present,
/// "updated" = reuse unless Moodle's copy (timemodified) is newer than the saved file.
#[tauri::command]
async fn download_file(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    url: String,
    dir: String,
    subdir: String,
    filename: String,
    mode: String,
    modified: Option<u64>,
    force: Option<bool>,
    open: Option<bool>,
) -> Result<Value, String> {
    let open = open.unwrap_or(true);
    let s = state
        .session
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not logged in")?;
    if !same_origin(&s.site, &url) {
        return Err("Refusing to download from a different host".into());
    }
    // empty dir = the default folder; a non-empty one must be the folder chosen in Settings, so a page cannot
    // write anywhere it likes
    let base = if dir.trim().is_empty() {
        default_dir(&app)?
    } else if chosen_dir(&app).as_deref() == Some(std::path::Path::new(&dir)) {
        std::path::PathBuf::from(dir)
    } else {
        return Err("Refusing to save to a folder that was not chosen in Settings".into());
    };
    // "Course/12" = a folder per course and per activity, so same-named files in different activities don't collide
    let mut parts: Vec<String> = subdir.split('/').map(clean_name).filter(|x| !x.is_empty()).collect();
    if parts.is_empty() {
        parts.push("Moodle".into());
    }
    let path = {
        let _lock = MANIFEST.lock().unwrap_or_else(|e| e.into_inner());
        place_for(&load_manifest(&app), &base, &s.site, &parts, &clean_name(&filename))
    };
    if let Some(d) = path.parent() {
        std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    let p = path.to_string_lossy().to_string();

    if path.is_file() && mode != "always" && !force.unwrap_or(false) {
        let up_to_date = mode == "reuse"
            || modified.map_or(true, |m| {
                std::fs::metadata(&path)
                    .and_then(|md| md.modified())
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(false, |d| d.as_secs() >= m)
            });
        if up_to_date {
            // adopt a saved copy we don't track yet, so it can be re-downloaded or cleared later
            track(&app, &p, &s.site, &subdir, &filename, true);
            if open { open_saved(&app, &p)?; }
            return Ok(serde_json::json!({ "path": p, "reused": true }));
        }
    }

    let sep = if url.contains('?') { '&' } else { '?' };
    // no total timeout (big files on slow links are fine); only a stalled connection or transfer gives up
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(30))
        .read_timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(net_err)?;
    let resp = match client
        .get(format!("{url}{sep}token={}", s.token))
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            // without a connection, a copy saved earlier is still useful
            if path.is_file() {
                track(&app, &p, &s.site, &subdir, &filename, true);
                if open { open_saved(&app, &p)?; }
                return Ok(serde_json::json!({ "path": p, "reused": true }));
            }
            return Err(net_err(e));
        }
    };
    let mut resp = resp.error_for_status().map_err(net_err)?;
    let is_json = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map_or(false, |t| t.starts_with("application/json"));
    // Moodle can answer 200 with a JSON error instead of the file; don't save that as the file
    if is_json && !filename.to_lowercase().ends_with(".json") {
        let bytes = resp.bytes().await.map_err(net_err)?;
        let msg = serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|v| v["message"].as_str().or(v["error"].as_str()).map(String::from))
            .unwrap_or_else(|| "Moodle returned an error instead of the file".into());
        return Err(msg);
    }
    let total = resp.content_length();
    emit_progress(&app, &id, 0, total);
    // write beside the target and rename, so an interrupted write never leaves a truncated "saved" file
    let part = part_path(&path);
    let mut file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
    use std::io::Write;
    let mut done = 0u64;
    let mut last = std::time::Instant::now();
    loop {
        match resp.chunk().await {
            Ok(Some(chunk)) => {
                if let Err(e) = file.write_all(&chunk) {
                    drop(file);
                    let _ = std::fs::remove_file(&part);
                    return Err(e.to_string());
                }
                done += chunk.len() as u64;
                // a chunk is small; only report often enough for a readable bar
                if last.elapsed() >= std::time::Duration::from_millis(150) || Some(done) == total {
                    emit_progress(&app, &id, done, total);
                    last = std::time::Instant::now();
                }
            }
            Ok(None) => break,
            Err(e) => {
                drop(file);
                let _ = std::fs::remove_file(&part);
                return Err(net_err(e));
            }
        }
    }
    if let Err(e) = file.flush() {
        let _ = std::fs::remove_file(&part);
        return Err(e.to_string());
    }
    drop(file);
    std::fs::rename(&part, &path).map_err(|e| {
        let _ = std::fs::remove_file(&part);
        e.to_string()
    })?;
    emit_progress(&app, &id, done, total);

    // remember what we saved, so "clear downloads" only ever touches our own files
    track(&app, &p, &s.site, &subdir, &filename, false);

    if open { open_saved(&app, &p)?; }
    Ok(serde_json::json!({ "path": p, "reused": false }))
}

#[tauri::command]
fn list_downloads(app: AppHandle) -> Vec<DlEntry> {
    let _lock = MANIFEST.lock().unwrap_or_else(|e| e.into_inner());
    let mut m = load_manifest(&app);
    m.retain(|e| std::path::Path::new(&e.path).is_file());
    for e in m.iter_mut() {
        if let Ok(md) = std::fs::metadata(&e.path) {
            e.size = md.len();
        }
    }
    save_manifest(&app, &m);
    m.sort_by(|a, b| a.course.cmp(&b.course).then(a.name.cmp(&b.name)));
    m
}

/// Deletes the given tracked files (or all tracked files when paths is null). Returns how many were removed.
#[tauri::command]
fn delete_downloads(app: AppHandle, paths: Option<Vec<String>>) -> u64 {
    let _lock = MANIFEST.lock().unwrap_or_else(|e| e.into_inner());
    let mut n = 0u64;
    let mut m = load_manifest(&app);
    m.retain(|e| {
        if paths.as_ref().map_or(false, |p| !p.contains(&e.path)) {
            return true;
        }
        let gone = std::fs::remove_file(&e.path).is_ok() || !std::path::Path::new(&e.path).exists();
        if gone {
            n += 1;
            if let Some(d) = std::path::Path::new(&e.path).parent() {
                let _ = std::fs::remove_dir(d);
            } // only succeeds if empty
        }
        !gone
    });
    save_manifest(&app, &m);
    n
}

#[tauri::command]
fn open_local(app: AppHandle, path: String) -> Result<(), String> {
    if !is_ours(&app, &path) {
        return Err("That file was not saved by Zenith".into());
    }
    open_saved(&app, &path)
}

/// Starts a native drag of a saved file, so it can be dropped on another app or a folder. Desktop only.
#[cfg(desktop)]
#[tauri::command]
async fn drag_file(app: AppHandle, window: tauri::WebviewWindow, path: String) -> Result<(), String> {
    if !is_ours(&app, &path) {
        return Err("That file was not saved by Zenith".into());
    }
    let (tx, rx) = std::sync::mpsc::channel();
    let win = window.clone();
    window
        .run_on_main_thread(move || {
            let _ = tx.send(start_drag(&win, path.into()));
        })
        .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}
#[cfg(mobile)]
#[tauri::command]
fn drag_file(_path: String) -> Result<(), String> {
    Err("Not available on this device".into())
}
#[cfg(target_os = "linux")]
fn start_drag(win: &tauri::WebviewWindow, path: std::path::PathBuf) -> Result<(), String> {
    use gtk::{gdk, glib, prelude::*};
    let w = win.gtk_window().map_err(|e| e.to_string())?;
    let uri = glib::filename_to_uri(&path, None).map_err(|e| e.to_string())?;
    let targets = gtk::TargetList::new(&[gtk::TargetEntry::new("text/uri-list", gtk::TargetFlags::empty(), 0)]);
    let ctx = w
        .drag_begin_with_coordinates(&targets, gdk::DragAction::COPY, 1, None, -1, -1)
        .ok_or("Couldn't start dragging")?;
    ctx.drag_set_icon_name("text-x-generic", 0, 0);
    let data = w.connect_drag_data_get(move |_, _, sel, _, _| {
        sel.set_uris(&[uri.as_str()]);
    });
    // drag-end comes after the target has read the file name, so only then are the handlers removed
    let ids = std::rc::Rc::new(std::cell::RefCell::new(vec![data]));
    let own = ids.clone();
    let end = w.connect_drag_end(move |w, _| {
        for id in own.borrow_mut().drain(..) {
            w.disconnect(id);
        }
    });
    ids.borrow_mut().push(end);
    Ok(())
}
#[cfg(any(windows, target_os = "macos"))]
fn start_drag(win: &tauri::WebviewWindow, path: std::path::PathBuf) -> Result<(), String> {
    drag::start_drag(
        win,
        drag::DragItem::Files(vec![path]),
        drag::Image::Raw(include_bytes!("../icons/64x64.png").to_vec()),
        |_, _| {},
        drag::Options::default(),
    )
    .map_err(|e| e.to_string())
}

/// The page only gets to show a picked file in its folder, never to start it.
#[tauri::command]
fn open_picked(app: AppHandle, path: String) -> Result<(), String> {
    if !std::path::Path::new(&path).is_file() {
        return Err("That file is no longer there".into());
    }
    #[cfg(desktop)]
    return reveal_path(&app, &path);
    #[cfg(mobile)]
    return open_saved(&app, &path); // a phone has no file manager
}

/// Opens the folder chosen in Settings (or the default one) in the desktop's file manager.
#[tauri::command]
fn open_downloads_dir(app: AppHandle) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let p = download_folder(&app)?;
        if !p.is_dir() {
            return Err("That folder doesn't exist yet".into());
        }
        return launch(&app, &p.to_string_lossy());
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Err("Not available on this device".into())
    }
}

/// Shows a file in the desktop's file manager.
#[cfg(desktop)]
fn reveal_path(app: &AppHandle, path: &str) -> Result<(), String> {
    let p = std::path::Path::new(path);
    if !p.exists() {
        return Err("That file is no longer there".into());
    }
    #[cfg(target_os = "macos")]
    let _ = &app;
    #[cfg(target_os = "macos")]
    {
        use std::process::{Command, Stdio};
        Command::new("open")
            .arg("-R")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        use std::process::{Command, Stdio};
        let _ = &app;
        Command::new("explorer")
            .arg(format!("/select,{path}"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let parent = p.parent().ok_or("That file has no folder")?;
        launch(app, &parent.to_string_lossy())
    }
}
/// Shows a saved file in the desktop's file manager. Phones have no user-visible download folder.
#[cfg(desktop)]
#[tauri::command]
fn reveal_file(app: AppHandle, path: String) -> Result<(), String> {
    if !is_ours(&app, &path) {
        return Err("That file was not saved by Zenith".into());
    }
    reveal_path(&app, &path)
}
#[cfg(not(desktop))]
#[tauri::command]
fn reveal_file(_path: String) -> Result<(), String> {
    Err("Not available on this device".into())
}

/// Fetches a Moodle-hosted HTML resource with the token, for the in-app viewer.
#[tauri::command]
async fn fetch_content(state: State<'_, AppState>, url: String) -> Result<String, String> {
    let s = state
        .session
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not logged in")?;
    if !same_origin(&s.site, &url) {
        return Err("Refusing to load content from a different host".into());
    }
    let mut u = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
    u.query_pairs_mut().append_pair("token", &s.token);
    let mut resp = http()
        .get(u)
        .timeout(std::time::Duration::from_secs(45))
        .send()
        .await
        .map_err(net_err)?
        .error_for_status()
        .map_err(net_err)?;
    // 4 MB is far beyond a normal resource page and keeps a wrong file from freezing the UI
    const MAX: usize = 4 * 1024 * 1024;
    if resp.content_length().map_or(false, |n| n > MAX as u64) {
        return Err("That page is too large to show in the app".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(net_err)? {
        if body.len() + chunk.len() > MAX {
            return Err("That page is too large to show in the app".into());
        }
        body.extend_from_slice(&chunk);
    }
    // some Moodle pages are Latin-1: show their text instead of failing the whole page
    Ok(String::from_utf8_lossy(&body).into_owned())
}

/// Uploads one local file into the user's Moodle draft area and returns the draft item id (reuse it for more files).
#[tauri::command]
async fn upload_draft_file(
    state: State<'_, AppState>,
    path: String,
    itemid: u64,
) -> Result<u64, String> {
    let s = state
        .session
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not logged in")?;
    let p = std::path::Path::new(&path);
    let name = p
        .file_name()
        .ok_or("That is not a file")?
        .to_string_lossy()
        .to_string();
    let file = tokio::fs::File::open(p)
        .await
        .map_err(|e| format!("Can't read {name}: {e}"))?;
    let len = file
        .metadata()
        .await
        .map_err(|e| format!("Can't read {name}: {e}"))?
        .len();
    // stream the file instead of reading it into memory; no total timeout, so a large upload on a slow link is fine
    // The mobile service sets uploadfiles=1, but it does not include core_files_upload; this is Moodle's supported upload path.
    let form = reqwest::multipart::Form::new()
        .text("token", s.token)
        .text("itemid", itemid.to_string())
        .text("filepath", "/")
        .part(
            "file_1",
            reqwest::multipart::Part::stream_with_length(file, len).file_name(name),
        );
    let v: Value = http()
        .post(format!("{}/webservice/upload.php", s.site))
        .multipart(form)
        .send()
        .await
        .map_err(net_err)?
        .json()
        .await
        .map_err(net_err)?;
    uploaded_itemid(&v)
}

fn uploaded_itemid(v: &Value) -> Result<u64, String> {
    let Some(files) = v.as_array() else {
        return Err(v
            .get("message")
            .and_then(|m| m.as_str())
            .unwrap_or("Moodle did not accept the file")
            .to_string());
    };
    if let Some(e) = files
        .iter()
        .find_map(|f| f.get("error").and_then(|e| e.as_str()))
    {
        return Err(e.to_string());
    }
    files
        .first()
        .and_then(|f| f.get("itemid"))
        .and_then(|i| i.as_u64())
        .ok_or_else(|| "Moodle did not accept the file".to_string())
}

/// Opens a URL in the system browser. For same-site URLs it first asks Moodle for a one-time
/// auto-login key (like the official mobile app) so the browser is logged in. Falls back to the plain URL.
#[tauri::command]
async fn open_authed(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> Result<Option<String>, String> {
    let s = state
        .session
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not logged in")?;
    // Moodle throttles key requests (default 6 min); within that window the browser session from the last one is reused
    let recent = state.last_autologin.lock().unwrap().get(&s.id()).is_some_and( |t| {
        t.elapsed() < std::time::Duration::from_secs(6 * 60)
    });
    let mut target = url.clone();
    let mut note: Option<String> = None;
    if same_origin(&s.site, &url) && !recent {
        if let Some(pt) = s.private_token.clone() {
            let res: Result<String, String> = async {
                // Moodle only issues auto-login keys to requests that identify as its app (errorcode apprequired), so this one call keeps the MoodleMobile token
                let ua = "Zenith/0.2 MoodleMobile";
                let limit = std::time::Duration::from_secs(20);
                let client = http();
                let endpoint = format!("{}/webservice/rest/server.php", s.site);
                let info: Value = client
                    .post(&endpoint)
                    .header(reqwest::header::USER_AGENT, ua)
                    .timeout(limit)
                    .form(&[
                        ("wstoken", s.token.as_str()),
                        ("wsfunction", "core_webservice_get_site_info"),
                        ("moodlewsrestformat", "json"),
                    ])
                    .send()
                    .await
                    .map_err(net_err)?
                    .json()
                    .await
                    .map_err(net_err)?;
                let uid = info["userid"].as_u64().ok_or("no userid")?;
                let v: Value = client
                    .post(&endpoint)
                    .header(reqwest::header::USER_AGENT, ua)
                    .timeout(limit)
                    .form(&[
                        ("wstoken", s.token.as_str()),
                        ("wsfunction", "tool_mobile_get_autologin_key"),
                        ("moodlewsrestformat", "json"),
                        ("privatetoken", pt.as_str()),
                    ])
                    .send()
                    .await
                    .map_err(net_err)?
                    .json()
                    .await
                    .map_err(net_err)?;
                let key = v["key"].as_str().ok_or_else(|| {
                    v["message"]
                        .as_str()
                        .or(v["error"].as_str())
                        .unwrap_or("no key returned")
                        .to_string()
                })?;
                let base = v["autologinurl"].as_str().ok_or("no autologin url")?;
                let mut u = reqwest::Url::parse(base).map_err(|e| e.to_string())?;
                u.query_pairs_mut()
                    .append_pair("userid", &uid.to_string())
                    .append_pair("key", key)
                    .append_pair("urltogo", &url);
                Ok(u.to_string())
            }
            .await;
            match res {
                Ok(u) => {
                    target = u;
                    state.last_autologin.lock().unwrap().insert(s.id(), std::time::Instant::now());
                }
                Err(e) => {
                    note = Some(format!(
                        "Browser auto-login unavailable: {e}. Opened the normal page."
                    ))
                }
            }
        } else {
            note = Some(
                "Browser auto-login unavailable: no private token stored. Sign out and in again."
                    .into(),
            );
        }
    }
    launch(&app, &target)?;
    Ok(note)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    version: String,
    url: String,
    notes: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    apk_url: Option<String>,
}

fn parse_ver(v: &str) -> Vec<u64> {
    let mut n: Vec<u64> = v
        .trim_start_matches('v')
        .split(['.', '-', '+'])
        .map_while(|p| p.parse::<u64>().ok())
        .collect();
    n.resize(3, 0);
    n
}

/// Checks the latest published release; returns it only if newer than the running version. Reads latest.json, the file
/// the desktop updater uses, rather than the GitHub API, which allows only 60 calls an hour per IP (a campus shares one).
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    if cfg!(target_os = "ios") {
        return Ok(None); // iOS is not a supported build yet
    }
    let v: Value = http()
        .get("https://github.com/zac06/zenith/releases/latest/download/latest.json")
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(net_err)?
        .error_for_status()
        .map_err(net_err)?
        .json()
        .await
        .map_err(net_err)?;
    let version = v["version"].as_str().ok_or("no version in release")?.trim_start_matches('v');
    let current = app.package_info().version.to_string();
    if parse_ver(version) > parse_ver(&current) {
        let tag = format!("v{version}");
        let base = "https://github.com/zac06/zenith/releases";
        Ok(Some(UpdateInfo {
            version: version.to_string(),
            url: format!("{base}/tag/{tag}"),
            notes: v["notes"].as_str().unwrap_or("").chars().take(400).collect(),
            // the release workflow names the APK Zenith_<tag>.apk
            apk_url: Some(format!("{base}/download/{tag}/Zenith_{tag}.apk")),
        }))
    } else {
        Ok(None)
    }
}

/// Whether this build can install its own update. Dev builds and unsupported bundles cannot.
#[tauri::command]
fn can_self_update() -> bool {
    #[cfg(target_os = "android")]
    {
        true
    }
    #[cfg(target_os = "ios")]
    {
        false
    }
    #[cfg(desktop)]
    {
        use tauri::utils::{config::BundleType, platform::bundle_type};
        matches!(
            bundle_type(),
            Some(
                BundleType::AppImage
                    | BundleType::Nsis
                    | BundleType::Msi
                    | BundleType::App
                    | BundleType::Deb
                    | BundleType::Rpm
            )
        )
    }
}

/// Android only: downloads the APK from the release URL into the app cache.
#[tauri::command]
async fn download_update(app: AppHandle, url: String) -> Result<String, String> {
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, url);
        Err("Automatic APK updates are Android only".into())
    }
    #[cfg(target_os = "android")]
    {
        let parsed = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
        if parsed.scheme() != "https"
            || parsed.host_str() != Some("github.com")
            || !parsed.path().to_ascii_lowercase().starts_with("/zac06/zenith/releases/download/")
        {
            return Err("Unexpected update address".into());
        }
        let dir = app
            .path()
            .app_cache_dir()
            .map_err(|e| e.to_string())?
            .join("updates");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join("zenith-update.apk");
        let part = dir.join("zenith-update.apk.part");
        let mut resp = reqwest::Client::builder()
            .user_agent("Zenith-update")
            .connect_timeout(std::time::Duration::from_secs(30))
            .read_timeout(std::time::Duration::from_secs(60))
            .build()
            .map_err(|e| e.to_string())?
            .get(parsed)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| e.to_string())?;
        let total = resp.content_length();
        let mut file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
        use std::io::Write;
        let mut done = 0u64;
        let mut last = std::time::Instant::now();
        while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            done += chunk.len() as u64;
            if last.elapsed() >= std::time::Duration::from_millis(150) || Some(done) == total {
                let _ = app.emit(
                    "update-progress",
                    serde_json::json!({ "done": done, "total": total }),
                );
                last = std::time::Instant::now();
            }
        }
        file.flush().map_err(|e| e.to_string())?;
        drop(file);
        std::fs::rename(&part, &path).map_err(|e| e.to_string())?;
        let _ = app.emit(
            "update-progress",
            serde_json::json!({ "done": done, "total": total }),
        );
        Ok(path.to_string_lossy().to_string())
    }
}

/// Hands a downloaded APK to Android's package installer, which asks the user to confirm.
#[tauri::command]
fn install_update(app: AppHandle, path: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        app.android_native().install_apk(&path)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, path);
        Err("Automatic install is not supported on this platform".into())
    }
}

/// Android only: whether the user has allowed Zenith to install apps, which its updates need. None where there is no such switch.
#[tauri::command]
fn install_permission(app: AppHandle) -> Option<bool> {
    #[cfg(target_os = "android")]
    {
        Some(app.android_native().install_permission())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        None
    }
}

/// Android only: opens the system switch for that permission.
#[tauri::command]
fn request_install_permission(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        app.android_native().request_install_permission()
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Only Android has this permission".into())
    }
}

/// Restores the active account from the OS keychain. Returns { id, site, token, accounts: [{ id, site }] } or null.
#[tauri::command]
fn get_session(app: AppHandle, state: State<AppState>) -> Option<Value> {
    let mut g = state.session.lock().unwrap();
    let all = Accounts::load(&app);
    if g.is_none() {
        *g = all.current();
    }
    let s = g.as_ref()?;
    let accounts: Vec<Value> = all.list.iter().map(|a| serde_json::json!({ "id": a.id(), "site": a.site })).collect();
    Some(serde_json::json!({ "id": s.id(), "site": s.site, "token": s.token, "accounts": accounts }))
}

#[tauri::command]
fn switch_account(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let mut g = state.session.lock().unwrap();
    let mut all = Accounts::load(&app);
    if !all.select(&id) {
        return Err("That account is no longer signed in".into());
    }
    all.save(&app);
    *g = all.current();
    Ok(())
}

/// Forgets one account. It is named, so that two failed calls reporting the same expired login remove only that one.
#[tauri::command]
fn logout(app: AppHandle, state: State<AppState>, id: String) {
    let mut g = state.session.lock().unwrap();
    let mut all = Accounts::load(&app);
    all.remove(&id);
    all.save(&app);
    *g = all.current();
}

/// An error from a deep link handled before the login screen was listening, or null.
#[tauri::command]
fn take_sso_error(state: State<AppState>) -> Option<String> {
    state.sso_error.lock().unwrap().take()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if std::env::args().any(|a| a == "--fresh") {
        let d = std::env::temp_dir().join(format!("zenith-fresh-{}", uuid::Uuid::new_v4()));
        if std::fs::create_dir_all(&d).is_ok() {
            let _ = FRESH.set(d);
        }
    }
    let mut app = tauri::Builder::default();
    #[cfg(desktop)]
    {
        app = app.plugin(tauri_plugin_single_instance::init(|_, _, _| {})); // must be first
        app = app.plugin(tauri_plugin_updater::Builder::new().build());
        app = app.plugin(tauri_plugin_process::init());
    }
    #[cfg(target_os = "android")]
    {
        app = app.plugin(tauri_plugin_android_native::init());
    }
    #[cfg(target_os = "ios")]
    {
        app = app.plugin(tauri_plugin_ios_native::init());
    }
    app.plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            // Font hinting snaps letters to whole pixels vertically: small text comes out stretched upwards and off-centre
            // until a pinch zoom redraws it. WebKitGTK takes this from the GTK settings; no CSS turns it off.
            #[cfg(target_os = "linux")]
            if let Some(s) = gtk::Settings::default() {
                use gtk::prelude::*;
                s.set_property("gtk-xft-hinting", 0i32);
                s.set_property("gtk-xft-hintstyle", "hintnone");
            }
            #[cfg(any(windows, target_os = "linux"))]
            app.deep_link().register_all()?; // registers zenith:// at runtime (dev + portable builds)
            let handle = app.handle().clone();
            // If the system closed the app during the browser login, the link that comes back starts it from scratch, and
            // that first link is not delivered as an event: ask for it (before the page loads, so it sees the new login).
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for u in urls {
                    handle_url(&handle, u.as_str());
                }
            }
            // The window is made here, after the login that started the app was saved (so the page sees it), and not from the config
            // on desktop: `--fresh` gives it a web view folder of its own. (Mobile still uses the window from the config.)
            #[cfg(desktop)]
            {
                let mut win = tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?;
                if let Some(d) = fresh_dir() {
                    win = win.data_directory(d.join("webview")).title("Zenith (fresh install, deleted on exit)");
                }
                win.build()?;
            }
            app.deep_link().on_open_url(move |ev| {
                // Android calls this on its UI thread, and handle_url saves the login through a plugin call that needs that
                // same thread to be free (it would wait for itself forever and freeze the app), so it runs on its own thread.
                let urls: Vec<String> = ev.urls().iter().map(|u| u.to_string()).collect();
                let handle = handle.clone();
                std::thread::spawn(move || {
                    for u in urls {
                        handle_url(&handle, &u);
                    }
                });
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            reachable,
            resolve_site,
            start_sso,
            login_password,
            ws_call,
            get_session,
            switch_account,
            take_sso_error,
            logout,
            download_file,
            default_download_dir,
            download_dir,
            pick_download_dir,
            reset_download_dir,
            screenshot_mode,
            is_mobile,
            natural_scroll,
            open_external,
            open_authed,
            open_downloads_dir,
            check_update,
            can_self_update,
            download_update,
            install_update,
            install_permission,
            request_install_permission,
            list_downloads,
            delete_downloads,
            open_local,
            open_picked,
            drag_file,
            reveal_file,
            fetch_content,
            upload_draft_file
        ])
        .build(tauri::generate_context!())
        .expect("error while building Zenith")
        .run(|_, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                if let Some(d) = fresh_dir() {
                    let _ = std::fs::remove_dir_all(d);   // `--fresh`: leave nothing behind
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{callback_matches, clean_name, clear_pending, normalize_site, part_path, parse_ver, read_pending, require_https, same_origin, save_pending, uploaded_itemid, place_for, Accounts, DlEntry, Session, OPENABLE};
    #[test]
    fn site_address_cleanup() {
        for (typed, want) in [
            ("moodle.uni.edu", "https://moodle.uni.edu"),
            ("HTTPS://moodle.uni.edu", "https://moodle.uni.edu"),
            ("Https://Moodle.uni.edu/", "https://Moodle.uni.edu"),
            ("https://moodle.uni.edu/?lang=it", "https://moodle.uni.edu"),
            ("https://moodle.uni.edu/#top", "https://moodle.uni.edu"),
            ("https://moodle.uni.edu/my/", "https://moodle.uni.edu"),
            ("https://moodle.uni.edu/login/index.php", "https://moodle.uni.edu"),
            ("https://moodle.uni.edu/mycampus", "https://moodle.uni.edu/mycampus"),
            ("uni.edu/moodle/course/view.php?id=3", "https://uni.edu/moodle"),
        ] {
            assert_eq!(normalize_site(typed), want, "{typed}");
        }
        assert!(require_https(&normalize_site("ftp://moodle.uni.edu")).is_err());
    }
    #[test]
    fn version_compare() {
        assert!(parse_ver("v0.2.4") > parse_ver("0.2.3"));
        assert!(parse_ver("0.10.0") > parse_ver("0.9.9"));
        assert!(parse_ver("0.2.3") == parse_ver("v0.2.3"));
    }
    #[test]
    fn programs_and_macros_are_not_opened() {
        for ext in ["pdf", "docx", "xlsx", "odt", "mp4", "zip"] {
            assert!(OPENABLE.contains(&ext), "{ext}");
        }
        for ext in ["exe", "bat", "sh", "js", "docm", "xlsm", "pptm", "chm", "svg", "jar"] {
            assert!(!OPENABLE.contains(&ext), "{ext}");
        }
    }
    #[test]
    fn file_names_are_safe_on_windows() {
        assert_eq!(clean_name("CON.txt"), "_CON.txt");
        assert_eq!(clean_name("lpt9"), "_lpt9");
        assert_eq!(clean_name("a. "), "a");
        assert_eq!(clean_name(".."), "_");
        assert_eq!(clean_name("a/b:c"), "a_b_c");
    }
    #[test]
    fn sites_do_not_share_saved_files() {
        let (dir, parts) = (std::path::Path::new("/d"), ["NET".to_string(), "1".to_string()]);
        let entry = |path: &str, site: &str| DlEntry { path: path.into(), course: "NET/1".into(), name: "a.pdf".into(), size: 1, at: 1, site: site.into() };
        let at = |m: &[DlEntry], site| place_for(m, dir, site, &parts, "a.pdf");
        let (usual, own) = (dir.join("NET/1/a.pdf"), dir.join("b.edu_x/NET/1/a.pdf"));
        assert_eq!(at(&[], "https://a.edu"), usual);
        let mut m = vec![entry("/d/NET/1/a.pdf", "https://a.edu")];
        assert_eq!(at(&m, "https://a.edu"), usual);
        assert_eq!(at(&m, "https://b.edu/x"), own);
        m[0] = entry("/d/b.edu_x/NET/1/a.pdf", "https://b.edu/x"); // still found after the other site's copy is deleted
        assert_eq!(at(&m, "https://b.edu/x"), own);
        // a list written by 0.2.7 has no site, and its files are still found
        let old: Vec<DlEntry> = serde_json::from_str(r#"[{"path":"/d/NET/1/a.pdf","course":"NET/1","name":"a.pdf","size":1,"at":1}]"#).unwrap();
        assert_eq!(at(&old, "https://a.edu"), usual);
    }
    #[test]
    fn each_transfer_gets_its_own_part_file() {
        let p = std::path::Path::new("/tmp/report.pdf");
        let a = part_path(p);
        assert_ne!(a, part_path(p));
        assert!(a.to_string_lossy().starts_with("/tmp/report.pdf."));
        assert!(a.to_string_lossy().ends_with(".part"));
    }
    #[test]
    fn origin_check() {
        let site = "https://moodle.uni.edu/mycampus";
        assert!(same_origin(site, "https://moodle.uni.edu/webservice/pluginfile.php/1/a.pdf"));
        assert!(same_origin(site, "https://moodle.uni.edu:443/x"));
        assert!(!same_origin(site, "https://moodle.uni.edu.evil.com/x"));
        assert!(!same_origin(site, "https://moodle.uni.edu@evil.com/x"));
        assert!(!same_origin(site, "http://moodle.uni.edu/x"));
        assert!(!same_origin(site, "not a url"));
    }
    #[test]
    fn upload_response() {
        use serde_json::json;
        assert_eq!(
            uploaded_itemid(&json!([{"itemid": 42, "filename": "a.pdf"}])),
            Ok(42u64)
        );
        assert_eq!(
            uploaded_itemid(&json!([{"itemid": 7, "error": "File already exists"}])),
            Err("File already exists".to_string())
        );
        assert_eq!(
            uploaded_itemid(&json!({"exception": "webservice_access_exception", "message": "Access control exception"})),
            Err("Access control exception".to_string())
        );
    }
    #[test]
    fn pending_login_survives_a_restart() {
        let dir = std::env::temp_dir().join(format!("zenith-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(read_pending(&dir), None); // nothing started yet
        save_pending(&dir, "https://moodle.uni.edu/mycampus", "https://moodle.uni.edu", "abc123").unwrap();
        assert_eq!(
            read_pending(&dir),
            Some(("https://moodle.uni.edu/mycampus".into(), "https://moodle.uni.edu".into(), "abc123".into()))
        );
        clear_pending(&dir);
        assert_eq!(read_pending(&dir), None); // one attempt answers one callback
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn pending_login_expires() {
        let dir = std::env::temp_dir().join(format!("zenith-expire-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("sso_pending.json");
        std::fs::write(&f, "https://moodle.uni.edu\nhttps://moodle.uni.edu\nabc123").unwrap();
        assert_eq!(read_pending(&dir), None); // an older version's file has no timestamp
        let old = super::now_secs() - super::PENDING_TTL - 1;
        std::fs::write(&f, format!("https://moodle.uni.edu\nhttps://moodle.uni.edu\nabc123\n{old}")).unwrap();
        assert_eq!(read_pending(&dir), None);
        assert!(!f.exists()); // an expired attempt is cleared, not left around
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn callback_accepts_the_site_wwwroot() {
        let passport = "abc123";
        let signature = format!("{:x}", md5::compute(format!("https://canonical.example{passport}")));
        assert!(callback_matches(&signature, "https://typed.example", "https://canonical.example", passport));
        assert!(callback_matches(&signature, "https://canonical.example", "https://canonical.example", passport));
        assert!(!callback_matches(&signature, "https://typed.example", "https://other.example", passport));
        assert!(!callback_matches("not-a-signature", "https://typed.example", "https://canonical.example", passport));
    }
    #[test]
    fn https_only() {
        assert!(require_https("https://moodle.uni.edu").is_ok());
        assert!(require_https("http://moodle.uni.edu").is_err());
        assert!(require_https("ftp://moodle.uni.edu").is_err());
    }
    #[test]
    fn accounts_switch_and_sign_out() {
        let new = |site: &str, token: &str| Session { site: site.into(), token: token.into(), private_token: None };
        // a login saved by 0.2.7 or earlier
        let mut a = Accounts::parse(r#"{"site":"https://stem.edu","token":"t1","private_token":"p1"}"#);
        let stem = a.current().unwrap().id();
        a.add(new("https://erasmus.edu", "t2"));
        let erasmus = a.current().unwrap().id();
        assert_ne!(stem, erasmus);
        a.add(new("https://stem.edu", "t1")); // signing in again is not a second account
        assert_eq!((a.list.len(), a.active), (2, 0));
        assert_eq!(a.current().unwrap().private_token.as_deref(), Some("p1"));
        assert!(a.select(&erasmus) && !a.select("gone"));
        let mut a = Accounts::parse(&serde_json::to_string(&a).unwrap());
        assert_eq!(a.current().unwrap().id(), erasmus);
        a.remove(&stem); // another account leaves: the active one stays
        assert_eq!(a.current().unwrap().id(), erasmus);
        a.remove(&stem); // twice does no harm
        a.remove(&erasmus);
        assert!(a.current().is_none());
        assert!(Accounts::parse("garbage").list.is_empty());
    }
    #[cfg(not(target_os = "android"))]
    #[test]
    fn session_fallback_file_is_private() {
        let dir = std::env::temp_dir().join(format!("zenith-secret-{}", std::process::id()));
        let p = dir.join("session.json");
        assert_eq!(super::secret::load_file(&p), None);
        super::secret::save_file(&p, "{\"token\":\"new\"}").unwrap();
        super::secret::save_file(&p, "{\"token\":\"newer\"}").unwrap(); // no stale tail
        assert_eq!(super::secret::load_file(&p), Some("{\"token\":\"newer\"}".into()));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(&p).unwrap().permissions().mode() & 0o777, 0o600);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
