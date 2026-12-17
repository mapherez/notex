# Shortcuts & focus

NoteX supports keyboard workflows across writing, search, selection, and block organization. Shortcuts apply to the relevant page or focused control.

Open **Profile → Preferences → Keyboard shortcuts** to see the shortcuts in the app. Use **Ctrl** on Windows or **⌘** on macOS. The note editor saves automatically, while Quick capture has a separate save command.

## Everyday shortcuts

| Shortcut          | Action                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| Ctrl / ⌘ + N      | Create a new note                                                                                          |
| Ctrl / ⌘ + F      | Focus global search                                                                                        |
| Ctrl / ⌘ + P      | Open Profile                                                                                               |
| Tab / Shift + Tab | Move forward / backward between focusable controls                                                         |
| Up / Down         | Move through global search results or options in filters, quick-pin, favorite-tag, and linked-note pickers |
| Enter             | Activate a focused button, open a highlighted search result, or select the highlighted option              |
| Escape            | Close the active search, picker, menu, or modal                                                            |

## Dashboard

| Shortcut       | Action                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------ |
| Ctrl / ⌘ + 1–5 | Open the stat cards in order: Notes, Favorites, Collections, Tags, and Trash               |
| Shift + 1–5    | Open the matching quick pin, or choose a note for an empty slot                            |
| Letter key     | Start writing in Quick capture when no text field or quick-pin picker is active            |
| Ctrl / ⌘ + S   | Save the current Quick capture text as a new note, while the Quick capture field has focus |
| Escape         | Clear Quick capture and leave the field, while it has focus                                |

## Notes, tags & collections

| Context                                        | Shortcut                                       | Action                                                                                  |
| ---------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| Inside a note, outside a text field            | Letter key                                     | Start writing in the empty title, then the empty subtitle, or otherwise the first block |
| A pinned note's reorder handle                 | Up / Down                                      | Move the pinned note in the unfiltered Notes list with the default sort order           |
| A focused tag                                  | Enter / Space                                  | Open that tag's note list                                                               |
| A focused reorderable tag                      | Ctrl / ⌘ + Left / Right, or Alt + Left / Right | Move the tag one position left or right                                                 |
| Tags or Collections page, outside a text field | Letter key                                     | Focus the new-tag or new-collection field and start its name                            |
| A tag or collection edit form                  | Escape                                         | Clear the new-label draft or cancel the current edit form                               |
| An active drag reorder                         | Escape                                         | Cancel the drag reorder                                                                 |

Typing shortcuts start with the letter you pressed; they do not discard it. Once a text field has focus, normal typing takes over.

## Dropdowns and menus

1. Use **Tab** to focus the trigger.
2. Press **Enter** to open the options.
3. Use arrow keys to navigate. Searchable selectors can also focus a text field so you can filter the options.
4. Press **Enter** to select, or **Escape** to cancel.

After selecting or cancelling, focus returns to the trigger so you can continue navigating.

### Color palettes

Use **Left**, **Right**, **Up**, and **Down** to open and navigate a color palette. **Enter** selects the active color; **Escape** or **Tab** closes the palette.

## Thumbnail picker

Focus the note's thumbnail button and press **Enter**. The first thumbnail gets focus immediately; use **Left**, **Right**, **Up**, and **Down** to navigate the grid.

Press **Enter** to select a thumbnail. **Escape** closes the picker and returns focus to the thumbnail button.

## Reorder a block

Reach a block's reorder handle with **Tab**, or click the handle directly. With the handle focused:

- **Up** moves the block one position earlier.
- **Down** moves it one position later.
- At the first or last position, the corresponding direction does nothing.

Focus stays on the moved block. The page follows it to keep it in view, centering it where space allows. Drag and drop remains available.

## Editing text

These shortcuts apply while the relevant note editor field has focus. Inline formatting works in supported headers and block content; alignment and block-level tools apply to content blocks.

| Shortcut                   | Action                                                                |
| -------------------------- | --------------------------------------------------------------------- |
| Ctrl / ⌘ + B               | Toggle bold                                                           |
| Ctrl / ⌘ + I               | Toggle italic                                                         |
| Ctrl / ⌘ + U               | Toggle underline                                                      |
| Ctrl / ⌘ + Shift + X       | Toggle strikethrough                                                  |
| Ctrl / ⌘ + Alt + Left      | Align the current content block left                                  |
| Ctrl / ⌘ + Alt + Up        | Center-align the current content block                                |
| Ctrl / ⌘ + Alt + Right     | Align the current content block right                                 |
| Ctrl / ⌘ + Alt + Down      | Justify the current content block                                     |
| Ctrl / ⌘ + H               | Cycle between paragraph, H1, H2, and H3                               |
| Ctrl / ⌘ + Shift + L       | Toggle a bullet list                                                  |
| Ctrl / ⌘ + Alt + L         | Toggle a numbered list                                                |
| Ctrl / ⌘ + ,               | Toggle a checklist                                                    |
| Ctrl / ⌘ + Shift + Q       | Toggle a quote block                                                  |
| Ctrl / ⌘ + Shift + T       | Insert a tip box                                                      |
| Ctrl / ⌘ + Shift + B       | Toggle inline code                                                    |
| Ctrl / ⌘ + Alt + Shift + B | Toggle a code block                                                   |
| Ctrl / ⌘ + L               | Add or edit a link                                                    |
| Ctrl / ⌘ + T               | Insert a table, or enter table mode when the cursor is inside a table |
| Ctrl / ⌘ + Alt + F         | Open the image picker to insert an image from a URL or file           |
| Ctrl / ⌘ + Alt + Shift + F | Attach a file to the note                                             |

### Table mode

With the cursor inside a table, use the table shortcut above to enter table mode. The next arrow key adds a column or row in that direction:

| Key after entering table mode | Action                    |
| ----------------------------- | ------------------------- |
| Left / Right                  | Add a column on that side |
| Up / Down                     | Add a row above / below   |

Enter table mode again for another insertion. Outside this mode, arrows retain their normal editing behavior.

### List triggers

| Sequence            | Action                                                       |
| ------------------- | ------------------------------------------------------------ |
| 1, then Space       | Start a numbered list at the beginning of a paragraph        |
| ., then Space       | Start a bullet list at the beginning of a paragraph          |
| Enter inside a list | Continue the list, or exit it when the current item is empty |

Block movement applies only when the reorder handle has focus; these editing shortcuts do not replace ordinary text navigation.
