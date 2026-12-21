/** Shared data model for ScoutIssues. Exported zips follow `issues.schema.json` (schemaVersion 1). */

export const SCHEMA_VERSION = 2;

export type IssueType = 'add' | 'change' | 'remove' | 'bug';
export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type DescriptionSource = 'typed' | 'transcript' | 'audio';
export type SessionStatus = 'active' | 'review' | 'saved';

export const ISSUE_TYPES: { id: IssueType; label: string; hint: string }[] = [
  { id: 'add', label: 'Add', hint: 'Something is missing' },
  { id: 'change', label: 'Change', hint: 'Edit what is there' },
  { id: 'remove', label: 'Remove', hint: 'Take it out' },
  { id: 'bug', label: 'Bug', hint: 'Broken or glitching' },
];

export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
  { id: 'critical', label: 'Critical' },
];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EnvInfo {
  browser: { name: string; version: string; fullVersion?: string };
  os: { name: string; version?: string };
  platform: string;
  userAgent: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  touch: boolean;
  language: string;
  languages: string[];
  timezone: string;
  colorScheme: 'light' | 'dark';
  reducedMotion: boolean;
  screen: { width: number; height: number; availWidth: number; availHeight: number; colorDepth: number };
  devicePixelRatio: number;
  cookiesEnabled: boolean;
  online: boolean;
}

export interface PageInfo {
  url: string;
  origin: string;
  path: string;
  title: string;
  viewport: { width: number; height: number };
  scroll: { x: number; y: number };
  document: { width: number; height: number };
  devicePixelRatio: number;
  zoomEstimate: number;
  referrer: string;
  capturedAt: string;
}

export interface ElementInfo {
  selector: string;
  xpath: string;
  tag: string;
  id?: string;
  classes: string[];
  role?: string;
  ariaLabel?: string;
  name?: string;
  type?: string;
  href?: string;
  src?: string;
  alt?: string;
  placeholder?: string;
  testId?: string;
  text: string;
  /** Rect in CSS px, relative to the viewport at capture time. */
  rect: Rect;
  /** Rect in CSS px, relative to the document. */
  documentRect: Rect;
  styles: Record<string, string>;
  outerHTML: string;
  /** Short readable ancestor path, e.g. `body > main > form.login > button`. */
  path: string;
}

export type Shape =
  | { kind: 'pen'; points: [number, number][] }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'arrow'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'text'; x: number; y: number; text: string };

export interface Annotation {
  shapes: Shape[];
  /** Bounding box of all shapes in CSS px relative to the viewport. */
  bbox: Rect | null;
}

export interface TrailEntry {
  t: number;
  type: 'click' | 'nav' | 'input' | 'submit' | 'key';
  url: string;
  selector?: string;
  text?: string;
}

export interface ConsoleEntry {
  t: number;
  level: 'log' | 'info' | 'warn' | 'error' | 'debug' | 'uncaught' | 'unhandledrejection';
  message: string;
  stack?: string;
  url: string;
}

export interface NetworkEntry {
  t: number;
  kind: 'fetch' | 'xhr';
  method: string;
  url: string;
  status: number;
  statusText?: string;
  ok: boolean;
  durationMs: number;
  error?: string;
  pageUrl: string;
}

export interface VideoMarker {
  /** Milliseconds since the clip started. */
  at: number;
  label: string;
  type: TrailEntry['type'];
  url: string;
  frameIndex?: number;
}

export interface ClipInfo {
  videoBlobId: string;
  mime: string;
  durationMs: number;
  frameBlobIds: string[];
  markers: VideoMarker[];
  hasMic: boolean;
}

export interface IssueAssets {
  full?: string; // blob ids
  annotated?: string;
  crop?: string;
  voice?: string;
  voiceMime?: string;
}

export interface Issue {
  id: string;
  sessionId: string;
  number: number;
  type: IssueType;
  priority: Priority;
  description: string;
  descriptionSource: DescriptionSource;
  /** Raw auto transcript kept for reference when source is `transcript`. */
  transcript?: string;
  page: PageInfo;
  env: EnvInfo;
  elements: ElementInfo[];
  annotation: Annotation;
  assets: IssueAssets;
  clip?: ClipInfo;
  thumb?: string; // small data URL for lists
  console: ConsoleEntry[];
  network: NetworkEntry[];
  trail: TrailEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  id: string;
  name: string;
  reviewer: string;
  status: SessionStatus;
  startUrl: string;
  host: string;
  startedAt: string;
  endedAt?: string;
  savedAt?: string;
  env?: EnvInfo;
  issueCount: number;
  pages: string[];
  extensionVersion: string;
  /** Browser download id of the last exported zip (for "Show in folder"). */
  downloadId?: number;
  lastExportBytes?: number;
}

export interface Settings {
  reviewerName: string;
  maskInputs: boolean;
  speechToText: boolean;
  onboarded: boolean;
  dockY: number; // 0..1 vertical position of dock
}

export const DEFAULT_SETTINGS: Settings = {
  reviewerName: '',
  maskInputs: true,
  speechToText: true,
  onboarded: false,
  dockY: 0.5,
};

/** Draft produced in the content script and sent to the background to persist. */
export interface IssueDraft {
  type: IssueType;
  priority: Priority;
  description: string;
  descriptionSource: DescriptionSource;
  transcript?: string;
  page: PageInfo;
  env: EnvInfo;
  elements: ElementInfo[];
  annotation: Annotation;
  images: { full?: string; annotated?: string; crop?: string };
  thumb?: string;
  audio?: { dataUrl: string; mime: string };
  clip?: ClipInfo;
}
