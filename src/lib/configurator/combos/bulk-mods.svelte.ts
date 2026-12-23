// Remap tab: add / remove modifiers (Ctrl, Shift, ...) on all selected keys at
// once. Each key keeps its own base key: A and B with Ctrl added become Ctrl+A
// and Ctrl+B.

import { t } from "$lib/i18n/index.svelte"
import { modsLabel } from "$lib/libhmk/combos"
import { Context } from "runed"
import { toast } from "svelte-sonner"
import type { ConfiguratorRemapState } from "../context.svelte"
import { bulkModChanges } from "../lib/mod-keys"
import { advancedKeysQueryContext } from "../queries/advanced-keys-query.svelte"
import {
  combosQueryContext,
  modKeysQueryContext,
} from "../queries/combos-query.svelte"
import { keymapQueryContext } from "../queries/keymap-query.svelte"
import { macrosQueryContext } from "../queries/macros-query.svelte"
import type { RemapEditor } from "../remap/remap-editor.svelte"

export class BulkMods {
  #state: ConfiguratorRemapState
  #editor: RemapEditor
  #modKeys = modKeysQueryContext.get()
  #keymap = keymapQueryContext.get()
  #combos = combosQueryContext.get()
  #advancedKeys = advancedKeysQueryContext.get()
  #macros = macrosQueryContext.get()

  constructor(state: ConfiguratorRemapState, editor: RemapEditor) {
    this.#state = state
    this.#editor = editor
  }

  get supported() {
    return !!this.#modKeys.modKeys.current
  }

  async apply(mods: number, mode: "add" | "remove") {
    const modKeys = this.#modKeys.modKeys.current
    const keymap = this.#keymap.keymap.current
    const { layer, keys } = this.#state
    if (!modKeys || !keymap || keys.size === 0 || mods === 0) return

    let result
    try {
      result = bulkModChanges(keymap, layer, keys, mods, mode, modKeys, {
        combos: this.#combos.combos.current,
        advancedKeys: this.#advancedKeys.advancedKeys.current,
        macros: this.#macros.macros.current,
      })
    } catch (err) {
      console.error(err)
      toast.error(t("All modified key slots are in use."))
      return
    }

    const { changes, table, skipped } = result
    if (table) await this.#modKeys.set({ data: table })
    if (changes.size > 0) await this.#editor.apply(layer, changes)

    const label = modsLabel(mods)
    if (changes.size > 0 || table) {
      toast.success(
        mode === "add"
          ? t("Added {mods} to {n} keys", { mods: label, n: keys.size - skipped })
          : t("Removed {mods} from {n} keys", {
              mods: label,
              n: keys.size - skipped,
            }),
      )
    }
    if (skipped > 0) {
      toast.info(
        t("{n} keys were skipped (modifiers only go on normal keys).", {
          n: skipped,
        }),
      )
    }
  }
}

export const bulkModsContext = new Context<BulkMods>("magsplit-bulk-mods")
