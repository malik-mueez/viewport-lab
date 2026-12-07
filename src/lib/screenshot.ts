import JSZip from "jszip";
import type { Device } from "../data/devices";
import { useStore, type Shot } from "./store";

export async function browserShot(url: string, d: Device, opts: { fullPage: boolean; dpr: number; delay: number }): Promise<Blob> {
  const q = new URLSearchParams({
    url,
    width: String(d.width),
    height: String(d.height),
    dpr: String(opts.dpr),
    mobile: d.mobile ? "1" : "0",
    full: opts.fullPage ? "1" : "0",
    delay: String(opts.delay),
    scheme: useStore.getState().pageTheme,
  });
  const r = await fetch(`/__rdt/screenshot?${q}`);
  if (!r.ok) {
    const body = await r.json().catch(() => ({ error: r.statusText }));
    throw new Error(body.error || "Screenshot failed");
  }
  return r.blob();
}

// Tab capture: works without a server, captures exactly what's on screen (at current zoom).
let stream: MediaStream | null = null;
let video: HTMLVideoElement | null = null;

async function ensureStream() {
  if (stream && stream.getVideoTracks()[0]?.readyState === "live") return;
  const md = navigator.mediaDevices as MediaDevices & { getDisplayMedia(o: unknown): Promise<MediaStream> };
  stream = await md.getDisplayMedia({ video: { displaySurface: "browser", frameRate: 30 }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include" });
  video = document.createElement("video");
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  await new Promise((r) => setTimeout(r, 350));
  stream.getVideoTracks()[0].addEventListener("ended", () => { stream = null; video = null; });
}

export async function tabShot(el: HTMLElement): Promise<Blob> {
  await ensureStream();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const v = video!;
  const sx = v.videoWidth / window.innerWidth;
  const sy = v.videoHeight / window.innerHeight;
  const r = el.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(r.width * sx);
  canvas.height = Math.round(r.height * sy);
  canvas.getContext("2d")!.drawImage(v, r.left * sx, r.top * sy, r.width * sx, r.height * sy, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Capture failed"))), "image/png"));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const shotFilename = (s: Shot) => `${slug(s.label)}-${s.width}x${s.height}@${s.dpr}x.png`;

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function downloadAll(shots: Shot[]) {
  const zip = new JSZip();
  const used = new Set<string>();
  for (const s of shots) {
    let name = shotFilename(s);
    for (let i = 2; used.has(name); i++) name = shotFilename(s).replace(".png", `-${i}.png`);
    used.add(name);
    zip.file(name, s.blob);
  }
  downloadBlob(await zip.generateAsync({ type: "blob" }), `screenshots-${new Date().toISOString().slice(0, 10)}.zip`);
}

/** Capture one device: browser screenshot when the server supports it, otherwise tab capture of the element. */
export async function capture(url: string, d: Device, el: HTMLElement | null, label: string) {
  const st = useStore.getState();
  const dpr = st.shotOptions.dpr === "device" ? d.dpr : st.shotOptions.dpr;
  if (st.server.screenshot && /^https?:/.test(url)) {
    const blob = await browserShot(url, d, { fullPage: st.shotOptions.fullPage, dpr, delay: st.shotOptions.delay });
    st.addShot({ label, url, width: d.width, height: d.height, dpr, method: "browser", blob });
    return;
  }
  if (!el) throw new Error("Preview not visible");
  const blob = await tabShot(el);
  st.addShot({ label, url, width: d.width, height: d.height, dpr: 1, method: "tab", blob });
}
