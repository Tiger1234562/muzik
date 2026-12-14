//! Tide's native audio engine for Windows.
//!
//! Decodes with symphonia (with gapless trimming), resamples with rubato only when the file's rate
//! differs from the output device, applies EQ / loudness gain / a soft limiter, and plays through cpal
//! (WASAPI). The next track is preloaded so songs follow each other without a gap, or overlap with a
//! crossfade / AutoMix. The page talks to it through Tauri commands and gets "pl" events back.

use rubato::{FftFixedIn, Resampler};
use serde::Serialize;
use std::collections::VecDeque;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::{MediaSource, MediaSourceStream};
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;

// ------------------------------------------------------------------ public API

pub enum Input {
    Path(String),
    Bytes(Vec<u8>, String), // data, file extension hint
}

pub struct TrackReq {
    pub id: String,
    pub input: Input,
    pub gain_db: f32,
    pub dur_hint: f64,
}

pub enum Cmd {
    Load { req: TrackReq, start: f64, play: bool, follow: bool },
    Preload(Option<TrackReq>),
    Play,
    Pause,
    Seek(f64),
    Gain { id: String, db: f32 },
    Eq { on: bool, gains: Vec<f32>, preamp_db: f32 },
    Xfade(f32), // 0 = gapless, >0 seconds, <0 = AutoMix
    Tick(u64),
    Stop,
}

#[derive(Serialize, Clone)]
pub struct Ev {
    pub k: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prev: Option<String>,
    pub t: f64,
    pub d: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub msg: Option<String>,
}

impl Ev {
    fn new(k: &'static str) -> Self {
        Ev { k, id: None, prev: None, t: 0.0, d: 0.0, msg: None }
    }
}

/// Handle kept in Tauri state; commands go to the engine thread.
pub struct Engine {
    tx: Mutex<Sender<Cmd>>,
    pub volume: Arc<AtomicU32>,
}

impl Engine {
    pub fn start(emit: impl Fn(Ev) + Send + 'static) -> Engine {
        let (tx, rx) = mpsc::channel();
        let volume = Arc::new(AtomicU32::new(1.0f32.to_bits()));
        let v2 = volume.clone();
        std::thread::Builder::new()
            .name("tide-audio".into())
            .spawn(move || run(rx, v2, Box::new(emit)))
            .expect("audio thread");
        Engine { tx: Mutex::new(tx), volume }
    }
    pub fn send(&self, c: Cmd) {
        if let Ok(tx) = self.tx.lock() {
            let _ = tx.send(c);
        }
    }
    pub fn set_volume(&self, v: f32) {
        self.volume.store(v.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
    }
}

// ------------------------------------------------------------------ decoding

const CH: usize = 2; // the engine works in stereo; the device mapping happens in the callback

struct Source {
    id: String,
    format: Box<dyn FormatReader>,
    decoder: Box<dyn Decoder>,
    track_id: u32,
    tb: Option<symphonia::core::units::TimeBase>,
    in_rate: u32,
    out_rate: u32,
    rs: Option<Rs>,
    pending: VecDeque<f32>, // interleaved stereo at out_rate
    dur: f64,
    decoded_frames: u64, // in source frames, since start/seek
    base: f64,           // seconds at decoded_frames == 0
    eof: bool,
    gain: f32,
    lead_trim: bool, // AutoMix: skip silence at the start of an incoming track
}

struct Rs {
    r: FftFixedIn<f32>,
    acc: [Vec<f32>; CH],
    skip: usize, // resampler delay to drop at the start
    flushed: bool,
}

fn open(req: &TrackReq, out_rate: u32) -> Result<Source, String> {
    let mut hint = Hint::new();
    let src: Box<dyn MediaSource> = match &req.input {
        Input::Path(p) => {
            if let Some(ext) = std::path::Path::new(p).extension().and_then(|e| e.to_str()) {
                hint.with_extension(ext);
            }
            Box::new(std::fs::File::open(p).map_err(|e| format!("open: {e}"))?)
        }
        Input::Bytes(b, ext) => {
            if !ext.is_empty() {
                hint.with_extension(ext);
            }
            Box::new(Cursor::new(b.clone()))
        }
    };
    let mss = MediaSourceStream::new(src, Default::default());
    let fo = FormatOptions { enable_gapless: true, ..Default::default() };
    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &fo, &MetadataOptions::default())
        .map_err(|e| format!("unsupported: {e}"))?;
    let format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or("unsupported: no audio track")?;
    let decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("unsupported: {e}"))?;
    let in_rate = track.codec_params.sample_rate.unwrap_or(44100);
    let dur = match (track.codec_params.n_frames, track.codec_params.sample_rate) {
        (Some(n), Some(r)) if r > 0 => n as f64 / r as f64,
        _ => req.dur_hint,
    };
    let track_id = track.id;
    let tb = track.codec_params.time_base;
    let rs = make_rs(in_rate, out_rate);
    Ok(Source {
        id: req.id.clone(),
        format,
        decoder,
        track_id,
        tb,
        in_rate,
        out_rate,
        rs,
        pending: VecDeque::new(),
        dur: if dur > 0.0 { dur } else { req.dur_hint },
        decoded_frames: 0,
        base: 0.0,
        eof: false,
        gain: db_lin(req.gain_db),
        lead_trim: false,
    })
}

fn make_rs(in_rate: u32, out_rate: u32) -> Option<Rs> {
    if in_rate == out_rate {
        return None;
    }
    let r = FftFixedIn::<f32>::new(in_rate as usize, out_rate as usize, 1024, 2, CH).ok()?;
    let skip = r.output_delay();
    Some(Rs { r, acc: [Vec::new(), Vec::new()], skip, flushed: false })
}

fn db_lin(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

impl Source {
    /// Position in seconds of the audio produced so far (at the decoder side).
    fn decoded_secs(&self) -> f64 {
        self.base + self.decoded_frames as f64 / self.in_rate.max(1) as f64
    }

    fn remaining_secs(&self) -> f64 {
        if self.dur <= 0.0 {
            return f64::MAX;
        }
        (self.dur - self.decoded_secs()).max(0.0) + self.pending.len() as f64 / (CH as f64 * self.out_rate as f64)
    }

    fn seek(&mut self, secs: f64) -> bool {
        let to = SeekTo::Time { time: Time::from(secs.max(0.0)), track_id: Some(self.track_id) };
        let ok = match self.format.seek(SeekMode::Accurate, to) {
            Ok(s) => {
                self.base = match self.tb {
                    Some(tb) => {
                        let t = tb.calc_time(s.actual_ts);
                        t.seconds as f64 + t.frac
                    }
                    None => s.actual_ts as f64 / self.in_rate.max(1) as f64,
                };
                // Accurate seek lands at or before the target; drop the difference while decoding
                self.base = self.base.min(secs);
                true
            }
            Err(_) => false,
        };
        self.decoder.reset();
        self.decoded_frames = 0;
        self.pending.clear();
        self.eof = false;
        self.rs = make_rs(self.in_rate, self.out_rate);
        if ok {
            // skip decoded audio until we reach the requested time
            let target = secs;
            while !self.eof && self.decoded_secs() + 0.0005 < target {
                let before = self.decoded_secs();
                let frames = self.decode_raw();
                if frames.is_empty() {
                    if self.eof {
                        break;
                    }
                    continue;
                }
                let n = frames.len() / CH;
                let after = self.decoded_secs();
                if after > target {
                    // keep the tail of this packet
                    let keep_from = (((target - before) * self.in_rate as f64) as usize).min(n);
                    self.push_in(&frames[keep_from * CH..]);
                    break;
                }
            }
        }
        ok
    }

    /// Decode one packet into interleaved stereo at the source rate (empty on skip / eof).
    fn decode_raw(&mut self) -> Vec<f32> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(p) => p,
                Err(SymError::IoError(_)) | Err(SymError::ResetRequired) => {
                    self.eof = true;
                    return Vec::new();
                }
                Err(_) => {
                    self.eof = true;
                    return Vec::new();
                }
            };
            if packet.track_id() != self.track_id {
                continue;
            }
            match self.decoder.decode(&packet) {
                Ok(buf) => {
                    let spec = *buf.spec();
                    let n = buf.frames();
                    if n == 0 {
                        continue;
                    }
                    let mut sb = SampleBuffer::<f32>::new(buf.capacity() as u64, spec);
                    sb.copy_interleaved_ref(buf);
                    let ch = spec.channels.count().max(1);
                    let s = sb.samples();
                    let mut out = Vec::with_capacity(n * CH);
                    for f in 0..n {
                        let l = s[f * ch];
                        let r = if ch > 1 { s[f * ch + 1] } else { l };
                        out.push(l);
                        out.push(r);
                    }
                    self.decoded_frames += n as u64;
                    return out;
                }
                Err(SymError::DecodeError(_)) => continue,
                Err(_) => {
                    self.eof = true;
                    return Vec::new();
                }
            }
        }
    }

    /// Feed interleaved stereo at the source rate into the output queue (resampling if needed).
    fn push_in(&mut self, data: &[f32]) {
        match self.rs.as_mut() {
            None => self.pending.extend(data.iter().copied()),
            Some(rs) => {
                for f in data.chunks_exact(CH) {
                    rs.acc[0].push(f[0]);
                    rs.acc[1].push(f[1]);
                }
                loop {
                    let need = rs.r.input_frames_next();
                    if rs.acc[0].len() < need {
                        break;
                    }
                    let chunk: Vec<Vec<f32>> = rs.acc.iter_mut().map(|c| c.drain(..need).collect()).collect();
                    if let Ok(out) = rs.r.process(&chunk, None) {
                        emit_planar(&mut self.pending, &out, &mut rs.skip);
                    }
                }
            }
        }
    }

    fn flush_rs(&mut self) {
        if let Some(rs) = self.rs.as_mut() {
            if rs.flushed {
                return;
            }
            rs.flushed = true;
            let rest: Vec<Vec<f32>> = rs.acc.iter_mut().map(std::mem::take).collect();
            if let Ok(out) = rs.r.process_partial(Some(&rest), None) {
                emit_planar(&mut self.pending, &out, &mut rs.skip);
            }
            // push the delayed tail out of the filter
            let mut tail = rs.r.output_delay();
            while tail > 0 {
                match rs.r.process_partial::<Vec<f32>>(None, None) {
                    Ok(out) if !out.is_empty() && !out[0].is_empty() => {
                        let n = out[0].len().min(tail);
                        let cut: Vec<Vec<f32>> = out.iter().map(|c| c[..n].to_vec()).collect();
                        emit_planar(&mut self.pending, &cut, &mut rs.skip);
                        tail -= n;
                    }
                    _ => break,
                }
            }
        }
    }

    /// Fill up to `frames` frames of output (stereo, out_rate) into `dst`. Returns frames written.
    fn read(&mut self, dst: &mut Vec<f32>, frames: usize) -> usize {
        while self.pending.len() < frames * CH && !self.eof {
            let raw = self.decode_raw();
            if raw.is_empty() {
                continue;
            }
            if self.lead_trim {
                // AutoMix: drop near-silent audio at the start of the incoming song (max 4 s)
                let start = raw.chunks_exact(CH).position(|f| f[0].abs() > 0.003 || f[1].abs() > 0.003);
                match start {
                    Some(i) => {
                        self.lead_trim = false;
                        self.push_in(&raw[i * CH..]);
                    }
                    None => {
                        if self.decoded_secs() > 4.0 {
                            self.lead_trim = false;
                        }
                    }
                }
                continue;
            }
            self.push_in(&raw);
        }
        if self.eof {
            self.flush_rs();
        }
        let n = (self.pending.len() / CH).min(frames);
        let g = self.gain;
        dst.extend(self.pending.drain(..n * CH).map(|x| x * g));
        n
    }

    fn done(&self) -> bool {
        self.eof && self.pending.is_empty() && self.rs.as_ref().map(|r| r.flushed).unwrap_or(true)
    }
}

fn emit_planar(dst: &mut VecDeque<f32>, planar: &[Vec<f32>], skip: &mut usize) {
    if planar.is_empty() {
        return;
    }
    let n = planar[0].len();
    let from = (*skip).min(n);
    *skip -= from;
    for i in from..n {
        dst.push_back(planar[0][i]);
        dst.push_back(planar.get(1).map(|c| c[i]).unwrap_or(planar[0][i]));
    }
}

// ------------------------------------------------------------------ EQ + limiter

const BANDS: [(f32, u8); 10] = [(32.0, 1), (64.0, 0), (125.0, 0), (250.0, 0), (500.0, 0), (1000.0, 0), (2000.0, 0), (4000.0, 0), (8000.0, 0), (16000.0, 2)];

#[derive(Clone, Copy, Default)]
struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z: [[f32; 2]; CH],
}

impl Biquad {
    // RBJ audio EQ cookbook; kind 0 = peaking, 1 = low shelf, 2 = high shelf
    fn design(kind: u8, f0: f32, db: f32, fs: f32) -> Biquad {
        let a = 10f32.powf(db / 40.0);
        let w0 = 2.0 * std::f32::consts::PI * (f0.min(fs * 0.45)) / fs;
        let (cs, sn) = (w0.cos(), w0.sin());
        let (b0, b1, b2, a0, a1, a2);
        if kind == 0 {
            let alpha = sn / (2.0 * 1.41);
            b0 = 1.0 + alpha * a;
            b1 = -2.0 * cs;
            b2 = 1.0 - alpha * a;
            a0 = 1.0 + alpha / a;
            a1 = -2.0 * cs;
            a2 = 1.0 - alpha / a;
        } else {
            let alpha = sn / 2.0 * (2.0f32).sqrt();
            let sq = 2.0 * a.sqrt() * alpha;
            if kind == 1 {
                b0 = a * ((a + 1.0) - (a - 1.0) * cs + sq);
                b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cs);
                b2 = a * ((a + 1.0) - (a - 1.0) * cs - sq);
                a0 = (a + 1.0) + (a - 1.0) * cs + sq;
                a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cs);
                a2 = (a + 1.0) + (a - 1.0) * cs - sq;
            } else {
                b0 = a * ((a + 1.0) + (a - 1.0) * cs + sq);
                b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cs);
                b2 = a * ((a + 1.0) + (a - 1.0) * cs - sq);
                a0 = (a + 1.0) - (a - 1.0) * cs + sq;
                a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cs);
                a2 = (a + 1.0) - (a - 1.0) * cs - sq;
            }
        }
        Biquad { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z: [[0.0; 2]; CH] }
    }
    #[inline]
    fn run(&mut self, c: usize, x: f32) -> f32 {
        let y = self.b0 * x + self.z[c][0];
        self.z[c][0] = self.b1 * x - self.a1 * y + self.z[c][1];
        self.z[c][1] = self.b2 * x - self.a2 * y;
        y
    }
}

struct Eq {
    on: bool,
    gains: Vec<f32>,
    preamp: f32,
    filters: Vec<Biquad>,
}

impl Eq {
    fn rebuild(&mut self, fs: u32) {
        self.filters = if self.on {
            BANDS
                .iter()
                .zip(self.gains.iter().chain(std::iter::repeat(&0.0)))
                .filter(|(_, g)| g.abs() > 0.01)
                .map(|((f, k), g)| Biquad::design(*k, *f, *g, fs as f32))
                .collect()
        } else {
            Vec::new()
        };
    }
    fn process(&mut self, buf: &mut [f32]) {
        if !self.on {
            return;
        }
        let pre = self.preamp;
        for fr in buf.chunks_exact_mut(CH) {
            for (c, s) in fr.iter_mut().enumerate() {
                let mut x = *s * pre;
                for f in self.filters.iter_mut() {
                    x = f.run(c, x);
                }
                *s = x;
            }
        }
    }
}

#[inline]
fn soft_limit(x: f32) -> f32 {
    const T: f32 = 0.95;
    let a = x.abs();
    if a <= T {
        x
    } else {
        x.signum() * (T + (1.0 - T) * ((a - T) / (1.0 - T)).tanh())
    }
}

// ------------------------------------------------------------------ output (cpal)

struct Shared {
    buf: Mutex<VecDeque<f32>>,
    played: AtomicU64,
    paused: AtomicBool,
    failed: AtomicBool,
}

struct Output {
    _stream: cpal::Stream,
    rate: u32,
    dev_name: String,
}

fn open_output(shared: Arc<Shared>, volume: Arc<AtomicU32>) -> Result<Output, String> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    let host = cpal::default_host();
    let dev = host.default_output_device().ok_or("no output device")?;
    let dev_name = dev.name().unwrap_or_default();
    let sup = dev.default_output_config().map_err(|e| e.to_string())?;
    let fmt = sup.sample_format();
    let config: cpal::StreamConfig = sup.into();
    let rate = config.sample_rate.0;
    let out_ch = config.channels as usize;
    let err_shared = shared.clone();
    let on_err = move |_e: cpal::StreamError| err_shared.failed.store(true, Ordering::Relaxed);

    // pull stereo frames from the queue, apply volume, map to the device's channels
    fn fill<T: Copy>(data: &mut [T], out_ch: usize, sh: &Shared, vol: &AtomicU32, conv: impl Fn(f32) -> T) {
        let frames = data.len() / out_ch.max(1);
        let silence = conv(0.0);
        if sh.paused.load(Ordering::Relaxed) {
            data.iter_mut().for_each(|s| *s = silence);
            return;
        }
        let v = f32::from_bits(vol.load(Ordering::Relaxed));
        let mut q = match sh.buf.lock() {
            Ok(q) => q,
            Err(_) => {
                data.iter_mut().for_each(|s| *s = silence);
                return;
            }
        };
        let avail = (q.len() / CH).min(frames);
        for f in 0..frames {
            let (l, r) = if f < avail { (q.pop_front().unwrap_or(0.0), q.pop_front().unwrap_or(0.0)) } else { (0.0, 0.0) };
            let (l, r) = ((l * v).clamp(-1.0, 1.0), (r * v).clamp(-1.0, 1.0));
            let base = f * out_ch;
            match out_ch {
                1 => data[base] = conv((l + r) * 0.5),
                _ => {
                    data[base] = conv(l);
                    data[base + 1] = conv(r);
                    for c in 2..out_ch {
                        data[base + c] = silence;
                    }
                }
            }
        }
        drop(q);
        sh.played.fetch_add(avail as u64, Ordering::Relaxed);
    }

    let stream = match fmt {
        cpal::SampleFormat::F32 => {
            let (sh, vol) = (shared.clone(), volume.clone());
            dev.build_output_stream(&config, move |d: &mut [f32], _: &cpal::OutputCallbackInfo| fill(d, out_ch, &sh, &vol, |x| x), on_err, None)
        }
        cpal::SampleFormat::I16 => {
            let (sh, vol) = (shared.clone(), volume.clone());
            dev.build_output_stream(&config, move |d: &mut [i16], _: &cpal::OutputCallbackInfo| fill(d, out_ch, &sh, &vol, |x| (x.clamp(-1.0, 1.0) * 32767.0) as i16), on_err, None)
        }
        cpal::SampleFormat::U16 => {
            let (sh, vol) = (shared.clone(), volume.clone());
            dev.build_output_stream(&config, move |d: &mut [u16], _: &cpal::OutputCallbackInfo| fill(d, out_ch, &sh, &vol, |x| ((x.clamp(-1.0, 1.0) * 32767.0) + 32768.0) as u16), on_err, None)
        }
        cpal::SampleFormat::I32 => {
            let (sh, vol) = (shared.clone(), volume.clone());
            dev.build_output_stream(&config, move |d: &mut [i32], _: &cpal::OutputCallbackInfo| fill(d, out_ch, &sh, &vol, |x| (x.clamp(-1.0, 1.0) as f64 * 2147483647.0) as i32), on_err, None)
        }
        other => return Err(format!("sample format {other:?}")),
    }
    .map_err(|e| e.to_string())?;
    stream.play().map_err(|e| e.to_string())?;
    Ok(Output { _stream: stream, rate, dev_name })
}

fn default_dev_name() -> String {
    use cpal::traits::{DeviceTrait, HostTrait};
    cpal::default_host().default_output_device().and_then(|d| d.name().ok()).unwrap_or_default()
}

// ------------------------------------------------------------------ the engine loop

struct Marker {
    start: u64, // output frame index where this track becomes audible
    id: String,
    offset: f64, // track time at `start`
    dur: f64,
}

struct State {
    shared: Arc<Shared>,
    volume: Arc<AtomicU32>,
    out: Option<Output>,
    rate: u32,
    cur: Option<Source>,
    inc: Option<Source>,   // incoming track during a crossfade
    next_req: Option<TrackReq>,
    next: Option<Source>,  // preloaded next track
    written: u64,          // frames pushed into the queue so far
    markers: VecDeque<Marker>,
    xfade: f32,
    fade_pos: usize,
    fade_len: usize,
    eq: Eq,
    gains: Vec<(String, f32)>,
    tick: u64,
    last_tick: Instant,
    last_dev_check: Instant,
    shown: Option<String>, // track id the page currently shows
    ended_sent: bool,
    want_play: bool,
    quiet_run: usize, // AutoMix: consecutive near-silent frames at the end of the current song
    emit: Box<dyn Fn(Ev) + Send>,
    virt: bool, // tests: no device, frames are consumed by the test
}

fn run(rx: Receiver<Cmd>, volume: Arc<AtomicU32>, emit: Box<dyn Fn(Ev) + Send>) {
    let shared = Arc::new(Shared { buf: Mutex::new(VecDeque::new()), played: AtomicU64::new(0), paused: AtomicBool::new(true), failed: AtomicBool::new(false) });
    let mut st = State {
        shared: shared.clone(),
        volume: volume.clone(),
        out: None,
        rate: 48000,
        cur: None,
        inc: None,
        next_req: None,
        next: None,
        written: 0,
        markers: VecDeque::new(),
        xfade: 0.0,
        fade_pos: 0,
        fade_len: 0,
        eq: Eq { on: false, gains: vec![0.0; 10], preamp: 1.0, filters: Vec::new() },
        gains: Vec::new(),
        tick: 250,
        last_tick: Instant::now(),
        last_dev_check: Instant::now(),
        shown: None,
        ended_sent: false,
        want_play: false,
        quiet_run: 0,
        emit,
        virt: false,
    };
    st.ensure_output();
    loop {
        // commands
        let idle = st.cur.is_none() || st.shared.paused.load(Ordering::Relaxed);
        let cmd = if idle { rx.recv_timeout(Duration::from_millis(50)) } else { rx.recv_timeout(Duration::from_millis(5)) };
        match cmd {
            Ok(Cmd::Stop) => break,
            Ok(c) => {
                st.handle(c);
                while let Ok(c) = rx.try_recv() {
                    if let Cmd::Stop = c {
                        return;
                    }
                    st.handle(c);
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(_) => {}
        }
        st.check_device();
        st.fill();
        st.report();
    }
}

impl State {
    fn ensure_output(&mut self) {
        if self.out.is_some() {
            return;
        }
        self.shared.failed.store(false, Ordering::Relaxed);
        match open_output(self.shared.clone(), self.volume.clone()) {
            Ok(o) => {
                self.rate = o.rate;
                self.out = Some(o);
                self.eq.rebuild(self.rate);
            }
            Err(e) => {
                let mut ev = Ev::new("error");
                ev.msg = Some(format!("device: {e}"));
                (self.emit)(ev);
            }
        }
    }

    /// Follow the Windows default device (headphones plugged in, etc.) and recover from device errors.
    fn check_device(&mut self) {
        if self.last_dev_check.elapsed() < Duration::from_secs(2) && !self.shared.failed.load(Ordering::Relaxed) {
            return;
        }
        self.last_dev_check = Instant::now();
        let changed = self.out.as_ref().map(|o| o.dev_name != default_dev_name()).unwrap_or(true);
        if !changed && !self.shared.failed.load(Ordering::Relaxed) {
            return;
        }
        let pos = self.position();
        let old_rate = self.rate;
        self.out = None;
        self.ensure_output();
        if self.out.is_none() {
            return;
        }
        // restart the current song at the same spot on the new device
        if let Some((id, t, _)) = pos {
            let _ = old_rate;
            if let Some(cur) = self.cur.as_mut() {
                if cur.id == id {
                    cur.out_rate = self.rate;
                    cur.seek(t);
                    self.inc = None;
                    self.next = None;
                    self.reset_timeline(&id, t);
                    self.prepare_next();
                }
            }
        }
    }

    fn gain_for(&self, id: &str) -> f32 {
        self.gains.iter().rev().find(|(i, _)| i == id).map(|(_, g)| *g).unwrap_or(0.0)
    }

    fn clear_queue(&mut self) {
        if let Ok(mut q) = self.shared.buf.lock() {
            q.clear();
        }
        self.written = self.shared.played.load(Ordering::Relaxed);
    }

    fn reset_timeline(&mut self, id: &str, at: f64) {
        self.clear_queue();
        self.markers.clear();
        let dur = self.cur.as_ref().map(|c| c.dur).unwrap_or(0.0);
        self.markers.push_back(Marker { start: self.written, id: id.to_string(), offset: at, dur });
        self.fade_pos = 0;
        self.fade_len = 0;
        self.ended_sent = false;
        self.quiet_run = 0;
    }

    fn handle(&mut self, c: Cmd) {
        match c {
            Cmd::Load { mut req, start, play, follow } => {
                // after a gapless/crossfade switch the page asks for the song that is already playing
                let have = self.cur.as_ref().map(|c| c.id == req.id).unwrap_or(false) || self.inc.as_ref().map(|c| c.id == req.id).unwrap_or(false);
                if follow && have && start <= 0.0 && self.shown.as_deref() == Some(req.id.as_str()) {
                    {
                            self.shown = Some(req.id.clone());
                            self.ended_sent = false;
                            let d = self.markers.iter().find(|m| m.id == req.id).map(|m| m.dur).unwrap_or(0.0);
                            let mut ev = Ev::new("loaded");
                            ev.id = Some(req.id.clone());
                            ev.d = d;
                            (self.emit)(ev);
                            if play {
                                self.want_play = true;
                                self.shared.paused.store(false, Ordering::Relaxed);
                                let mut ev = Ev::new("playing");
                                ev.id = Some(req.id);
                                (self.emit)(ev);
                            }
                            return;
                    }
                }
                if !self.virt {
                    self.ensure_output();
                }
                req.gain_db = if req.gain_db != 0.0 { req.gain_db } else { self.gain_for(&req.id) };
                self.inc = None;
                self.next = None;
                match open(&req, self.rate) {
                    Ok(mut s) => {
                        if start > 0.0 {
                            s.seek(start);
                        }
                        let id = s.id.clone();
                        let d = s.dur;
                        self.cur = Some(s);
                        self.reset_timeline(&id, start.max(0.0));
                        self.shown = Some(id.clone());
                        let mut ev = Ev::new("loaded");
                        ev.id = Some(id.clone());
                        ev.d = d;
                        ev.t = start.max(0.0);
                        (self.emit)(ev);
                        self.want_play = play;
                        self.shared.paused.store(!play, Ordering::Relaxed);
                        if play {
                            let mut ev = Ev::new("playing");
                            ev.id = Some(id);
                            (self.emit)(ev);
                        }
                        self.prepare_next();
                    }
                    Err(msg) => {
                        self.cur = None;
                        self.reset_timeline("", 0.0);
                        self.shared.paused.store(true, Ordering::Relaxed);
                        let mut ev = Ev::new("error");
                        ev.id = Some(req.id);
                        ev.msg = Some(msg);
                        (self.emit)(ev);
                    }
                }
            }
            Cmd::Preload(req) => {
                self.next = None;
                self.next_req = req;
                self.prepare_next();
            }
            Cmd::Play => {
                if self.cur.is_some() {
                    self.ensure_output();
                    self.want_play = true;
                    self.shared.paused.store(false, Ordering::Relaxed);
                    let mut ev = Ev::new("playing");
                    ev.id = self.shown.clone();
                    (self.emit)(ev);
                }
            }
            Cmd::Pause => {
                self.want_play = false;
                self.shared.paused.store(true, Ordering::Relaxed);
                let mut ev = Ev::new("paused");
                ev.id = self.shown.clone();
                (self.emit)(ev);
            }
            Cmd::Seek(t) => {
                let shown = self.shown.clone();
                // seeking always applies to the song on screen
                if let Some(id) = shown {
                    let in_cur = self.cur.as_ref().map(|c| c.id == id).unwrap_or(false);
                    let in_inc = self.inc.as_ref().map(|c| c.id == id).unwrap_or(false);
                    if in_inc {
                        self.cur = self.inc.take();
                    }
                    if in_cur || in_inc {
                        if let Some(c) = self.cur.as_mut() {
                            c.lead_trim = false;
                            c.seek(t);
                        }
                        self.reset_timeline(&id, t);
                        self.prepare_next();
                        let mut ev = Ev::new("seeked");
                        ev.id = Some(id);
                        ev.t = t;
                        (self.emit)(ev);
                    }
                }
            }
            Cmd::Gain { id, db } => {
                self.gains.push((id.clone(), db));
                if self.gains.len() > 64 {
                    self.gains.remove(0);
                }
                for s in [self.cur.as_mut(), self.inc.as_mut(), self.next.as_mut()].into_iter().flatten() {
                    if s.id == id {
                        s.gain = db_lin(db);
                    }
                }
            }
            Cmd::Eq { on, gains, preamp_db } => {
                self.eq.on = on;
                self.eq.gains = gains;
                self.eq.preamp = db_lin(preamp_db);
                self.eq.rebuild(self.rate);
            }
            Cmd::Xfade(x) => self.xfade = x,
            Cmd::Tick(ms) => self.tick = ms.clamp(100, 2000),
            Cmd::Stop => {}
        }
    }

    fn prepare_next(&mut self) {
        if self.next.is_some() {
            return;
        }
        if let Some(r) = self.next_req.as_ref() {
            let req = TrackReq {
                id: r.id.clone(),
                input: match &r.input {
                    Input::Path(p) => Input::Path(p.clone()),
                    Input::Bytes(b, e) => Input::Bytes(b.clone(), e.clone()),
                },
                gain_db: if r.gain_db != 0.0 { r.gain_db } else { self.gain_for(&r.id) },
                dur_hint: r.dur_hint,
            };
            if let Ok(s) = open(&req, self.rate) {
                self.next = Some(s);
            }
        }
    }

    fn fade_secs(&self) -> f32 {
        if self.xfade < 0.0 {
            6.0
        } else {
            self.xfade
        }
    }

    /// Keep about 0.35 s of audio queued.
    fn fill(&mut self) {
        if self.cur.is_none() || (self.out.is_none() && !self.virt) || self.shared.paused.load(Ordering::Relaxed) {
            return;
        }
        let target = (self.rate as f64 * 0.35) as u64;
        let played = self.shared.played.load(Ordering::Relaxed);
        let mut guard = 0;
        while self.written.saturating_sub(played) < target && guard < 8 {
            guard += 1;
            let want = 2048usize;
            let mut buf: Vec<f32> = Vec::with_capacity(want * CH);
            let mut got = 0;
            if let Some(cur) = self.cur.as_mut() {
                got = cur.read(&mut buf, want);
            }
            // AutoMix: watch for a quiet ending
            if self.xfade < 0.0 && got > 0 {
                let rem = self.cur.as_ref().map(|c| c.remaining_secs()).unwrap_or(f64::MAX);
                let loud = buf.iter().fold(0f32, |m, x| m.max(x.abs()));
                if rem < 20.0 && loud < 0.02 {
                    self.quiet_run += got;
                } else {
                    self.quiet_run = 0;
                }
            }
            // start a crossfade when the current song nears its end
            if self.inc.is_none() && self.next.is_some() {
                let fs = self.fade_secs();
                let rem = self.cur.as_ref().map(|c| c.remaining_secs()).unwrap_or(f64::MAX);
                let quiet_end = self.xfade < 0.0 && self.quiet_run as f64 / self.rate as f64 > 1.2;
                if fs > 0.0 && (rem <= fs as f64 || quiet_end) && rem < f64::MAX {
                    let mut n = self.next.take().unwrap();
                    if self.xfade < 0.0 {
                        n.lead_trim = true;
                    }
                    let len = if quiet_end { (self.rate as f32 * 2.5) as usize } else { ((rem as f32).min(fs) * self.rate as f32) as usize };
                    self.fade_len = len.max(1);
                    self.fade_pos = 0;
                    self.markers.push_back(Marker { start: self.written, id: n.id.clone(), offset: 0.0, dur: n.dur });
                    self.inc = Some(n);
                }
            }
            // mix the incoming song in
            if self.inc.is_some() {
                let mut ib: Vec<f32> = Vec::with_capacity(want * CH);
                let igot = self.inc.as_mut().unwrap().read(&mut ib, want);
                let frames = got.max(igot);
                buf.resize(frames * CH, 0.0);
                ib.resize(frames * CH, 0.0);
                for f in 0..frames {
                    let x = ((self.fade_pos + f) as f32 / self.fade_len as f32).min(1.0);
                    let (go, gi) = ((x * std::f32::consts::FRAC_PI_2).cos(), (x * std::f32::consts::FRAC_PI_2).sin());
                    for c in 0..CH {
                        buf[f * CH + c] = buf[f * CH + c] * go + ib[f * CH + c] * gi;
                    }
                }
                self.fade_pos += frames;
                got = frames;
                let cur_done = self.cur.as_ref().map(|c| c.done()).unwrap_or(true);
                if self.fade_pos >= self.fade_len || cur_done {
                    self.cur = self.inc.take();
                    self.fade_len = 0;
                    self.fade_pos = 0;
                    self.quiet_run = 0;
                    self.next_req = None;
                }
            } else if self.cur.as_ref().map(|c| c.done()).unwrap_or(false) {
                // gapless: continue straight into the preloaded song
                if let Some(mut n) = self.next.take() {
                    self.next_req = None;
                    let more = want.saturating_sub(got);
                    self.markers.push_back(Marker { start: self.written + got as u64, id: n.id.clone(), offset: 0.0, dur: n.dur });
                    if more > 0 {
                        got += n.read(&mut buf, more);
                    }
                    self.cur = Some(n);
                    self.quiet_run = 0;
                }
            }
            if got == 0 {
                break;
            }
            self.eq.process(&mut buf[..got * CH]);
            let boosted = self.eq.on || self.cur.as_ref().map(|c| c.gain > 1.001).unwrap_or(false) || self.inc.is_some();
            if boosted {
                buf[..got * CH].iter_mut().for_each(|x| *x = soft_limit(*x));
            }
            if let Ok(mut q) = self.shared.buf.lock() {
                q.extend(buf[..got * CH].iter().copied());
            }
            self.written += got as u64;
        }
    }

    /// (track id, seconds, duration) of what is audible right now.
    fn position(&self) -> Option<(String, f64, f64)> {
        let played = self.shared.played.load(Ordering::Relaxed);
        let m = self.markers.iter().rev().find(|m| m.start <= played).or(self.markers.front())?;
        if m.id.is_empty() {
            return None;
        }
        let t = m.offset + played.saturating_sub(m.start) as f64 / self.rate.max(1) as f64;
        Some((m.id.clone(), if m.dur > 0.0 { t.min(m.dur) } else { t }, m.dur))
    }

    fn report(&mut self) {
        let played = self.shared.played.load(Ordering::Relaxed);
        // drop markers that are fully in the past (keep the audible one)
        while self.markers.len() > 1 && self.markers[1].start <= played {
            self.markers.pop_front();
        }
        let pos = self.position();
        // a new song became audible (gapless / crossfade): tell the page the previous one ended
        if let Some((id, _, _)) = pos.as_ref() {
            if self.shown.as_deref() != Some(id.as_str()) && self.shown.is_some() {
                let mut ev = Ev::new("ended");
                ev.id = self.shown.clone();
                ev.prev = Some(id.clone()); // what plays now
                self.shown = Some(id.clone());
                (self.emit)(ev);
            }
        }
        // the last song finished and nothing follows
        let drained = self.written <= played;
        let cur_done = self.cur.as_ref().map(|c| c.done()).unwrap_or(false);
        if cur_done && drained && self.inc.is_none() && self.next.is_none() && !self.ended_sent && self.want_play {
            self.ended_sent = true;
            self.shared.paused.store(true, Ordering::Relaxed);
            let mut ev = Ev::new("ended");
            ev.id = self.shown.clone();
            (self.emit)(ev);
            return;
        }
        if self.last_tick.elapsed() >= Duration::from_millis(self.tick) {
            self.last_tick = Instant::now();
            if let Some((id, t, d)) = pos {
                if !self.shared.paused.load(Ordering::Relaxed) {
                    let mut ev = Ev::new("pos");
                    ev.id = Some(id);
                    ev.t = t;
                    ev.d = d;
                    (self.emit)(ev);
                }
            }
        }
    }
}

// ------------------------------------------------------------------ analysis (waveform, visualizer, loudness)

#[derive(Serialize, Default)]
pub struct Analysis {
    pub wave: Vec<u8>, // 240 bars
    pub viz: Vec<u8>,  // frames * 16 bands at 20 fps
    pub rms: f64,      // gated loudness, dBFS
    pub peak: f64,
    pub dur: f64,
}

pub fn analyze(input: Input) -> Result<Analysis, String> {
    let req = TrackReq { id: String::new(), input, gain_db: 0.0, dur_hint: 0.0 };
    let mut s = open(&req, 22050)?; // 22.05 kHz mono is plenty for bars and bands
    let mut mono: Vec<f32> = Vec::new();
    loop {
        let mut b = Vec::new();
        let n = s.read(&mut b, 8192);
        if n == 0 && s.done() {
            break;
        }
        if n == 0 && s.eof {
            break;
        }
        mono.extend(b.chunks_exact(CH).map(|f| (f[0] + f[1]) * 0.5));
        if mono.len() > 22050 * 60 * 20 {
            break; // 20 minutes is enough
        }
    }
    let sr = 22050f64;
    let n = mono.len();
    if n < 2048 {
        return Err("too short".into());
    }
    let mut out = Analysis { dur: n as f64 / sr, ..Default::default() };
    // waveform
    let w = 240usize;
    let seg = (n / w).max(1);
    let peaks: Vec<f32> = (0..w).map(|k| mono[k * seg..((k + 1) * seg).min(n)].iter().step_by(3).fold(0f32, |m, x| m.max(x.abs()))).collect();
    let pmax = peaks.iter().cloned().fold(0f32, f32::max).max(1e-6);
    out.peak = (pmax as f64 * 1000.0).round() / 1000.0;
    out.wave = peaks.iter().map(|p| (255.0 * (p / pmax).sqrt()).round() as u8).collect();
    // gated loudness (0.4 s blocks)
    let blk = (sr * 0.4) as usize;
    let es: Vec<f64> = mono.chunks(blk).filter(|c| c.len() == blk).map(|c| c.iter().step_by(2).map(|x| (*x as f64) * (*x as f64)).sum::<f64>() / (blk as f64 / 2.0)).collect();
    let g: Vec<f64> = es.iter().cloned().filter(|e| *e > 1e-5).collect();
    let mean = if g.is_empty() { 1e-9 } else { g.iter().sum::<f64>() / g.len() as f64 };
    out.rms = (10.0 * mean.log10() * 10.0).round() / 10.0;
    // visualizer bands: 1024-point FFT every 1/20 s, 16 log bands 40 Hz .. 11 kHz
    let f = 1024usize;
    let hop = (sr / 20.0) as usize;
    let frames = if n > f { (n - f) / hop } else { 0 };
    let win: Vec<f32> = (0..f).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (f - 1) as f32).cos()).collect();
    let edges: Vec<usize> = (0..=16).map(|b| ((40.0 * (11000f64 / 40.0).powf(b as f64 / 16.0)) / (sr / f as f64)).round().clamp(1.0, (f / 2) as f64) as usize).collect();
    let mut raw = vec![0f32; frames * 16];
    let mut bmax = [0f32; 16];
    let mut re = vec![0f32; f];
    let mut im = vec![0f32; f];
    for fr in 0..frames {
        let o = fr * hop;
        for i in 0..f {
            re[i] = mono[o + i] * win[i];
            im[i] = 0.0;
        }
        fft(&mut re, &mut im);
        for b in 0..16 {
            let (a, e) = (edges[b], edges[b + 1].max(edges[b] + 1));
            let sum: f32 = (a..e).map(|i| (re[i] * re[i] + im[i] * im[i]).sqrt()).sum();
            let v = (1.0 + sum / (e - a) as f32).log10();
            raw[fr * 16 + b] = v;
            if v > bmax[b] {
                bmax[b] = v;
            }
        }
    }
    out.viz = raw.iter().enumerate().map(|(i, v)| (255.0 * (v / bmax[i % 16].max(1e-6)).min(1.0)).round() as u8).collect();
    Ok(out)
}

fn fft(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let ang = -2.0 * std::f32::consts::PI / len as f32;
        let (wr, wi) = (ang.cos(), ang.sin());
        let half = len / 2;
        let mut i = 0;
        while i < n {
            let (mut cr, mut ci) = (1.0f32, 0.0f32);
            for k in 0..half {
                let (a, b) = (i + k, i + k + half);
                let xr = re[b] * cr - im[b] * ci;
                let xi = re[b] * ci + im[b] * cr;
                re[b] = re[a] - xr;
                im[b] = im[a] - xi;
                re[a] += xr;
                im[a] += xi;
                let t = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = t;
            }
            i += len;
        }
        len <<= 1;
    }
}

// ------------------------------------------------------------------ tests (offline rendering, no device)

#[cfg(test)]
mod tests {
    use super::*;

    fn render(paths: &[&str], rate: u32) -> Vec<(usize, f32)> {
        // decode songs back to back like the engine does (gapless) and report frame counts
        let mut out = Vec::new();
        for p in paths {
            let req = TrackReq { id: p.to_string(), input: Input::Path(p.to_string()), gain_db: 0.0, dur_hint: 0.0 };
            let mut s = open(&req, rate).expect("open");
            let mut total = 0usize;
            let mut peak = 0f32;
            loop {
                let mut b = Vec::new();
                let n = s.read(&mut b, 4096);
                peak = b.iter().fold(peak, |m, x| m.max(x.abs()));
                total += n;
                if n == 0 && s.done() {
                    break;
                }
            }
            out.push((total, peak));
        }
        out
    }

    #[test]
    fn decodes_and_resamples() {
        let p = std::env::var("TIDE_TEST_MP3").unwrap_or_else(|_| "/tmp/t/long.mp3".into());
        if !std::path::Path::new(&p).exists() {
            return;
        }
        let a = render(&[&p], 44100);
        let b = render(&[&p], 48000);
        let ratio = b[0].0 as f64 / a[0].0 as f64;
        assert!((ratio - 48000.0 / 44100.0).abs() < 0.01, "resampled length ratio {ratio}");
        assert!(a[0].1 > 0.01, "audio present");
    }

    fn virt_state(rate: u32, log: Arc<Mutex<Vec<(String, String, f64)>>>) -> State {
        let shared = Arc::new(Shared { buf: Mutex::new(VecDeque::new()), played: AtomicU64::new(0), paused: AtomicBool::new(true), failed: AtomicBool::new(false) });
        let l2 = log.clone();
        State {
            shared: shared.clone(), volume: Arc::new(AtomicU32::new(1f32.to_bits())), out: None, rate, cur: None, inc: None, next_req: None, next: None,
            written: 0, markers: VecDeque::new(), xfade: 0.0, fade_pos: 0, fade_len: 0,
            eq: Eq { on: false, gains: vec![0.0; 10], preamp: 1.0, filters: Vec::new() }, gains: Vec::new(), tick: 100000,
            last_tick: Instant::now(), last_dev_check: Instant::now(), shown: None, ended_sent: false, want_play: false, quiet_run: 0,
            emit: Box::new(move |e: Ev| if e.k != "pos" { l2.lock().unwrap().push((e.k.to_string(), e.id.unwrap_or_default(), 0.0)) }),
            virt: true,
        }
    }

    /// Simulates the sound card: returns (seconds played, silent gap frames while playing)
    fn play_for(st: &mut State, secs: f64, log: &Arc<Mutex<Vec<(String, String, f64)>>>, mut on_end: impl FnMut(&mut State, &str)) -> usize {
        let step = 1024usize;
        let mut gaps = 0;
        let steps = (secs * st.rate as f64 / step as f64) as usize;
        for _ in 0..steps {
            st.fill();
            let mut q = st.shared.buf.lock().unwrap();
            let avail = if st.shared.paused.load(Ordering::Relaxed) { 0 } else { (q.len() / CH).min(step) };
            if !st.shared.paused.load(Ordering::Relaxed) && avail < step && !st.ended_sent { gaps += step - avail; }
            for _ in 0..avail * CH { q.pop_front(); }
            drop(q);
            st.shared.played.fetch_add(avail as u64, Ordering::Relaxed);
            let before = log.lock().unwrap().len();
            st.report();
            let evs: Vec<_> = log.lock().unwrap()[before..].to_vec();
            for (k, id, _) in evs.iter() {
                if k == "ended" { on_end(st, id); }
            }
        }
        gaps
    }

    fn req(id: &str, p: &str) -> TrackReq { TrackReq { id: id.into(), input: Input::Path(p.into()), gain_db: 0.0, dur_hint: 0.0 } }

    #[test]
    fn gapless_and_crossfade() {
        let (a, b, c) = ("/tmp/t/long.mp3", "/tmp/t/beat.mp3", "/tmp/t/r1.mp3");
        if !std::path::Path::new(a).exists() { return; }
        for xf in [0.0f32, 3.0, -1.0] {
            let log = Arc::new(Mutex::new(Vec::new()));
            let mut st = virt_state(48000, log.clone());
            st.handle(Cmd::Xfade(xf));
            st.handle(Cmd::Load { req: req("A", a), start: 0.0, play: true, follow: false });
            st.handle(Cmd::Preload(Some(req("B", b))));
            let mut switched_at = None;
            let gaps = play_for(&mut st, 40.0, &log, |st, ended| {
                // what the page does: follow to the next song, then preload the one after it
                if ended == "A" {
                    switched_at = Some(st.shared.played.load(Ordering::Relaxed) as f64 / 48000.0);
                    st.handle(Cmd::Load { req: req("B", b), start: 0.0, play: true, follow: true });
                    st.handle(Cmd::Preload(Some(req("C", c))));
                } else if ended == "B" {
                    st.handle(Cmd::Load { req: req("C", c), start: 0.0, play: true, follow: true });
                    st.handle(Cmd::Preload(None));
                }
            });
            let ev: Vec<String> = log.lock().unwrap().iter().map(|(k, id, _)| format!("{k}:{id}")).collect();
            let t = switched_at.unwrap_or(-1.0);
            println!("xfade {xf}: switch at {t:.2}s, gaps {gaps} frames, events {ev:?}");
            assert!(ev.contains(&"ended:A".to_string()) && ev.contains(&"ended:B".to_string()), "both songs ended: {ev:?}");
            assert_eq!(ev.iter().filter(|e| e.starts_with("loaded")).count(), 3, "follow-ups must not reload: {ev:?}");
            if xf == 0.0 { assert!((t - 12.0).abs() < 0.3, "gapless switch at {t}"); }
            if xf == 3.0 { assert!((t - 9.0).abs() < 0.4, "crossfade starts 3 s early: {t}"); }
            assert!(gaps < 4096, "no gap between songs ({gaps} silent frames)");
        }
    }

    #[test]
    fn seek_and_pause() {
        let a = "/tmp/t/beat.mp3";
        if !std::path::Path::new(a).exists() { return; }
        let log = Arc::new(Mutex::new(Vec::new()));
        let mut st = virt_state(44100, log.clone());
        st.handle(Cmd::Load { req: req("A", a), start: 5.0, play: true, follow: false });
        play_for(&mut st, 1.0, &log, |_, _| {});
        let (_, t, d) = st.position().unwrap();
        assert!((t - 6.0).abs() < 0.2 && (d - 20.0).abs() < 0.5, "start at 5 s then 1 s played: t={t} d={d}");
        st.handle(Cmd::Seek(15.0));
        play_for(&mut st, 0.5, &log, |_, _| {});
        let (_, t, _) = st.position().unwrap();
        assert!((t - 15.5).abs() < 0.2, "seek: t={t}");
        st.handle(Cmd::Pause);
        play_for(&mut st, 1.0, &log, |_, _| {});
        let (_, t2, _) = st.position().unwrap();
        assert!((t2 - t).abs() < 0.05, "paused stays put: {t} -> {t2}");
    }

    #[test]
    fn edge_cases() {
        let (a, short) = ("/tmp/t/long.mp3", "/tmp/t/short.mp3");
        if !std::path::Path::new(a).exists() || !std::path::Path::new(short).exists() { return; }
        let log = Arc::new(Mutex::new(Vec::new()));
        let mut st = virt_state(48000, log.clone());
        // missing file and garbage bytes report an error instead of crashing
        st.handle(Cmd::Load { req: req("X", "/tmp/t/does-not-exist.mp3"), start: 0.0, play: true, follow: false });
        st.handle(Cmd::Load { req: TrackReq { id: "G".into(), input: Input::Bytes(vec![7u8; 5000], "mp3".into()), gain_db: 0.0, dur_hint: 0.0 }, start: 0.0, play: true, follow: false });
        let errs = log.lock().unwrap().iter().filter(|(k, _, _)| k == "error").count();
        assert_eq!(errs, 2, "{:?}", log.lock().unwrap());
        play_for(&mut st, 0.5, &log, |_, _| {});
        // a bad preload must not stop the current song
        st.handle(Cmd::Load { req: req("A", a), start: 0.0, play: true, follow: false });
        st.handle(Cmd::Preload(Some(req("Bad", "/tmp/t/nope.mp3"))));
        play_for(&mut st, 13.0, &log, |_, _| {});
        assert!(log.lock().unwrap().iter().any(|(k, id, _)| k == "ended" && id == "A"), "song ends normally");
        // seeking past the end finishes the song instead of hanging
        st.handle(Cmd::Load { req: req("A2", a), start: 0.0, play: true, follow: false });
        st.handle(Cmd::Seek(99.0));
        play_for(&mut st, 1.0, &log, |_, _| {});
        assert!(log.lock().unwrap().iter().any(|(k, id, _)| k == "ended" && id == "A2"), "seek past end ends: {:?}", log.lock().unwrap());
        // crossfade into a song shorter than the fade, then a load in the middle of a crossfade
        let log2 = Arc::new(Mutex::new(Vec::new()));
        let mut st2 = virt_state(44100, log2.clone());
        st2.handle(Cmd::Xfade(10.0));
        st2.handle(Cmd::Load { req: req("L", a), start: 0.0, play: true, follow: false });
        st2.handle(Cmd::Preload(Some(req("S", short))));
        let mut followed = false;
        play_for(&mut st2, 4.0, &log2, |_, _| {});
        let mid = st2.inc.is_some();
        st2.handle(Cmd::Load { req: req("N", a), start: 0.0, play: true, follow: false });
        assert!(st2.inc.is_none() && st2.cur.as_ref().unwrap().id == "N", "manual load cancels the crossfade (was fading: {mid})");
        st2.handle(Cmd::Preload(Some(req("S", short))));
        play_for(&mut st2, 14.0, &log2, |st, ended| { if ended == "N" { followed = true; st.handle(Cmd::Load { req: req("S", short), start: 0.0, play: true, follow: true }); st.handle(Cmd::Preload(None)); } });
        let ev: Vec<String> = log2.lock().unwrap().iter().map(|(k, id, _)| format!("{k}:{id}")).collect();
        assert!(followed && ev.contains(&"ended:S".to_string()), "short song after long fade still ends: {ev:?}");
        // EQ with big boosts never exceeds full scale
        let log3 = Arc::new(Mutex::new(Vec::new()));
        let mut st3 = virt_state(48000, log3.clone());
        st3.handle(Cmd::Eq { on: true, gains: vec![12.0; 10], preamp_db: 0.0 });
        st3.handle(Cmd::Load { req: req("B", "/tmp/t/beat.mp3"), start: 0.0, play: true, follow: false });
        st3.fill();
        let peak = st3.shared.buf.lock().unwrap().iter().fold(0f32, |m, x| m.max(x.abs()));
        assert!(peak <= 1.0001, "limiter keeps peaks under 0 dBFS: {peak}");
    }

    #[test]
    fn analysis_works() {
        let p = std::env::var("TIDE_TEST_MP3").unwrap_or_else(|_| "/tmp/t/beat.mp3".into());
        if !std::path::Path::new(&p).exists() {
            return;
        }
        let a = analyze(Input::Path(p)).expect("analyze");
        assert_eq!(a.wave.len(), 240);
        assert!(a.viz.len() % 16 == 0 && !a.viz.is_empty());
        assert!(a.rms < 0.0 && a.rms > -60.0, "rms {}", a.rms);
    }
}
