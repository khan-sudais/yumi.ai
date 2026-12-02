// A product build may reword note text (YUMI AI renames the product and drops upstream links). Renaming changes line
// widths, so it must run before wrapping and before the note border is drawn, not on the finished output. The
// transform is shared through a global symbol so every loaded copy of this package (bundled CLI, package build) uses
// it. This module stays import-free so the CLI can register the transform at its very first import.
const NOTE_TEXT_TRANSFORM = Symbol.for("openclaw.terminal-core.noteTextTransform");

export type NoteTextTransform = (text: string) => string;

type TransformHolder = { [NOTE_TEXT_TRANSFORM]?: NoteTextTransform };

export function setNoteTextTransform(transform: NoteTextTransform | undefined): void {
  (globalThis as TransformHolder)[NOTE_TEXT_TRANSFORM] = transform;
}

export function transformNoteText(text: string): string {
  const transform = (globalThis as TransformHolder)[NOTE_TEXT_TRANSFORM];
  return typeof transform === "function" ? transform(text) : text;
}
