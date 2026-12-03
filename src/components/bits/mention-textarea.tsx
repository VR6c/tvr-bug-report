"use client";

/**
 * BITS — textarea with an @mention picker. Typing `@` (at the start or after a space)
 * lists matching users; picking one inserts `@Full Name ` and records the user id.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { RoleBadge } from "@/components/bits/badges";
import { MAX_MENTIONS } from "@/lib/bug-rules";
import {
  findMentionQuery,
  insertMention,
  pruneMentions,
  suggestMentions,
} from "@/lib/mentions";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface MentionCandidate {
  id: number;
  fullName: string;
  role: Role;
}

type TextareaProps = Omit<React.ComponentProps<typeof Textarea>, "value" | "onChange">;

interface Props extends TextareaProps {
  /** True while the user list is still being fetched. */
  loading?: boolean;
  value: string;
  picked: MentionCandidate[];
  candidates: MentionCandidate[];
  onChange: (value: string, picked: MentionCandidate[]) => void;
}

export function MentionTextarea({
  value,
  picked,
  candidates,
  loading = false,
  onChange,
  maxLength = Infinity,
  className,
  ...props
}: Props) {
  const listId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const trigger = findMentionQuery(value, caret);
  const listening = !!trigger && !dismissed && picked.length < MAX_MENTIONS;
  const options = listening ? suggestMentions(candidates, trigger.query) : [];
  const open = options.length > 0;
  // Explain an empty picker while the user is still on the first word of the name.
  const status =
    listening && !open && !trigger.query.includes(" ")
      ? loading
        ? "Loading users…"
        : candidates.length === 0
          ? "No users available to mention"
          : "No matching users"
      : null;
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  // Restore the caret after a pick (the controlled value re-renders first).
  useEffect(() => {
    if (pendingCaret.current !== null && ref.current) {
      ref.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [value]);

  function change(next: string, nextCaret: number) {
    setCaret(nextCaret);
    setActive(0);
    setDismissed(false);
    onChange(next, pruneMentions(next, picked));
  }

  function choose(user: MentionCandidate) {
    if (!trigger) return;
    const result = insertMention(value, trigger.start, caret, user.fullName, maxLength);
    if (!result) return;
    pendingCaret.current = result.caret;
    setCaret(result.caret);
    setActive(0);
    onChange(result.text, pruneMentions(result.text, [...picked, user]));
    ref.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + options.length) % options.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      choose(options[activeIndex]);
    } else if (e.key === "Escape") {
      // keep the surrounding dialog open
      e.preventDefault();
      e.stopPropagation();
      setDismissed(true);
    }
  }

  return (
    <div className="relative">
      <Textarea
        {...props}
        ref={ref}
        value={value}
        maxLength={maxLength === Infinity ? undefined : maxLength}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        onChange={(e) => change(e.target.value, e.target.selectionStart)}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        onBlur={() => setDismissed(true)}
      />
      {status && (
        <p
          role="status"
          className="absolute inset-x-0 top-full z-50 mt-1 rounded-md border bg-popover px-3 py-2 text-sm text-muted-foreground shadow-md"
        >
          {status}
        </p>
      )}
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Mention a user"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-48 overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {options.map((user, i) => (
            <li
              key={user.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              className={cn(
                "flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                i === activeIndex && "bg-accent text-accent-foreground",
              )}
              // keep focus in the textarea so the click is not lost to blur
              onMouseDown={(e) => {
                e.preventDefault();
                choose(user);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="truncate">{user.fullName}</span>
              <RoleBadge role={user.role} className="ml-auto text-[10px]" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
