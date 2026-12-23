import { Keycode } from "$lib/libhmk/keycodes"
import { Context } from "runed"
import type { ConfiguratorRemapState } from "../context.svelte"
import {
  applyChanges,
  diffWrites,
  fillChanges,
  inDisplayOrder,
  pasteChanges,
} from "../lib/keymap-edit"
import type { KeymapQuery } from "../queries/keymap-query.svelte"

// Bulk keymap edits for the Remap tab, with undo.
export class RemapEditor {
  #state: ConfiguratorRemapState
  #query: KeymapQuery
  #displayOrder: () => number[]

  constructor(
    state: ConfiguratorRemapState,
    query: KeymapQuery,
    displayOrder: () => number[],
  ) {
    this.#state = state
    this.#query = query
    this.#displayOrder = displayOrder
  }

  get #keymap() {
    return this.#query.keymap.current
  }

  // Write whole-layer edits as one undo step.
  async #commit(edits: { layer: number; after: number[] }[], record = true) {
    const keymap = this.#keymap
    if (!keymap) return
    const changed = edits.filter(
      ({ layer, after }) => diffWrites(keymap[layer], after).length > 0,
    )
    if (changed.length === 0) return
    if (record) {
      this.#state.pushHistory(
        changed.map(({ layer }) => ({ layer, before: [...keymap[layer]] })),
      )
    }
    for (const { layer, after } of changed) {
      for (const w of diffWrites(keymap[layer], after)) {
        await this.#query.set({ layer, ...w })
      }
    }
  }

  async #write(layer: number, after: number[], record: boolean) {
    await this.#commit([{ layer, after }], record)
  }

  async apply(layer: number, changes: ReadonlyMap<number, number>) {
    const keymap = this.#keymap
    if (!keymap) return
    await this.#write(layer, applyChanges(keymap[layer], changes), true)
  }

  assignSelected(keycode: number) {
    return this.apply(this.#state.layer, fillChanges(this.#state.keys, keycode))
  }

  clearSelected() {
    return this.assignSelected(Keycode.KC_NO)
  }

  transparentSelected() {
    return this.assignSelected(Keycode.KC_TRANSPARENT)
  }

  fillLayer(keycode: number) {
    const keymap = this.#keymap
    if (!keymap) return
    const layer = this.#state.layer
    return this.#write(layer, keymap[layer].map(() => keycode), true)
  }

  setLayer(layer: number, row: readonly number[]) {
    return this.#write(layer, [...row], true)
  }

  // Copy the selected keys (all keys if none are selected) of the current
  // layer to the same positions on another layer.
  copyToLayer(target: number) {
    const keymap = this.#keymap
    if (!keymap) return
    const { layer, keys } = this.#state
    const src = keymap[layer]
    const which = keys.size > 0 ? [...keys] : src.map((_, i) => i)
    return this.apply(target, new Map(which.map((k) => [k, src[k]] as const)))
  }

  swapWithLayer(target: number) {
    const keymap = this.#keymap
    if (!keymap) return
    const layer = this.#state.layer
    const a = [...keymap[layer]]
    const b = [...keymap[target]]
    return this.#commit([
      { layer, after: b },
      { layer: target, after: a },
    ])
  }

  copySelection() {
    const keymap = this.#keymap
    if (!keymap || this.#state.keys.size === 0) return 0
    const row = keymap[this.#state.layer]
    this.#state.clipboard = inDisplayOrder(this.#state.keys, this.#displayOrder()).map(
      (k) => row[k],
    )
    return this.#state.clipboard.length
  }

  paste() {
    const { keys, clipboard, layer } = this.#state
    return this.apply(layer, pasteChanges(keys, clipboard, this.#displayOrder()))
  }

  async undo() {
    const entry = this.#state.popHistory()
    if (!entry) return false
    this.#state.layer = entry[0].layer
    await this.#commit(
      entry.map(({ layer, before }) => ({ layer, after: before })),
      false,
    )
    return true
  }
}

export const remapEditorContext = new Context<RemapEditor>("magsplit-remap-editor")
