// Pure helpers for bulk keymap edits in the Remap tab.

// Contiguous runs of changed keys, as keymap writes ({offset, data}).
export function diffWrites(before: readonly number[], after: readonly number[]) {
  const writes: { offset: number; data: number[] }[] = []
  for (let i = 0; i < after.length; i++) {
    if (before[i] === after[i]) continue
    const back = writes[writes.length - 1]
    if (back && back.offset + back.data.length === i) back.data.push(after[i])
    else writes.push({ offset: i, data: [after[i]] })
  }
  return writes
}

export function applyChanges(row: readonly number[], changes: ReadonlyMap<number, number>) {
  const ret = [...row]
  for (const [key, keycode] of changes) {
    if (key >= 0 && key < ret.length) ret[key] = keycode
  }
  return ret
}

export function fillChanges(keys: Iterable<number>, keycode: number) {
  return new Map([...keys].map((k) => [k, keycode] as const))
}

// Keys sorted in on-screen order (keys not on screen go last, by index).
export function inDisplayOrder(keys: Iterable<number>, displayOrder: readonly number[]) {
  const pos = new Map(displayOrder.map((k, i) => [k, i]))
  return [...keys].sort(
    (a, b) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity) || a - b,
  )
}

// Paste copied keycodes onto the selection: one keycode fills every selected
// key; otherwise they go in on-screen order, cycling if the selection is longer.
export function pasteChanges(
  targets: Iterable<number>,
  clipboard: readonly number[],
  displayOrder: readonly number[],
) {
  const sorted = inDisplayOrder(targets, displayOrder)
  if (clipboard.length === 0) return new Map<number, number>()
  return new Map(sorted.map((k, i) => [k, clipboard[i % clipboard.length]] as const))
}
