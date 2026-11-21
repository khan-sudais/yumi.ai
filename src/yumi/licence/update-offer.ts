// YUMI AI update offer: the "upd" part of the signed licence signal (set in the admin panel, Settings → YUMI AI updates).
// Read defensively: a missing or damaged offer means "no update offered"; it never affects the licence itself.

export interface UpdateOffer {
  /** Newest YUMI AI version the seller offers. */
  latest: string;
  /** npm file fingerprint (sha512-…) of yumi-ai@latest, looked up by the licence server when the admin saved it. */
  integrity: string;
  /** Versions below this must update before YUMI can be used (null = updating is voluntary). */
  min: string | null;
  notes_en: string | null;
  notes_zh: string | null;
}

const VERSION_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})(?:-([0-9A-Za-z.-]{1,20}))?$/;
const INTEGRITY_RE = /^sha512-[A-Za-z0-9+/]{86}==$/;

export function isYumiVersion(v: unknown): v is string {
  return typeof v === "string" && v.length <= 32 && VERSION_RE.test(v);
}

function comparePrerelease(a: string | undefined, b: string | undefined): number {
  if (a === b) return 0;
  if (a === undefined) return 1; // 1.1.0 is newer than 1.1.0-beta.1
  if (b === undefined) return -1;
  const pa = a.split(".");
  const pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1;
    } else if (nx !== ny) {
      return nx ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

/** Semver order for YUMI versions (both must pass isYumiVersion). Returns -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
  const ma = VERSION_RE.exec(a);
  const mb = VERSION_RE.exec(b);
  if (!ma || !mb) throw new Error("not a YUMI version");
  for (let i = 1; i <= 3; i++) {
    const d = Number(ma[i]) - Number(mb[i]);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return comparePrerelease(ma[4], mb[4]);
}

function note(v: unknown): string | null | undefined {
  if (v === null || v === undefined) return null;
  return typeof v === "string" && v.length <= 300 ? v : undefined;
}

export function readUpdateOffer(raw: unknown): UpdateOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  if (
    !isYumiVersion(u.latest) ||
    typeof u.integrity !== "string" ||
    !INTEGRITY_RE.test(u.integrity)
  )
    return null;
  const min =
    u.min === null || u.min === undefined ? null : isYumiVersion(u.min) ? u.min : undefined;
  const notesEn = note(u.notes_en);
  const notesZh = note(u.notes_zh);
  if (min === undefined || notesEn === undefined || notesZh === undefined) return null;
  if (min !== null && compareVersions(min, u.latest) > 0) return null;
  return { latest: u.latest, integrity: u.integrity, min, notes_en: notesEn, notes_zh: notesZh };
}
