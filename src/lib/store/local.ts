import type { Bookmark, Highlight, LibraryStore, Loan, ReadingSession } from "./types";

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function memoryKV(): KV & { dump(): Record<string, string> } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    dump: () => Object.fromEntries(m),
  };
}

/** Demo-mode store: everything lives in the browser's localStorage, namespaced per reader. */
export class LocalStore implements LibraryStore {
  readonly kind = "local" as const;
  constructor(private readonly kv: KV, private readonly readerId: string) {}

  private key(name: string) {
    return `sl:${this.readerId}:${name}`;
  }
  private read<T>(name: string): T[] {
    try {
      const raw = this.kv.getItem(this.key(name));
      const v = raw ? JSON.parse(raw) : [];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  private write<T>(name: string, rows: T[]) {
    try {
      this.kv.setItem(this.key(name), JSON.stringify(rows));
    } catch {
      /* storage full or blocked — state stays in memory for this page */
    }
  }
  private upsert<T>(name: string, row: T, same: (a: T) => boolean) {
    const rows = this.read<T>(name).filter((r) => !same(r));
    rows.push(row);
    this.write(name, rows);
  }

  async listLoans() {
    return this.read<Loan>("loans");
  }
  async saveLoan(loan: Loan) {
    this.upsert("loans", loan, (l) => l.id === loan.id);
  }
  async listBookmarks() {
    return this.read<Bookmark>("bookmarks");
  }
  async getBookmark(manuscriptKey: string) {
    return this.read<Bookmark>("bookmarks").find((b) => b.manuscriptKey === manuscriptKey) ?? null;
  }
  async saveBookmark(b: Bookmark) {
    this.upsert("bookmarks", b, (x) => x.manuscriptKey === b.manuscriptKey);
  }
  async listSessions() {
    return this.read<ReadingSession>("sessions");
  }
  async addSession(s: ReadingSession) {
    this.upsert("sessions", s, (x) => x.id === s.id);
  }
  async listHighlights(manuscriptKey?: string) {
    const all = this.read<Highlight>("highlights");
    return manuscriptKey ? all.filter((h) => h.manuscriptKey === manuscriptKey) : all;
  }
  async saveHighlight(h: Highlight) {
    this.upsert("highlights", h, (x) => x.id === h.id);
  }
  async deleteHighlight(id: string) {
    this.write("highlights", this.read<Highlight>("highlights").filter((h) => h.id !== id));
  }
}
