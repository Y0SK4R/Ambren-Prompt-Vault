//! Reads a page the user saved as a link, and its icon.
//! This is the only code in the app that connects to the internet. It sends no cookies, runs nothing
//! from the page, and refuses local and private addresses, also after a redirect or a DNS lookup.
//! Besides pages it gets the speech model for voice typing (voice.rs), when asked to, and new versions
//! of the app (update.rs), unless that's turned off.

use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::{
    dns::{Addrs, Name, Resolve, Resolving},
    header::{ACCEPT, ACCEPT_LANGUAGE, CONTENT_TYPE, LOCATION},
    redirect::Policy,
    Client, Response,
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    net::{IpAddr, Ipv4Addr},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
use url::{Host, Url};

const MAX_HTML: usize = 1536 * 1024;
const MAX_ICON: usize = 256 * 1024;
const MAX_REDIRECTS: usize = 5;
const ICON_TYPES: [&str; 7] = [
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
];

#[derive(Serialize)]
pub struct Page {
    /// Where the page was found, after redirects.
    pub url: String,
    pub html: String,
}

/// An ordinary http(s) address without a user name or password in it.
pub fn web_url(text: &str) -> Option<Url> {
    let url = Url::parse(text).ok()?;
    let plain = url.username().is_empty() && url.password().is_none();
    (matches!(url.scheme(), "http" | "https") && url.host().is_some() && plain).then_some(url)
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    !(a == 0
        || a == 10
        || a == 127
        || a >= 224
        || (a == 100 && (64..128).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..32).contains(&b))
        || (a == 192 && b == 168))
}

fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_v4(v4),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => is_public_v4(v4),
            None => {
                let first = v6.segments()[0];
                // loopback and unspecified, unique local, link local, multicast
                !(v6.is_loopback() || v6.is_unspecified() || first & 0xfe00 == 0xfc00 || first & 0xffc0 == 0xfe80 || first & 0xff00 == 0xff00)
            }
        },
    }
}

pub fn is_public(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    match url.host() {
        Some(Host::Ipv4(ip)) => is_public_v4(ip),
        Some(Host::Domain(name)) => {
            let name = name.trim_end_matches('.').to_ascii_lowercase();
            let last = name.rsplit('.').next().unwrap_or("");
            name.contains('.') && !["localhost", "local", "internal", "lan", "home", "arpa"].contains(&last)
        }
        _ => false, // literal IPv6 addresses are never ordinary websites
    }
}

/// Looks names up as usual, but a public name that points into a private network is refused.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<_> = tokio::net::lookup_host((name.as_str(), 0)).await?.filter(|a| is_public_ip(a.ip())).collect();
            if found.is_empty() {
                return Err("no public address".into());
            }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

pub struct Fetcher {
    client: Client,
    allowed: fn(&Url) -> bool,
}

impl Fetcher {
    pub fn new() -> reqwest::Result<Self> {
        Self::with(is_public, Duration::from_secs(10))
    }

    fn with(allowed: fn(&Url) -> bool, timeout: Duration) -> reqwest::Result<Self> {
        let client = Client::builder()
            .redirect(Policy::none())
            .timeout(timeout)
            .dns_resolver(Arc::new(PublicOnly))
            .user_agent("Mozilla/5.0 (compatible; PromptVault)")
            .build()?;
        Ok(Fetcher { client, allowed })
    }

    /// Follows redirects one at a time so that every address is checked.
    async fn get(&self, url: &str, accept: &str) -> Option<(Url, Response)> {
        let mut url = web_url(url)?;
        for _ in 0..=MAX_REDIRECTS {
            if !(self.allowed)(&url) {
                return None;
            }
            let request = self.client.get(url.clone()).header(ACCEPT, accept).header(ACCEPT_LANGUAGE, "en;q=0.9,*;q=0.5");
            let res = request.send().await.ok()?;
            let next = res.headers().get(LOCATION).filter(|_| res.status().is_redirection());
            match next {
                Some(to) => url = url.join(to.to_str().ok()?).ok()?,
                None => return res.status().is_success().then_some((url, res)),
            }
        }
        None
    }

    pub async fn page(&self, url: &str) -> Option<Page> {
        let (url, res) = self.get(url, "text/html,application/xhtml+xml").await?;
        let kind = content_type(&res);
        if !kind.starts_with("text/html") && !kind.starts_with("application/xhtml+xml") {
            return None;
        }
        let (bytes, _) = body(res, MAX_HTML).await?;
        Some(Page { url: url.into(), html: decode(&bytes, &kind) })
    }

    /// The icon as a data: address, or an empty string.
    pub async fn icon(&self, url: &str) -> String {
        self.try_icon(url).await.unwrap_or_default()
    }

    async fn try_icon(&self, url: &str) -> Option<String> {
        let (_, res) = self.get(url, "image/*").await?;
        let kind = content_type(&res);
        let kind = kind.split(';').next()?.trim();
        if !ICON_TYPES.contains(&kind) {
            return None;
        }
        let (bytes, whole) = body(res, MAX_ICON).await?;
        (whole && !bytes.is_empty()).then(|| format!("data:{kind};base64,{}", STANDARD.encode(bytes)))
    }
}

/// Downloads a file that has to match its size and fingerprint. `what` names it in messages, and
/// `progress` gets a number from 0 to 1. Ok(false) when it was cancelled.
pub async fn save(url: &str, size: u64, sha256: &str, to: &Path, what: &str, cancel: &AtomicBool, progress: impl Fn(f64)) -> Result<bool, String> {
    let mut part = to.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    let result = async {
        fs::create_dir_all(to.parent().unwrap_or(to)).map_err(|e| e.to_string())?;
        let mut file = fs::File::create(&part).map_err(|e| e.to_string())?;
        let offline = || format!("Couldn’t download the {what}. Check your internet connection and try again.");
        let mut response = download(url).await.ok_or_else(offline)?;
        let (mut hash, mut done, mut told) = (Sha256::new(), 0u64, 0.0);
        while let Some(bytes) = response.chunk().await.map_err(|_| offline())? {
            if cancel.load(Ordering::SeqCst) {
                return Ok(false);
            }
            done += bytes.len() as u64;
            if done > size {
                break;
            }
            hash.update(&bytes);
            file.write_all(&bytes).map_err(|e| format!("Couldn’t save the {what}: {e}"))?;
            let now = done as f64 / size as f64;
            if now - told >= 0.005 {
                told = now;
                progress(now);
            }
        }
        let found: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if done != size || found != sha256 {
            return Err(format!("The {what} didn’t arrive in one piece. Please try again."));
        }
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        fs::rename(&part, to).map_err(|e| e.to_string())?;
        Ok(true)
    }
    .await;
    if !matches!(result, Ok(true)) {
        let _ = fs::remove_file(&part);
    }
    result
}

/// Something from an address that's part of the app. The caller checks what arrives.
pub async fn download(url: &str) -> Option<Response> {
    let client = Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(30))
        .user_agent("Mozilla/5.0 (compatible; PromptVault)")
        .build()
        .ok()?;
    client.get(url).send().await.ok()?.error_for_status().ok()
}

fn content_type(res: &Response) -> String {
    let value = res.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok());
    value.unwrap_or("").to_ascii_lowercase()
}

/// At most `max` bytes, and whether that was everything.
pub async fn body(mut res: Response, max: usize) -> Option<(Vec<u8>, bool)> {
    let mut out = Vec::new();
    while let Some(chunk) = res.chunk().await.ok()? {
        out.extend_from_slice(&chunk);
        if out.len() > max {
            out.truncate(max);
            return Some((out, false));
        }
    }
    Some((out, true))
}

fn charset(text: &str) -> Option<&str> {
    let rest = &text[text.find("charset=")? + 8..];
    let rest = rest.trim_start_matches(['"', '\'']);
    let end = rest.find(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_').unwrap_or(rest.len());
    Some(&rest[..end])
}

fn decode(bytes: &[u8], content_type: &str) -> String {
    let start = String::from_utf8_lossy(&bytes[..bytes.len().min(2048)]).to_ascii_lowercase();
    let name = charset(content_type).or_else(|| charset(&start)).unwrap_or("utf-8");
    let encoding = encoding_rs::Encoding::for_label(name.as_bytes()).unwrap_or(encoding_rs::UTF_8);
    encoding.decode(bytes).0.into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
        thread,
    };

    /// A tiny web server: `answer` gets the path and returns the raw response. None never answers.
    fn serve(answer: fn(&str) -> Option<Vec<u8>>) -> String {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", server.local_addr().unwrap());
        thread::spawn(move || {
            for stream in server.incoming() {
                let mut stream = stream.unwrap();
                let mut buf = [0; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).into_owned();
                let path = request.split(' ').nth(1).unwrap_or("").to_string();
                match answer(&path) {
                    Some(bytes) => drop(stream.write_all(&bytes)),
                    None => std::mem::forget(stream),
                }
            }
        });
        base
    }

    fn ok(kind: &str, body: &[u8]) -> Option<Vec<u8>> {
        let mut out = format!("HTTP/1.1 200 OK\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", body.len()).into_bytes();
        out.extend_from_slice(body);
        Some(out)
    }

    fn site(path: &str) -> Option<Vec<u8>> {
        match path {
            "/start" => Some(b"HTTP/1.1 302 Found\r\nlocation: /dir/page\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".to_vec()),
            "/loop" => Some(b"HTTP/1.1 302 Found\r\nlocation: /loop\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".to_vec()),
            "/dir/page" => ok("text/html; charset=utf-8", "<title>Café</title>".as_bytes()),
            "/latin" => ok("text/html", b"<meta charset=\"iso-8859-1\"><title>Caf\xe9</title>"),
            "/huge" => ok("text/html", &vec![b'x'; MAX_HTML + 5000]),
            "/pdf" => ok("application/pdf", b"%PDF"),
            "/icon" => ok("image/png", b"hi"),
            "/big-icon" => ok("image/png", &vec![1; MAX_ICON + 1]),
            "/slow" => None,
            _ => Some(b"HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".to_vec()),
        }
    }

    fn local() -> Fetcher {
        Fetcher::with(|_| true, Duration::from_millis(1500)).unwrap()
    }

    #[test]
    fn private_addresses_are_not_public() {
        for u in [
            "http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://10.0.0.1/", "http://172.20.1.1/", "http://192.168.0.1/",
            "http://169.254.169.254/", "http://[::1]/", "http://nas.local/", "http://router/", "ftp://a.com/", "http://a.localhost./",
        ] {
            assert!(!is_public(&Url::parse(u).unwrap()), "{u}");
        }
        for u in ["https://uiverse.io/", "http://172.33.1.1/"] {
            assert!(is_public(&Url::parse(u).unwrap()), "{u}");
        }
        for ip in ["::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"] {
            assert!(!is_public_ip(ip.parse().unwrap()), "{ip}");
        }
        assert!(is_public_ip("2606:4700::1111".parse().unwrap()));
    }

    #[test]
    fn only_web_addresses_are_accepted() {
        for u in ["javascript:alert(1)", "file:///c:/x", "https://user:pw@a.com/", "a.com", ""] {
            assert!(web_url(u).is_none(), "{u}");
        }
        assert!(web_url("https://a.com/x?y#z").is_some());
    }

    #[tokio::test]
    async fn follows_redirects_and_decodes() {
        let base = serve(site);
        let page = local().page(&format!("{base}/start")).await.unwrap();
        assert_eq!(page.url, format!("{base}/dir/page"));
        assert_eq!(page.html, "<title>Café</title>");
        assert!(local().page(&format!("{base}/latin")).await.unwrap().html.contains("Café"));
        assert_eq!(local().page(&format!("{base}/huge")).await.unwrap().html.len(), MAX_HTML);
    }

    #[tokio::test]
    async fn gives_up_quietly() {
        let base = serve(site);
        for path in ["/missing", "/pdf", "/loop", "/slow"] {
            assert!(local().page(&format!("{base}{path}")).await.is_none(), "{path}");
        }
    }

    #[tokio::test]
    async fn reads_icons() {
        let base = serve(site);
        assert_eq!(local().icon(&format!("{base}/icon")).await, "data:image/png;base64,aGk=");
        for path in ["/big-icon", "/dir/page", "/missing"] {
            assert_eq!(local().icon(&format!("{base}{path}")).await, "", "{path}");
        }
    }

    #[tokio::test]
    async fn never_visits_private_addresses() {
        let base = serve(site);
        assert!(Fetcher::new().unwrap().page(&format!("{base}/dir/page")).await.is_none());
        // The first address is allowed, the one it redirects to is not.
        let f = Fetcher::with(|u| u.path() == "/start", Duration::from_secs(2)).unwrap();
        assert!(f.page(&format!("{base}/start")).await.is_none());
    }
}
