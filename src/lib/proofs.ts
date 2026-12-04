// Comprovantes. Sem conta, ficam no IndexedDB deste aparelho, que aguenta imagens e PDFs
// maiores que o localStorage. Com conta, ficam no Storage do Supabase (veja cloud.ts).
import { newId } from "./ids";

const DB = "botafut-comprovantes";
const STORE = "proofs";
export const MAX_PROOF_BYTES = 15 * 1024 * 1024;

export interface OpenedProof {
  blob: Blob;
  name: string;
  type: string;
}

/** Onde os comprovantes moram: neste aparelho ou na nuvem. As telas só falam com isto. */
export interface ProofStore {
  /** Guarda o arquivo e devolve o id que vai em Payment.proofId. */
  save(playerId: string, file: File): Promise<string>;
  open(id: string, meta: { name?: string; type?: string }): Promise<OpenedProof | undefined>;
  /** Apaga os que nenhum pagamento usa mais. */
  prune(keep: Set<string>): Promise<void>;
}

/** Formatos aceitos no envio. Os mesmos do bucket em supabase/schema.sql. SVG fica de fora: pode levar código. */
export const PROOF_UPLOAD_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/avif",
  "application/pdf",
];

/** Mensagem curta para quando o arquivo não serve. */
export function proofProblem(file: File): string | null {
  if (file.size > MAX_PROOF_BYTES) return "Arquivo grande demais. O limite é 15 MB.";
  if (!PROOF_UPLOAD_TYPES.includes(file.type)) return "Mande uma foto, print ou PDF do comprovante.";
  return null;
}

export type ProofKind = "application/pdf" | "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/avif" | "image/heic" | "image/heif";

/**
 * O tipo de verdade do arquivo, lido dos primeiros bytes. O tipo que vem junto com o arquivo
 * é dito por quem enviou e pode mentir (um SVG com código dizendo que é PDF, por exemplo),
 * então o app só mostra o que reconhece aqui. Devolve null para qualquer outra coisa.
 */
export async function sniffProof(blob: Blob): Promise<ProofKind | null> {
  const b = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp") {
    const size = (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
    const brands = ascii(8, Math.min(b.length, Math.max(16, size)));
    if (/avi[fs]/.test(brands)) return "image/avif";
    if (/he[iv][cx]|heim|heis/.test(brands)) return "image/heic";
    if (/mif1|msf1/.test(brands)) return "image/heif";
  }
  // os leitores de PDF aceitam um pouco de lixo antes do cabeçalho
  if (ascii(0, b.length).includes("%PDF-")) return "application/pdf";
  return null;
}

/** Fotos que o navegador consegue mostrar. HEIC/HEIF (iPhone) só dá para baixar no Windows. */
export const shownInline = (kind: ProofKind) => kind !== "image/heic" && kind !== "image/heif" && kind !== "application/pdf";

interface StoredProof {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  at: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export async function saveProof(id: string, file: File): Promise<void> {
  const item: StoredProof = { id, name: file.name, type: file.type, blob: file, at: Date.now() };
  await run("readwrite", (s) => s.put(item));
}

export async function getProof(id: string): Promise<StoredProof | undefined> {
  return run<StoredProof | undefined>("readonly", (s) => s.get(id) as IDBRequest<StoredProof | undefined>);
}

export async function deleteProof(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}

/** Apaga comprovantes que nenhum pagamento usa mais (depois de "nova pelada", por exemplo). */
export async function pruneProofs(keep: Set<string>): Promise<void> {
  const keys = await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
  await Promise.all(keys.filter((k) => !keep.has(String(k))).map((k) => deleteProof(String(k))));
}

export const localProofs: ProofStore = {
  async save(_playerId, file) {
    const id = newId();
    await saveProof(id, file);
    return id;
  },
  async open(id) {
    const p = await getProof(id);
    return p && { blob: p.blob, name: p.name, type: p.type };
  },
  prune: pruneProofs,
};
