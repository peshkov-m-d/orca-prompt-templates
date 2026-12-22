# Prompt Shelf

![A prompt card dragged from the Prompt Shelf panel into a terminal](media/cover.png)

Reusable prompt templates for [Orca](https://orca.dev): a panel in the right sidebar (lightbulb icon), also opened by the **Prompts** button in the status bar.

- **Click** a card to insert it into the terminal you have open. On a split screen it goes to the focused pane.
- **Drag** a card into a chat or bot input, or onto a terminal.
- Enter is never pressed, so you can finish the text before sending it.

Add, edit, delete and search your own prompts in the panel. They are stored on your computer only.

## Install

```sh
orca plugin install peshkov-m-d/orca-prompt-templates
```

Orca lists the access the plugin asks for and prints the command that approves it. The plugin runs its own code and types into your terminals, so read the source first if you like.

Made for macOS; not tested on Windows or Linux, where copying to the clipboard does not work.

## Develop

`orca plugin types .`, then `orca plugin validate .`, `orca plugin test .` and `npx tsc -p . --noEmit`.

## License

[MIT](LICENSE)
