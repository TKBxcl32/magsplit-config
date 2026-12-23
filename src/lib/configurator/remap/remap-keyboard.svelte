<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<!--
Click: select one key.  Shift/Ctrl+click: add/remove a key.  Drag over keys
or draw a box from an empty spot: select a range.  Right click: unassign the
key (all selected keys if it is one of them).
-->
<script lang="ts">
  import AreaSelect from "$lib/components/area-select.svelte"
  import { KeyboardEditorKeyboard } from "$lib/components/keyboard-editor"
  import * as KeycodeButton from "$lib/components/keycode-button"
  import { Keycode } from "$lib/libhmk/keycodes"
  import { ToggleGroup } from "bits-ui"
  import { remapStateContext } from "../context.svelte"
  import { keymapQueryContext } from "../queries/keymap-query.svelte"
  import { remapEditorContext } from "./remap-editor.svelte"
  import AdvancedKeyButton from "$lib/components/keycode-button/advanced-key-button.svelte"
  import { advancedKeyLabels } from "../lib/advanced-key-labels"
  import { advancedKeysQueryContext } from "../queries/advanced-keys-query.svelte"

  const remapState = remapStateContext.get()
  const { layer, keys } = $derived(remapState)
  const editor = remapEditorContext.get()

  const { current: keymap } = $derived(keymapQueryContext.get().keymap)

  const { current: advancedKeys } = $derived(
    advancedKeysQueryContext.get().advancedKeys,
  )
  const labels = $derived(
    advancedKeys && keymap && remapState.showAdvancedKeys.current
      ? advancedKeyLabels(advancedKeys, keymap)
      : null,
  )

  let isDragging = $state(false)
</script>

<svelte:document onmouseup={() => (isDragging = false)} />

<ToggleGroup.Root
  bind:value={() => [...keys].map(String), () => {}}
  type="multiple"
>
  {#snippet child({ props })}
    <AreaSelect
      bind:selections={() => remapState.keys, () => {}}
      class="flex flex-1 flex-col"
      {...props}
    >
      <KeyboardEditorKeyboard {...props}>
        {#snippet keyGenerator(key)}
          {#if !keymap}
            <KeycodeButton.Skeleton />
          {:else}
            <ToggleGroup.Item
              data-selectable
              data-selectable-index={key}
              onmousedown={(e) => {
                if (e.button !== 0) return
                e.stopPropagation()
                isDragging = true
                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                  if (keys.has(key)) remapState.keys.delete(key)
                  else remapState.keys.add(key)
                } else {
                  remapState.key = key
                }
              }}
              onmouseenter={(e) => {
                e.stopPropagation()
                if (isDragging) remapState.keys.add(key)
              }}
              oncontextmenu={(e) => {
                e.preventDefault()
                if (keys.has(key) && keys.size > 1) editor.clearSelected()
                else editor.apply(layer, new Map([[key, Keycode.KC_NO]]))
              }}
              value={String(key)}
            >
              {#snippet child({ props })}
                {@const label = labels?.[layer]?.get(key)}
                {#if label}
                  <AdvancedKeyButton {label} {...props} />
                {:else}
                <KeycodeButton.Root
                  keycode={keymap[layer][key]}
                  showTooltip
                  {...props}
                />
                {/if}
              {/snippet}
            </ToggleGroup.Item>
          {/if}
        {/snippet}
      </KeyboardEditorKeyboard>
    </AreaSelect>
  {/snippet}
</ToggleGroup.Root>
