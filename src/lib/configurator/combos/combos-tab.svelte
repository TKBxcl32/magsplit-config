<!--
Combos (Mag Split LP firmware 1.5.0+): pressing 2-4 keys of the same half
together sends another keycode. Click keys on the keyboard to pick them, then
pick the output below. A combo is saved to the keyboard as soon as it has at
least two keys and an output.
-->

<script lang="ts">
  import * as KeyboardEditor from "$lib/components/keyboard-editor"
  import * as KeycodeButton from "$lib/components/keycode-button"
  import { Button } from "$lib/components/ui/button"
  import { Input } from "$lib/components/ui/input"
  import { Toggle } from "$lib/components/ui/toggle"
  import { t } from "$lib/i18n/index.svelte"
  import { keyboardContext } from "$lib/keyboard"
  import { getKeycodeMetadata } from "$lib/keycodes"
  import {
    HMK_COMBO_DEFAULT_TERM,
    HMK_COMBO_MAX_KEYS,
    HMK_COMBO_MAX_TERM,
    HMK_COMBO_MIN_TERM,
    type HMK_Combo,
  } from "$lib/libhmk/combos"
  import { Keycode } from "$lib/libhmk/keycodes"
  import type { WithoutChildren } from "$lib/utils"
  import { PlusIcon, Trash2Icon } from "@lucide/svelte"
  import { ToggleGroup } from "bits-ui"
  import type { ComponentProps } from "svelte"
  import { toast } from "svelte-sonner"
  import { combosQueryContext } from "../queries/combos-query.svelte"
  import { keymapQueryContext } from "../queries/keymap-query.svelte"
  import ModKeycodePicker from "./mod-keycode-picker.svelte"

  const {
    ...props
  }: WithoutChildren<ComponentProps<typeof KeyboardEditor.Root>> = $props()

  const { numLayers } = keyboardContext.get().metadata
  const combosQuery = combosQueryContext.get()
  const combos = $derived(combosQuery.combos.current)
  const { current: keymap } = $derived(keymapQueryContext.get().keymap)

  const emptyCombo = (): HMK_Combo => ({
    keys: [],
    keycode: Keycode.KC_NO,
    term: 0,
    layers: 0,
  })

  // Combo being edited and its index in `combos` (null: not saved yet)
  let draft = $state<HMK_Combo>(emptyCombo())
  let editing = $state<number | null>(null)

  const isValid = (c: HMK_Combo) =>
    c.keys.length >= 2 && c.keycode !== Keycode.KC_NO

  const keyName = (key: number) =>
    keymap ? getKeycodeMetadata(keymap[0][key]).name : `#${key}`
  const comboName = (c: HMK_Combo) => c.keys.map(keyName).join(" + ")

  // canonical order (lowest key first) so the list the keyboard returns
  // matches the one we sent (left-half combos come first)
  const sortCombos = (list: HMK_Combo[]) =>
    [...list].sort((a, b) => Math.min(...a.keys) - Math.min(...b.keys))

  async function save(list: HMK_Combo[], select: HMK_Combo | null) {
    const sorted = sortCombos(list)
    try {
      await combosQuery.set({ data: sorted })
      editing = select ? sorted.indexOf(select) : null
      if (editing === -1) editing = null
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      toast.error(t(message))
      return false
    }
  }

  // Edit the draft; saved right away once it is a complete combo
  async function update(change: Partial<HMK_Combo>) {
    const next = { ...$state.snapshot(draft), ...change }
    const previous = $state.snapshot(draft)
    draft = next
    if (!combos || !isValid(next)) return
    const list = [...combos]
    if (editing === null) list.push(next)
    else list[editing] = next
    if (!(await save(list, next))) draft = previous
  }

  function toggleKey(key: number) {
    const keys = draft.keys.includes(key)
      ? draft.keys.filter((k) => k !== key)
      : [...draft.keys, key]
    if (keys.length > HMK_COMBO_MAX_KEYS) {
      toast.error(t("A combo has at most {n} keys.", { n: HMK_COMBO_MAX_KEYS }))
      return
    }
    update({ keys: keys.sort((a, b) => a - b) })
  }

  function edit(index: number) {
    if (!combos) return
    editing = index
    draft = structuredClone($state.snapshot(combos[index]))
  }

  function startNew() {
    editing = null
    draft = emptyCombo()
  }

  async function remove(index: number) {
    if (!combos) return
    const list = combos.filter((_, i) => i !== index)
    if (await save(list, null)) startNew()
  }

  // Combo list changed under us (profile switch etc.)
  $effect(() => {
    if (combos && editing !== null && editing >= combos.length) startNew()
  })

  const setTerm = (v: number) => {
    const term = Math.round(v)
    if (!Number.isFinite(term)) return
    update({
      term: Math.min(HMK_COMBO_MAX_TERM, Math.max(HMK_COMBO_MIN_TERM, term)),
    })
  }
</script>

<KeyboardEditor.Root {...props}>
  <KeyboardEditor.Pane>
    <ToggleGroup.Root
      bind:value={() => draft.keys.map(String), () => {}}
      type="multiple"
    >
      {#snippet child({ props })}
        <KeyboardEditor.Keyboard {...props}>
          {#snippet keyGenerator(key)}
            {#if !keymap}
              <KeycodeButton.Skeleton />
            {:else}
              <ToggleGroup.Item
                disabled={!combos}
                onclick={() => toggleKey(key)}
                value={String(key)}
              >
                {#snippet child({ props })}
                  <KeycodeButton.Root keycode={keymap[0][key]} {...props} />
                {/snippet}
              </ToggleGroup.Item>
            {/if}
          {/snippet}
        </KeyboardEditor.Keyboard>
      {/snippet}
    </ToggleGroup.Root>
    <KeyboardEditor.Menubar>
      <span class="text-sm text-muted-foreground">
        {#if editing === null}
          {t("New combo: click 2 to 4 keys on the same half, then pick the output below.")}
        {:else}
          {t("Editing combo {n}: click keys to add or remove them.", {
            n: editing + 1,
          })}
        {/if}
      </span>
      <Button
        disabled={!combos}
        onclick={startNew}
        size="sm"
        variant="outline"
      >
        <PlusIcon />
        {t("New Combo")}
      </Button>
    </KeyboardEditor.Menubar>
  </KeyboardEditor.Pane>
  <KeyboardEditor.Handle />
  <KeyboardEditor.Pane>
    <KeyboardEditor.Container class="overflow-y-auto p-4">
      {#if combos === null}
        <p class="text-sm text-muted-foreground">
          {t("Combos need Mag Split LP firmware 1.5.0 or later. Flash the latest firmware from “Flash Firmware”.")}
        </p>
      {:else if combos === undefined}
        <p class="text-sm text-muted-foreground">{t("Loading...")}</p>
      {:else}
        <div class="grid gap-6 lg:grid-cols-[minmax(16rem,1fr)_2fr]">
          <div class="flex flex-col gap-2">
            <h3 class="font-medium">{t("Combos")} ({combos.length})</h3>
            {#if combos.length === 0}
              <p class="text-sm text-muted-foreground">
                {t("No combos yet.")}
              </p>
            {/if}
            {#each combos as combo, i (i)}
              <div
                class={[
                  "flex items-center gap-2 rounded-md border p-2 text-sm",
                  editing === i && "border-primary bg-muted",
                ]}
              >
                <button
                  class="flex-1 text-left"
                  onclick={() => edit(i)}
                  type="button"
                >
                  {comboName(combo)}
                  →
                  <b>{getKeycodeMetadata(combo.keycode).name}</b>
                </button>
                <Button
                  onclick={() => remove(i)}
                  size="icon-sm"
                  title={t("Delete")}
                  variant="ghost"
                >
                  <Trash2Icon />
                </Button>
              </div>
            {/each}
            <p class="text-xs text-muted-foreground">
              {t("combo.desc")}
            </p>
          </div>

          <div class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center gap-3 text-sm">
              <span class="text-muted-foreground">{t("Keys")}</span>
              <span>{draft.keys.length ? comboName(draft) : "—"}</span>
              <span class="text-muted-foreground">→ {t("Output")}</span>
              <span class="size-12">
                <KeycodeButton.Root keycode={draft.keycode} />
              </span>
              {#if !isValid(draft)}
                <span class="text-muted-foreground">
                  {t("Not saved yet: needs at least 2 keys and an output.")}
                </span>
              {/if}
            </div>

            <div class="flex flex-wrap items-center gap-3 text-sm">
              <label class="flex items-center gap-2">
                <span class="text-muted-foreground">
                  {t("Press window (ms)")}
                </span>
                <Input
                  class="w-24"
                  max={HMK_COMBO_MAX_TERM}
                  min={HMK_COMBO_MIN_TERM}
                  onchange={(e) => setTerm(e.currentTarget.valueAsNumber)}
                  placeholder={String(HMK_COMBO_DEFAULT_TERM)}
                  type="number"
                  value={draft.term || ""}
                />
              </label>
              <span class="text-muted-foreground">{t("Layers")}</span>
              {#each { length: numLayers } as _, layer (layer)}
                <Toggle
                  bind:pressed={
                    () => ((draft.layers >> layer) & 1) === 1,
                    (v) =>
                      update({
                        layers: v
                          ? draft.layers | (1 << layer)
                          : draft.layers & ~(1 << layer),
                      })
                  }
                  size="sm"
                  variant="outline"
                >
                  {layer}
                </Toggle>
              {/each}
              <span class="text-xs text-muted-foreground">
                {t("(none selected: all layers)")}
              </span>
            </div>

            <ModKeycodePicker onKeycodeSelected={(keycode) => update({ keycode })} />
          </div>
        </div>
      {/if}
    </KeyboardEditor.Container>
  </KeyboardEditor.Pane>
</KeyboardEditor.Root>
