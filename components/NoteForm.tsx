"use client";

import { useState } from "react";
import { NOTE_LENGTH } from "@/lib/jar/doc";

/**
 * One line to remember a date by. Asked the morning after, with the rating,
 * and never required: the field can be left alone and nothing more is said.
 */
export function NoteForm({
  initial = "",
  label,
  onSave,
  onFocus,
  onBlur,
}: {
  initial?: string;
  /** for screen readers: which date the line is about */
  label: string;
  onSave: (note: string) => void;
  onFocus?: () => void;
  /** told whether the field was left empty */
  onBlur?: (empty: boolean) => void;
}) {
  const [text, setText] = useState(initial);
  const changed = text.trim() !== initial.trim();
  return (
    <form
      className="note-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) onSave(text.trim());
      }}
    >
      <input
        className="input"
        type="text"
        maxLength={NOTE_LENGTH}
        enterKeyHint="done"
        autoComplete="off"
        placeholder="One line to remember it by"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={onFocus}
        onBlur={() => onBlur?.(text.trim() === "")}
      />
      <button type="submit" className="btn btn-quiet btn-small" disabled={!changed}>
        Save
      </button>
    </form>
  );
}
