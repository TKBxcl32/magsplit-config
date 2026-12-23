// Mag Split LP: modified keys (Ctrl+C etc.) and combos of the current profile.
// `current` is null on firmware without them.

import {
  keyboardContext,
  type SetCombosParams,
  type SetModKeysParams,
} from "$lib/keyboard"
import { setModKeyResolver } from "$lib/keycodes"
import type { HMK_Combo, HMK_ModKey } from "$lib/libhmk/combos"
import { Context, resource, type ResourceReturn } from "runed"
import { optimisticUpdate } from "."
import { globalStateContext } from "../context.svelte"

export class ModKeysQuery {
  modKeys: ResourceReturn<HMK_ModKey[] | null>

  #keyboard = keyboardContext.get()
  #profile = $derived(globalStateContext.get().profile)

  constructor() {
    this.modKeys = resource(
      () => ({ profile: this.#profile }),
      (p) => this.#keyboard.getModKeys(p),
    )
    setModKeyResolver((slot) => this.modKeys.current?.[slot])
  }

  async set({ data }: Omit<SetModKeysParams, "profile">) {
    await optimisticUpdate({
      resource: this.modKeys,
      optimisticFn: () => data,
      updateFn: () =>
        this.#keyboard.setModKeys({ data, profile: this.#profile }),
    })
  }
}

export class CombosQuery {
  combos: ResourceReturn<HMK_Combo[] | null>

  #keyboard = keyboardContext.get()
  #profile = $derived(globalStateContext.get().profile)

  constructor() {
    this.combos = resource(
      () => ({ profile: this.#profile }),
      (p) => this.#keyboard.getCombos(p),
    )
  }

  /** Throws (after restoring the list) if the keyboard rejects the combos. */
  async set({ data }: Omit<SetCombosParams, "profile">) {
    const previous = this.combos.current
    this.combos.mutate(data)
    try {
      await this.#keyboard.setCombos({ data, profile: this.#profile })
    } catch (err) {
      if (previous !== undefined) this.combos.mutate(previous)
      throw err
    } finally {
      this.combos.refetch()
    }
  }
}

export const modKeysQueryContext = new Context<ModKeysQuery>(
  "hmk-mod-keys-query",
)
export const combosQueryContext = new Context<CombosQuery>("hmk-combos-query")
