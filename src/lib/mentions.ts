/**
 * Client-side helpers for the @mention picker in the Comments box.
 * Mentions are written as `@Full Name`; the server re-validates them (see bug-rules.ts).
 */
import { MAX_MENTIONS, bodyMentions } from "./bug-rules.ts";

export interface MentionUser {
  id: number;
  fullName: string;
}

const MAX_QUERY_LENGTH = 40;
const MAX_SUGGESTIONS = 6;

/**
 * The `@query` being typed right before the caret, or null. The `@` must start the
 * text or follow whitespace (so emails like `a@b` do not trigger it); the query may
 * contain spaces because names do, but never a newline.
 */
export function findMentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > MAX_QUERY_LENGTH || query.includes("\n")) return null;
  return { start: at, query };
}

/** Users matching the query (name prefix first, then contains), limited for the dropdown. */
export function suggestMentions<T extends MentionUser>(
  users: T[],
  query: string,
  exclude: number[] = [],
): T[] {
  const q = query.trim().toLowerCase();
  const skip = new Set(exclude);
  const starts: T[] = [];
  const contains: T[] = [];
  for (const u of users) {
    if (skip.has(u.id)) continue;
    const name = u.fullName.toLowerCase();
    if (name.startsWith(q)) starts.push(u);
    else if (name.includes(q)) contains.push(u);
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

/** Replaces `@query` (start..caret) with `@Full Name `; null when it would exceed maxLength. */
export function insertMention(
  text: string,
  start: number,
  caret: number,
  fullName: string,
  maxLength: number,
): { text: string; caret: number } | null {
  const inserted = `@${fullName} `;
  const next = text.slice(0, start) + inserted + text.slice(caret);
  if (next.length > maxLength) return null;
  return { text: next, caret: start + inserted.length };
}

/** Keeps only the picked users whose `@Full Name` is still in the text, deduped, capped. */
export function pruneMentions<T extends MentionUser>(text: string, picked: T[]): T[] {
  const seen = new Set<number>();
  const kept: T[] = [];
  for (const u of picked) {
    if (seen.has(u.id) || !bodyMentions(text, u.fullName)) continue;
    seen.add(u.id);
    kept.push(u);
    if (kept.length === MAX_MENTIONS) break;
  }
  return kept;
}

export interface BodySegment {
  text: string;
  mention: boolean;
}

/**
 * Splits a comment body into plain and mention segments using the stored mentions.
 * Only whole `@Full Name` tokens of stored mentions match; the longest name wins on overlap.
 */
export function splitMentions(body: string, mentions: MentionUser[]): BodySegment[] {
  const ranges: { start: number; end: number }[] = [];
  const names = [...new Set(mentions.map((m) => m.fullName))].sort((a, b) => b.length - a.length);
  const word = /[\p{L}\p{N}_]/u;
  for (const name of names) {
    const token = `@${name}`;
    for (let i = body.indexOf(token); i !== -1; i = body.indexOf(token, i + 1)) {
      const end = i + token.length;
      if (i > 0 && word.test(body[i - 1])) continue;
      if (end < body.length && word.test(body[end])) continue;
      if (ranges.some((r) => i < r.end && end > r.start)) continue;
      ranges.push({ start: i, end });
    }
  }
  ranges.sort((a, b) => a.start - b.start);

  const segments: BodySegment[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) segments.push({ text: body.slice(pos, r.start), mention: false });
    segments.push({ text: body.slice(r.start, r.end), mention: true });
    pos = r.end;
  }
  if (pos < body.length) segments.push({ text: body.slice(pos), mention: false });
  return segments;
}
