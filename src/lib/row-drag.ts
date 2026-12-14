// What a draggable row ignores: its « … » menu (and the menu it opens, portaled out), a field being renamed.
const NO_DRAG = "input, textarea, [contenteditable], [aria-haspopup], [role=menu]";

/** Whether an event may start dragging a row: the pointer from the row, the keyboard only on the row's own focus. */
export function startsDrag(row: { contains(node: unknown): boolean }, target: { closest(selector: string): unknown } | null, keyboard: boolean): boolean {
  if (!target || !row.contains(target)) return false;
  return keyboard ? Object.is(target, row) : !target.closest(NO_DRAG);
}
