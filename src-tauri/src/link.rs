//! The connection between a computer and the user's phones, over the home network and nothing else.
//!
//! A phone scans a code that the computer shows. The code works once: it holds a random secret and the
//! public half of a key made for this one phone. With it both sides do a Noise handshake (the `snow`
//! crate), and from then on they know each other by keys that were never in the code or on the network.
//! Every exchange is a connection of its own: a handshake, one question, one answer.
//!
//! On the wire: a version, what it's for, 16 bytes that say which code or phone, then Noise messages with
//! their length in front. What's said is JSON, zipped.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use snow::{Builder, HandshakeState, TransportState};
use std::{
    fs, io,
    io::Read,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpStream, UdpSocket},
    time::timeout,
};

const VERSION: u8 = 1;
const PAIR: u8 = b'P';
const TALK: u8 = b'T';
const PAIRING: &str = "Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s";
const TALKING: &str = "Noise_IK_25519_ChaChaPoly_BLAKE2s";
const CODE: &str = "AMBREN1:";
/// The first one that's free. A phone that lost its computer asks for it on all of them.
pub const PORTS: [u16; 4] = [47321, 47322, 47323, 47324];
const FIND: &[u8] = b"ambren?";
const HERE: &[u8] = b"ambren!";
/// The most that's accepted, zipped and unzipped.
const MOST: usize = 64 << 20;
const MOST_TEXT: u64 = 512 << 20;
const PIECE: usize = 60_000;
const SHAKE: Duration = Duration::from_secs(6);

type Id = [u8; 16];
type Key = [u8; 32];

fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the system has no random numbers");
    bytes
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

fn noise(e: snow::Error) -> io::Error {
    bad(&e.to_string())
}

/// Keys and ids as text, for the files.
mod text {
    use super::*;
    use serde::{de::Error, Deserializer, Serializer};
    pub fn serialize<S: Serializer, const N: usize>(v: &[u8; N], s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&B64.encode(v))
    }
    pub fn deserialize<'de, D: Deserializer<'de>, const N: usize>(d: D) -> Result<[u8; N], D::Error> {
        let bytes = B64.decode(String::deserialize(d)?).map_err(D::Error::custom)?;
        bytes.try_into().map_err(|_| D::Error::custom("length"))
    }
}

/// Written completely or not at all.
fn save<T: Serialize>(file: &Path, value: &T) -> io::Result<()> {
    fs::create_dir_all(file.parent().unwrap_or(Path::new(".")))?;
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec(value)?)?;
    fs::rename(tmp, file)
}

/* ---------- messages ---------- */

async fn put(stream: &mut TcpStream, bytes: &[u8]) -> io::Result<()> {
    let mut all = Vec::with_capacity(bytes.len() + 2);
    all.extend((bytes.len() as u16).to_be_bytes());
    all.extend(bytes);
    stream.write_all(&all).await
}

async fn get(stream: &mut TcpStream) -> io::Result<Vec<u8>> {
    let mut bytes = vec![0; stream.read_u16().await? as usize];
    stream.read_exact(&mut bytes).await?;
    Ok(bytes)
}

/// A connection after the handshake.
struct Talk {
    stream: TcpStream,
    noise: TransportState,
}

impl Talk {
    async fn say(&mut self, value: &Value) -> io::Result<()> {
        let mut zip = GzEncoder::new(Vec::new(), Compression::fast());
        serde_json::to_writer(&mut zip, value)?;
        let bytes = zip.finish()?;
        let mut out = vec![0; PIECE + 16];
        let n = self.noise.write_message(&(bytes.len() as u32).to_be_bytes(), &mut out).map_err(noise)?;
        put(&mut self.stream, &out[..n]).await?;
        for piece in bytes.chunks(PIECE) {
            let n = self.noise.write_message(piece, &mut out).map_err(noise)?;
            put(&mut self.stream, &out[..n]).await?;
        }
        self.stream.flush().await
    }

    async fn piece(&mut self) -> io::Result<Vec<u8>> {
        let sealed = get(&mut self.stream).await?;
        let mut out = vec![0; sealed.len()];
        let n = self.noise.read_message(&sealed, &mut out).map_err(noise)?;
        out.truncate(n);
        Ok(out)
    }

    async fn hear(&mut self) -> io::Result<Value> {
        let size: [u8; 4] = self.piece().await?.try_into().map_err(|_| bad("size"))?;
        let size = u32::from_be_bytes(size) as usize;
        if size > MOST {
            return Err(bad("too large"));
        }
        let mut bytes = Vec::new();
        while bytes.len() < size {
            let piece = self.piece().await?;
            if piece.is_empty() {
                return Err(bad("empty"));
            }
            bytes.extend(piece);
        }
        let mut json = Vec::new();
        GzDecoder::new(&bytes[..]).take(MOST_TEXT).read_to_end(&mut json)?;
        Ok(serde_json::from_slice(&json)?)
    }
}

fn header(what: u8, id: &Id) -> Vec<u8> {
    [&[VERSION, what], &id[..]].concat()
}

/// The start of a handshake on either side. The header is part of it, so it can't be changed on the way.
fn shaking<'a>(what: u8, header: &'a [u8], key: &'a Key, psk: Option<&'a Key>) -> io::Result<Builder<'a>> {
    let pattern = if what == PAIR { PAIRING } else { TALKING };
    let mut b = Builder::new(pattern.parse().map_err(noise)?).local_private_key(key).map_err(noise)?.prologue(header).map_err(noise)?;
    if let Some(psk) = psk {
        b = b.psk(2, psk).map_err(noise)?;
    }
    Ok(b)
}

fn new_key() -> (Key, Key) {
    let pair = Builder::new(TALKING.parse().unwrap()).generate_keypair().expect("the system has no random numbers");
    (pair.private.try_into().unwrap(), pair.public.try_into().unwrap())
}

/// A name that's safe to show.
fn tidy(name: &str) -> String {
    let name: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    let name = name.trim();
    if name.is_empty() { "Phone".into() } else { name.into() }
}

/* ---------- the code ---------- */

struct Code {
    id: Id,
    public: Key,
    secret: Key,
    port: u16,
    hosts: Vec<Ipv4Addr>,
}

impl Code {
    fn write(&self) -> String {
        let mut bytes = [&self.id[..], &self.public, &self.secret, &self.port.to_be_bytes()].concat();
        self.hosts.iter().for_each(|h| bytes.extend(h.octets()));
        CODE.to_string() + &B64.encode(bytes)
    }

    fn read(text: &str) -> Option<Code> {
        let bytes = B64.decode(text.trim().strip_prefix(CODE)?).ok()?;
        let (fixed, hosts) = bytes.split_at_checked(82)?;
        if hosts.is_empty() || hosts.len() % 4 != 0 || hosts.len() > 40 {
            return None;
        }
        Some(Code {
            id: fixed[..16].try_into().ok()?,
            public: fixed[16..48].try_into().ok()?,
            secret: fixed[48..80].try_into().ok()?,
            port: u16::from_be_bytes(fixed[80..].try_into().ok()?),
            hosts: hosts.chunks(4).map(|h| Ipv4Addr::new(h[0], h[1], h[2], h[3])).collect(),
        })
    }
}

/// Addresses of this device on networks at home, the likeliest first.
fn addresses() -> Vec<if_addrs::Ifv4Addr> {
    let all = if_addrs::get_if_addrs().unwrap_or_default().into_iter();
    let mut own: Vec<_> = all
        .filter_map(|i| match i.addr {
            if_addrs::IfAddr::V4(a) if a.ip.is_private() => Some(a),
            _ => None,
        })
        .collect();
    own.sort_by_key(|a| match a.ip.octets() {
        [192, 168, 56, _] => 3, // VirtualBox
        [192, ..] => 0,
        [10, ..] => 1,
        _ => 2,
    });
    own.truncate(6);
    own
}

/* ---------- the computer's side ---------- */

#[cfg(any(desktop, test))]
pub mod host {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tokio::{net::TcpListener, sync::oneshot, sync::Semaphore, task::JoinHandle};

    pub const MOST_DEVICES: usize = 3;
    const VALID: Duration = Duration::from_secs(120);
    /// The page has to merge and save.
    const ANSWER: Duration = Duration::from_secs(40);

    #[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
    #[serde(rename_all = "lowercase")]
    enum Standing {
        On,
        /// Disconnected here. It's told so when it asks again.
        Gone,
        /// Lost. It's told to erase its library.
        Lost,
    }

    #[derive(Clone, Serialize, Deserialize)]
    struct Device {
        #[serde(with = "text")]
        id: Id,
        name: String,
        /// This computer's key for this device alone.
        #[serde(with = "text")]
        key: Key,
        /// The device's own, public half.
        #[serde(with = "text")]
        theirs: Key,
        since: u64,
        seen: u64,
        standing: Standing,
    }

    #[derive(Clone)]
    struct Offer {
        id: Id,
        key: Key,
        secret: Key,
        until: std::time::Instant,
    }

    /// What a device asks. Dropping `reply` tells it that it didn't work.
    pub struct Ask {
        pub device: String,
        pub message: Value,
        pub reply: oneshot::Sender<Value>,
    }

    pub enum News {
        /// The list of devices changed; with the name of a new one.
        Devices(Option<String>),
        Ask(Ask),
    }

    struct Inner {
        devices: Vec<Device>,
        offer: Option<Offer>,
        listening: Option<(u16, Vec<JoinHandle<()>>)>,
    }

    pub struct Host {
        file: PathBuf,
        inner: Mutex<Inner>,
        tell: Box<dyn Fn(News) + Send + Sync>,
        ports: Vec<u16>,
    }

    impl Host {
        pub fn new(file: PathBuf, tell: impl Fn(News) + Send + Sync + 'static) -> Arc<Host> {
            Host::on(PORTS.to_vec(), file, tell)
        }

        pub(super) fn on(ports: Vec<u16>, file: PathBuf, tell: impl Fn(News) + Send + Sync + 'static) -> Arc<Host> {
            let devices = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
            Arc::new(Host { file, inner: Mutex::new(Inner { devices, offer: None, listening: None }), tell: Box::new(tell), ports })
        }

        fn save(&self, inner: &Inner) {
            if let Err(e) = save(&self.file, &inner.devices) {
                eprintln!("Couldn’t save the connected devices: {e}");
            }
        }

        /// The connected ones, for Settings.
        pub fn devices(&self) -> Value {
            let inner = self.inner.lock().unwrap();
            let known = inner.devices.iter().filter(|d| d.standing != Standing::Gone);
            known.map(|d| json!({ "id": B64.encode(d.id), "name": d.name, "since": d.since, "seen": d.seen, "lost": d.standing == Standing::Lost })).collect()
        }

        /// Listens while there's someone to listen to, and only then.
        pub async fn sync(self: &Arc<Self>) -> Result<(), String> {
            let wanted = {
                let mut inner = self.inner.lock().unwrap();
                let wanted = inner.offer.is_some() || !inner.devices.is_empty();
                if !wanted {
                    if let Some((_, tasks)) = inner.listening.take() {
                        tasks.iter().for_each(JoinHandle::abort);
                    }
                }
                wanted && inner.listening.is_none()
            };
            if !wanted {
                return Ok(());
            }
            for &port in &self.ports {
                let Ok(tcp) = TcpListener::bind((Ipv4Addr::UNSPECIFIED, port)).await else { continue };
                let port = tcp.local_addr().map_err(|e| e.to_string())?.port();
                let udp = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, port)).await.ok();
                let mut tasks = vec![tokio::spawn(self.clone().listen(tcp))];
                tasks.extend(udp.map(|udp| tokio::spawn(self.clone().be_found(udp, port))));
                self.inner.lock().unwrap().listening = Some((port, tasks));
                return Ok(());
            }
            Err("Other programs are using the connection Ambren needs.".into())
        }

        /// Shows a new code; the one before it is worthless from now on. Null when there's no room for another device.
        pub async fn offer(self: &Arc<Self>) -> Result<Value, String> {
            let hosts: Vec<_> = addresses().iter().map(|a| a.ip).collect();
            self.offer_at(hosts).await
        }

        pub(super) async fn offer_at(self: &Arc<Self>, hosts: Vec<Ipv4Addr>) -> Result<Value, String> {
            if hosts.is_empty() {
                return Err("This computer isn’t on a network. Connect it to your Wi-Fi first.".into());
            }
            let (key, public) = new_key();
            let offer = Offer { id: random(), key, secret: random(), until: std::time::Instant::now() + VALID };
            {
                let mut inner = self.inner.lock().unwrap();
                if full(&inner) {
                    inner.offer = None;
                    return Ok(Value::Null);
                }
                inner.offer = Some(offer.clone());
            }
            self.sync().await?;
            let port = self.inner.lock().unwrap().listening.as_ref().map_or(0, |l| l.0);
            let code = Code { id: offer.id, public, secret: offer.secret, port, hosts }.write();
            Ok(json!({ "code": code, "seconds": VALID.as_secs() }))
        }

        pub async fn end_offer(self: &Arc<Self>) {
            self.inner.lock().unwrap().offer = None;
            let _ = self.sync().await;
        }

        /// Disconnects a device, and has it erase its library when it was lost.
        pub fn drop_device(&self, id: &str, lost: bool) {
            let mut inner = self.inner.lock().unwrap();
            for d in inner.devices.iter_mut().filter(|d| B64.encode(d.id) == id) {
                d.standing = if lost { Standing::Lost } else { Standing::Gone };
            }
            // Those that never came back to hear it.
            let old = now().saturating_sub(90 * 24 * 3600 * 1000);
            inner.devices.retain(|d| d.standing != Standing::Gone || d.seen > old);
            self.save(&inner);
        }

        async fn be_found(self: Arc<Self>, udp: UdpSocket, port: u16) {
            let mut bytes = [0; 64];
            loop {
                let Ok((n, from)) = udp.recv_from(&mut bytes).await else {
                    tokio::time::sleep(Duration::from_millis(200)).await; // Windows reports earlier failures here
                    continue;
                };
                let Some(id) = bytes[..n].strip_prefix(FIND) else { continue };
                if self.inner.lock().unwrap().devices.iter().any(|d| d.id == id) {
                    let _ = udp.send_to(&[HERE, id, &port.to_be_bytes()].concat(), from).await;
                }
            }
        }

        async fn listen(self: Arc<Self>, tcp: TcpListener) {
            let room = Arc::new(Semaphore::new(12));
            loop {
                let Ok((stream, _)) = tcp.accept().await else {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    continue;
                };
                let Ok(place) = room.clone().try_acquire_owned() else { continue };
                let host = self.clone();
                tokio::spawn(async move {
                    // What strangers send ends here, without an answer.
                    let _ = host.serve(stream).await;
                    drop(place);
                });
            }
        }

        async fn serve(&self, mut stream: TcpStream) -> io::Result<()> {
            let _ = stream.set_nodelay(true);
            let mut head = [0; 18];
            timeout(SHAKE, stream.read_exact(&mut head)).await??;
            let id: Id = head[2..].try_into().unwrap();
            match (head[0], head[1]) {
                (VERSION, PAIR) => self.pair(stream, &head, id).await,
                (VERSION, TALK) => self.talk(stream, &head, id).await,
                _ => Err(bad("version")),
            }
        }

        fn offered(&self, id: &Id) -> Option<Offer> {
            let inner = self.inner.lock().unwrap();
            inner.offer.clone().filter(|o| o.id == *id && o.until > std::time::Instant::now())
        }

        async fn pair(&self, mut stream: TcpStream, head: &[u8], id: Id) -> io::Result<()> {
            let offer = self.offered(&id).ok_or_else(|| bad("no such code"))?;
            let shake = shaking(PAIR, head, &offer.key, Some(&offer.secret))?.build_responder().map_err(noise)?;
            let (noise, theirs) = timeout(SHAKE, answer(&mut stream, shake)).await??;
            let mut talk = Talk { stream, noise };
            // Only who has the secret gets this far.
            let hello = timeout(SHAKE, talk.hear()).await??;
            let device = Device {
                id: random(),
                name: tidy(hello["name"].as_str().unwrap_or("")),
                key: offer.key,
                theirs,
                since: now(),
                seen: now(),
                standing: Standing::On,
            };
            let accepted = {
                let mut inner = self.inner.lock().unwrap();
                // Of two phones at once, the first one has it.
                let mine = inner.offer.as_ref().is_some_and(|o| o.id == id) && !full(&inner);
                if mine {
                    inner.offer = None;
                    inner.devices.push(device.clone());
                    self.save(&inner);
                }
                mine
            };
            if !accepted {
                return timeout(SHAKE, talk.say(&json!({ "used": true }))).await?;
            }
            let said = timeout(SHAKE, talk.say(&json!({ "id": B64.encode(device.id), "name": computer_name() }))).await;
            // The phone says that it has it. Without that, it's not connected.
            let heard = matches!(said, Ok(Ok(()))) && matches!(timeout(SHAKE, talk.hear()).await, Ok(Ok(_)));
            if !heard {
                let mut inner = self.inner.lock().unwrap();
                inner.devices.retain(|d| d.id != device.id);
                self.save(&inner);
            }
            (self.tell)(News::Devices(heard.then_some(device.name)));
            Ok(())
        }

        async fn talk(&self, mut stream: TcpStream, head: &[u8], id: Id) -> io::Result<()> {
            let device = self.inner.lock().unwrap().devices.iter().find(|d| d.id == id).cloned();
            let device = device.ok_or_else(|| bad("no such device"))?;
            let shake = shaking(TALK, head, &device.key, None)?.build_responder().map_err(noise)?;
            let (noise, theirs) = timeout(SHAKE, answer(&mut stream, shake)).await??;
            if theirs != device.theirs {
                return Err(bad("another key"));
            }
            let mut talk = Talk { stream, noise };
            let message = timeout(ANSWER, talk.hear()).await??;
            let bye = message["type"] == "bye";
            if device.standing != Standing::On || bye {
                let last = match device.standing {
                    Standing::Lost => json!({ "erase": true }),
                    _ => json!({ "gone": true }),
                };
                timeout(SHAKE, talk.say(&last)).await??;
                // It says when it's done, and then there's nothing left to remember.
                if bye || timeout(ANSWER, talk.hear()).await.is_ok_and(|r| r.is_ok()) {
                    let mut inner = self.inner.lock().unwrap();
                    inner.devices.retain(|d| d.id != id);
                    self.save(&inner);
                }
                (self.tell)(News::Devices(None));
                return Ok(());
            }
            let (reply, answer) = oneshot::channel();
            (self.tell)(News::Ask(Ask { device: B64.encode(id), message, reply }));
            let answer = match timeout(ANSWER, answer).await {
                Ok(Ok(value)) => value,
                _ => json!({ "failed": true }),
            };
            {
                let mut inner = self.inner.lock().unwrap();
                let at = now();
                if let Some(d) = inner.devices.iter_mut().find(|d| d.id == id) {
                    // Kept to the minute; a phone asks often.
                    let worth = at.saturating_sub(d.seen) > 60_000;
                    d.seen = at;
                    if worth {
                        self.save(&inner);
                    }
                }
            }
            timeout(ANSWER, talk.say(&answer)).await?
        }
    }

    fn full(inner: &Inner) -> bool {
        inner.devices.iter().filter(|d| d.standing == Standing::On).count() >= MOST_DEVICES
    }

    /// The computer's half of the handshake. Returns the other side's key too.
    async fn answer(stream: &mut TcpStream, mut shake: HandshakeState) -> io::Result<(TransportState, Key)> {
        let mut out = [0; 256];
        shake.read_message(&get(stream).await?, &mut out).map_err(noise)?;
        let theirs = shake.get_remote_static().and_then(|k| k.try_into().ok()).ok_or_else(|| bad("no key"))?;
        let n = shake.write_message(&[], &mut out).map_err(noise)?;
        put(stream, &out[..n]).await?;
        Ok((shake.into_transport_mode().map_err(noise)?, theirs))
    }

    fn computer_name() -> String {
        let name = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_default();
        if name.is_empty() { "Your computer".into() } else { tidy(&name) }
    }
}

/* ---------- the phone's side ---------- */

#[cfg(any(mobile, test))]
pub mod phone {
    use super::*;
    use std::{
        net::{IpAddr, SocketAddr},
        sync::Mutex,
    };

    #[derive(Clone, Serialize, Deserialize)]
    struct Computer {
        #[serde(with = "text")]
        id: Id,
        name: String,
        #[serde(with = "text")]
        key: Key,
        #[serde(with = "text")]
        theirs: Key,
        port: u16,
        hosts: Vec<Ipv4Addr>,
    }

    pub struct Phone {
        file: PathBuf,
        computer: Mutex<Option<Computer>>,
        ports: Vec<u16>,
    }

    const AWAY: &str = "Your computer can’t be reached.";

    impl Phone {
        pub fn new(file: PathBuf) -> Phone {
            Phone::on(PORTS.to_vec(), file)
        }

        pub(super) fn on(ports: Vec<u16>, file: PathBuf) -> Phone {
            let computer = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok());
            Phone { file, computer: Mutex::new(computer), ports }
        }

        /// The name of the computer it's connected to.
        pub fn computer(&self) -> Option<String> {
            self.computer.lock().unwrap().as_ref().map(|c| c.name.clone())
        }

        fn keep(&self, computer: Option<Computer>) -> io::Result<()> {
            match &computer {
                Some(c) => save(&self.file, c)?,
                None => match fs::remove_file(&self.file) {
                    Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                    _ => {}
                },
            }
            *self.computer.lock().unwrap() = computer;
            Ok(())
        }

        /// Connects with what the camera saw. Returns the computer's name.
        pub async fn join(&self, code: &str, name: &str) -> Result<String, String> {
            let code = Code::read(code).ok_or("That isn’t a code from Ambren. Open Settings on your computer, and choose Phone.")?;
            let (mut stream, _) = reach(&code.hosts, code.port).await.ok_or(
                "Your phone can’t reach the computer. Are both on the same Wi-Fi? If Windows asked whether Ambren may use the network, choose Allow.",
            )?;
            let old = "This code doesn’t work any more. Scan the one that’s on the screen now.";
            let (key, _) = new_key();
            let head = header(PAIR, &code.id);
            let shake = shaking(PAIR, &head, &key, Some(&code.secret)).and_then(|b| b.remote_public_key(&code.public).map_err(noise)?.build_initiator().map_err(noise));
            let noise = begin(&mut stream, &head, shake.map_err(|e| e.to_string())?).await.map_err(|_| old)?;
            let mut talk = Talk { stream, noise };
            let answer = timeout(SHAKE, async {
                talk.say(&json!({ "name": name })).await?;
                talk.hear().await
            });
            let answer = answer.await.map_err(|_| AWAY)?.map_err(|_| old)?;
            let id = answer["id"].as_str().and_then(|t| B64.decode(t).ok()).and_then(|b| b.try_into().ok()).ok_or(old)?;
            let name = tidy(answer["name"].as_str().unwrap_or(""));
            self.keep(Some(Computer { id, name: name.clone(), key, theirs: code.public, port: code.port, hosts: code.hosts })).map_err(|e| e.to_string())?;
            let told = timeout(SHAKE, talk.say(&json!({ "ok": true }))).await;
            if !matches!(told, Ok(Ok(()))) {
                let _ = self.keep(None);
                return Err(AWAY.into());
            }
            Ok(name)
        }

        /// One question and its answer. `erase` and `gone` mean that this phone isn't connected any more,
        /// and call for `done` on this same connection.
        pub async fn ask(&self, message: &Value) -> Result<Value, String> {
            self.ask_or(message, async {}).await
        }

        /// The same, with what has to happen when this phone was reported lost. The computer only hears
        /// that it's done after that.
        pub async fn ask_or(&self, message: &Value, erase: impl std::future::Future<Output = ()>) -> Result<Value, String> {
            let computer = self.computer.lock().unwrap().clone().ok_or("This phone isn’t connected to a computer.")?;
            let mut computer = computer;
            let (mut stream, at) = match reach(&computer.hosts, computer.port).await {
                Some(found) => found,
                None => self.find(&computer).await.ok_or(AWAY)?,
            };
            let head = header(TALK, &computer.id);
            let shake = shaking(TALK, &head, &computer.key, None).and_then(|b| b.remote_public_key(&computer.theirs).map_err(noise)?.build_initiator().map_err(noise));
            let noise = begin(&mut stream, &head, shake.map_err(|e| e.to_string())?).await.map_err(|_| AWAY)?;
            // It's really this computer, so next time it's tried here first.
            if let IpAddr::V4(ip) = at.ip() {
                if computer.hosts.first() != Some(&ip) || computer.port != at.port() {
                    computer.hosts.retain(|h| *h != ip);
                    computer.hosts.insert(0, ip);
                    computer.hosts.truncate(6);
                    computer.port = at.port();
                    let _ = self.keep(Some(computer.clone()));
                }
            }
            let mut talk = Talk { stream, noise };
            let answer = timeout(Duration::from_secs(60), async {
                talk.say(message).await?;
                talk.hear().await
            });
            let answer = answer.await.map_err(|_| AWAY)?.map_err(|_| AWAY)?;
            if answer["erase"] == true {
                erase.await;
            }
            if answer["erase"] == true || answer["gone"] == true {
                self.keep(None).map_err(|e| e.to_string())?;
                let _ = timeout(SHAKE, talk.say(&json!({ "ok": true }))).await;
            }
            if answer["failed"] == true {
                return Err("Your computer couldn’t answer. It’s tried again in a moment.".into());
            }
            Ok(answer)
        }

        /// Disconnects from here. The computer is told when it can be reached.
        pub async fn leave(&self) -> Result<(), String> {
            let _ = timeout(Duration::from_secs(8), self.ask(&json!({ "type": "bye" }))).await;
            self.keep(None).map_err(|e| e.to_string())
        }

        /// The computer has another address than before: asks the network where it is.
        async fn find(&self, computer: &Computer) -> Option<(TcpStream, SocketAddr)> {
            let udp = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).await.ok()?;
            udp.set_broadcast(true).ok()?;
            let question = [FIND, &computer.id].concat();
            let mut to = vec![Ipv4Addr::BROADCAST];
            to.extend(addresses().iter().filter_map(|a| a.broadcast));
            #[cfg(test)]
            to.push(Ipv4Addr::LOCALHOST);
            for _ in 0..2 {
                for ip in &to {
                    for port in &self.ports {
                        let _ = udp.send_to(&question, (*ip, *port)).await;
                    }
                }
                let mut bytes = [0; 64];
                let wait = async {
                    loop {
                        let Ok((n, from)) = udp.recv_from(&mut bytes).await else { continue };
                        let Some(port) = bytes[..n].strip_prefix(&[HERE, &computer.id].concat()[..]) else { continue };
                        let Ok(port) = port.try_into().map(u16::from_be_bytes) else { continue };
                        return SocketAddr::new(from.ip(), port);
                    }
                };
                if let Ok(at) = timeout(Duration::from_millis(900), wait).await {
                    let stream = timeout(Duration::from_secs(2), TcpStream::connect(at)).await.ok()?.ok()?;
                    return Some((stream, at));
                }
            }
            None
        }
    }

    /// The first address that answers.
    async fn reach(hosts: &[Ipv4Addr], port: u16) -> Option<(TcpStream, SocketAddr)> {
        let mut tries = tokio::task::JoinSet::new();
        for (i, host) in hosts.iter().enumerate() {
            let at = SocketAddr::new(IpAddr::V4(*host), port);
            tries.spawn(async move {
                tokio::time::sleep(Duration::from_millis(120 * i as u64)).await;
                let stream = timeout(Duration::from_millis(2500), TcpStream::connect(at)).await.ok()?.ok()?;
                Some((stream, at))
            });
        }
        while let Some(done) = tries.join_next().await {
            if let Ok(Some(found)) = done {
                return Some(found);
            }
        }
        None
    }

    async fn begin(stream: &mut TcpStream, head: &[u8], mut shake: HandshakeState) -> io::Result<TransportState> {
        let _ = stream.set_nodelay(true);
        let shaken = timeout(SHAKE, async {
            let mut out = [0; 256];
            stream.write_all(head).await?;
            let n = shake.write_message(&[], &mut out).map_err(noise)?;
            put(stream, &out[..n]).await?;
            shake.read_message(&get(stream).await?, &mut out).map_err(noise)
        });
        shaken.await??;
        shake.into_transport_mode().map_err(noise)
    }
}

#[cfg(test)]
mod tests {
    use super::{host::*, phone::*, *};
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };

    const HOME: Ipv4Addr = Ipv4Addr::LOCALHOST;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ambren-link-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    /// A computer that answers with what it was asked, and who asked.
    fn computer(dir: &Path, ports: Vec<u16>) -> Arc<Host> {
        Host::on(ports, dir.join("devices.json"), |news| {
            if let News::Ask(ask) = news {
                if ask.message["type"] != "silent" {
                    let _ = ask.reply.send(json!({ "heard": ask.message, "from": ask.device }));
                }
            }
        })
    }

    async fn code(host: &Arc<Host>) -> String {
        host.offer_at(vec![HOME]).await.unwrap()["code"].as_str().expect("a code").to_string()
    }

    fn many(host: &Host) -> usize {
        host.devices().as_array().unwrap().iter().filter(|d| d["lost"] == false).count()
    }

    fn lost(host: &Host) -> usize {
        host.devices().as_array().unwrap().len() - many(host)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_phone_connects_once_and_talks() {
        let dir = folder("talk");
        let host = computer(&dir, vec![0]);
        let phone = Phone::on(vec![], dir.join("computer.json"));
        let code = code(&host).await;
        phone.join(&code, "S24 \u{7}Ultra").await.unwrap();
        assert_eq!(host.devices()[0]["name"], "S24 Ultra");

        // Much more than fits in one message, and hard to zip.
        let long: String = (0..40_000).map(|_| B64.encode(random::<12>())).collect();
        let answer = phone.ask(&json!({ "text": long })).await.unwrap();
        assert_eq!(answer["heard"]["text"], long.as_str());
        assert_eq!(answer["from"], host.devices()[0]["id"]);

        // The code is used up, for others and for this phone.
        let other = Phone::on(vec![], dir.join("other.json"));
        assert!(other.join(&code, "Thief").await.is_err());
        assert_eq!(many(&host), 1);

        // Both remember each other.
        let again = Phone::on(vec![], dir.join("computer.json"));
        assert!(again.ask(&json!({})).await.is_ok());
        assert_eq!(many(&computer(&dir, vec![0])), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_new_code_ends_the_old_one() {
        let dir = folder("codes");
        let host = computer(&dir, vec![0]);
        let first = code(&host).await;
        let second = code(&host).await;
        let phone = Phone::on(vec![], dir.join("computer.json"));
        assert!(phone.join(&first, "x").await.is_err());
        assert!(phone.join("AMBREN1:abcd", "x").await.is_err());
        assert!(phone.join("https://example.com", "x").await.is_err());
        host.end_offer().await;
        assert!(phone.join(&second, "x").await.is_err());
        assert_eq!(phone.computer(), None);
        // The right place, but a secret that's off by a little.
        let mut forged = Code::read(&code(&host).await).unwrap();
        forged.secret[0] ^= 1;
        assert!(phone.join(&forged.write(), "x").await.is_err());
        assert_eq!(many(&host), 0);
        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn two_phones_with_one_code() {
        let dir = folder("race");
        for i in 0..10 {
            let host = computer(&dir.join(i.to_string()), vec![0]);
            let code = code(&host).await;
            let phones: Vec<_> = (0..4).map(|n| Phone::on(vec![], dir.join(format!("{i}-{n}.json")))).collect();
            let joined = tokio::join!(phones[0].join(&code, "a"), phones[1].join(&code, "b"), phones[2].join(&code, "c"), phones[3].join(&code, "d"));
            let ok = [joined.0, joined.1, joined.2, joined.3].iter().filter(|r| r.is_ok()).count();
            assert_eq!((ok, many(&host)), (1, 1));
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn three_phones_and_not_a_fourth() {
        let dir = folder("three");
        let host = computer(&dir, vec![0]);
        let phones: Vec<_> = (0..4).map(|n| Phone::on(vec![], dir.join(format!("{n}.json")))).collect();
        for phone in &phones[..3] {
            phone.join(&code(&host).await, "x").await.unwrap();
        }
        assert_eq!(host.offer_at(vec![HOME]).await.unwrap(), Value::Null);

        let first = host.devices()[0]["id"].as_str().unwrap().to_string();
        host.drop_device(&first, false);
        phones[3].join(&code(&host).await, "x").await.unwrap();
        assert_eq!(phones[0].ask(&json!({})).await.unwrap(), json!({ "gone": true }));
        assert_eq!(phones[0].computer(), None);
        assert!(phones[1].ask(&json!({})).await.is_ok() && phones[2].ask(&json!({})).await.is_ok());

        // A lost one hears that it has to erase, and only that one.
        let second = host.devices()[0]["id"].as_str().unwrap().to_string();
        host.drop_device(&second, true);
        assert_eq!(many(&host), 2);
        assert_eq!(lost(&host), 1);
        let erased = AtomicUsize::new(0);
        let message = json!({ "state": 1 });
        let answer = phones[1].ask_or(&message, async {
            assert_eq!(lost(&host), 1, "the computer doesn't think that it's done yet");
            erased.fetch_add(1, Ordering::SeqCst);
        });
        assert_eq!(answer.await.unwrap(), json!({ "erase": true }));
        assert_eq!(erased.load(Ordering::SeqCst), 1);
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert_eq!((lost(&host), many(&host), phones[1].computer()), (0, 2, None));
        let nothing = phones[2].ask_or(&message, async { panic!("only the lost one is erased") });
        assert!(nothing.await.unwrap()["erase"].is_null());
        assert!(phones[2].ask(&json!({})).await.unwrap()["erase"].is_null());

        phones[2].leave().await.unwrap();
        phones[3].leave().await.unwrap();
        assert_eq!(many(&host), 0);
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn strangers_get_nothing() {
        let dir = folder("stranger");
        let asked = Arc::new(AtomicUsize::new(0));
        let count = asked.clone();
        let host = Host::on(vec![0], dir.join("devices.json"), move |news| {
            if let News::Ask(ask) = news {
                count.fetch_add(1, Ordering::SeqCst);
                let _ = ask.reply.send(json!({ "ok": 1 }));
            }
        });
        let phone = Phone::on(vec![], dir.join("computer.json"));
        phone.join(&code(&host).await, "x").await.unwrap();
        // Everything the phone knows, except its own key.
        let mut stolen: Value = serde_json::from_slice(&fs::read(dir.join("computer.json")).unwrap()).unwrap();
        stolen["key"] = B64.encode(new_key().0).into();
        fs::write(dir.join("stolen.json"), stolen.to_string()).unwrap();
        assert!(Phone::on(vec![], dir.join("stolen.json")).ask(&json!({})).await.is_err());
        // Noise in the other sense.
        let port = stolen["port"].as_u64().unwrap() as u16;
        for junk in [&b"GET / HTTP/1.1\r\n\r\n"[..], &[1, b'T'], &[0; 5000]] {
            let mut s = TcpStream::connect((HOME, port)).await.unwrap();
            let _ = s.write_all(junk).await;
        }
        assert_eq!(asked.load(Ordering::SeqCst), 0);
        assert_eq!(phone.ask(&json!({})).await.unwrap()["ok"], 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn finds_a_computer_that_moved() {
        let dir = folder("moved");
        let ports = vec![47391, 47392];
        let host = computer(&dir, ports.clone());
        Phone::on(ports.clone(), dir.join("computer.json")).join(&code(&host).await, "x").await.unwrap();
        let read = || -> Value { serde_json::from_slice(&fs::read(dir.join("computer.json")).unwrap()).unwrap() };
        let right = read();
        let mut wrong = right.clone();
        wrong["port"] = 1.into();
        fs::write(dir.join("computer.json"), wrong.to_string()).unwrap();
        let phone = Phone::on(ports, dir.join("computer.json"));
        assert!(phone.ask(&json!({})).await.is_ok());
        assert_eq!(read()["port"], right["port"], "and remembers where it is");
        fs::remove_dir_all(dir).unwrap();
    }
}
