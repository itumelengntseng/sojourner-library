export type CanonVersion = "historical" | "composite";
export type Visibility = "all" | "owner";
export type ManuscriptStatus = "placeholder" | "draft" | "complete";
export type Category = "sojourner" | "queenpin" | "atlas" | "witnesses" | "drafts";

export interface ManuscriptMeta {
  title: string;
  work: string;
  series?: string;
  canon_version?: CanonVersion;
  order: number;
  category: Category;
  visibility: Visibility;
  status: ManuscriptStatus;
  synopsis?: string;
}

export type Block =
  | { kind: "p"; text: string; wordStart: number; wordCount: number }
  | { kind: "quote"; text: string; wordStart: number; wordCount: number }
  | { kind: "break" };

export interface Chapter {
  index: number;
  title: string;
  wordCount: number;
  blocks: Block[];
}

export interface Manuscript {
  /** Unique key: `${work}` or `${work}@${canon_version}` */
  key: string;
  meta: ManuscriptMeta;
  chapters: Chapter[];
  wordCount: number;
}

/** Summary without the body, safe to ship to list views. */
export interface ManuscriptSummary {
  key: string;
  meta: ManuscriptMeta;
  wordCount: number;
  chapters: { index: number; title: string; wordCount: number }[];
}

export interface Work {
  slug: string;
  title: string;
  series?: string;
  category: Category;
  order: number;
  visibility: Visibility;
  /** One entry per canon version (or a single entry with no canon). */
  versions: ManuscriptSummary[];
}
