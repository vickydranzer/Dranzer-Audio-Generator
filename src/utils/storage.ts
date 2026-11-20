import type { SpotProject, TakeRecord } from "../types/studio";

const DB_NAME = "cadence_studio_db";
const DB_VERSION = 1;
const STORE_TAKES = "takes";
const PROJECT_DRAFT_KEY = "cadence_studio_active_project_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TAKES)) {
        db.createObjectStore(STORE_TAKES, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAllTakes(): Promise<TakeRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<TakeRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_TAKES, "readonly");
      const store = tx.objectStore(STORE_TAKES);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as TakeRecord[]) ?? [];
        items.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveTake(take: TakeRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TAKES, "readwrite");
      tx.objectStore(STORE_TAKES).put(take);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function deleteTakeById(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TAKES, "readwrite");
      tx.objectStore(STORE_TAKES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export function saveProjectDraft(project: SpotProject): void {
  try {
    localStorage.setItem(PROJECT_DRAFT_KEY, JSON.stringify(project));
  } catch {
    // Ignore
  }
}

export function loadProjectDraft(): SpotProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpotProject;
    if (
      parsed &&
      typeof parsed.id === "string" &&
      Array.isArray(parsed.beats) &&
      parsed.direction
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function base64ToWavBlobUrl(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

export function getTakeWavFilename(take: TakeRecord): string {
  const slug = take.projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "voiceover"}-take-${String(take.takeNumber).padStart(2, "0")}.wav`;
}

export function triggerWavDownload(take: TakeRecord): string {
  const filename = getTakeWavFilename(take);
  const url = base64ToWavBlobUrl(take.audioBase64);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return filename;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds % 1) * 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

export function estimateReadSeconds(text: string, wpm = 155): number {
  const cleaned = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\|[^|]+\|/g, " ")
    .trim();
  if (!cleaned) return 0;
  const words = cleaned.split(/\s+/).filter(Boolean).length;
  const pauses = (cleaned.match(/[.!?—]/g)?.length ?? 0) * 0.22;
  return Number(((words / wpm) * 60 + pauses).toFixed(1));
}
