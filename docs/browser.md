# Use Artifacts Lab in your browser

On Windows with Node.js 24 or newer, npm and an existing browser such as Edge or Chrome, run

```powershell
npx artifacts-lab
```

The Library opens in a tab. Leave the terminal running. There's no Lab account, installer or configuration file to set up.

## Try a real app

Choose **Build Journal** on the empty Library screen. Studio opens your own copy with its source and a live preview. Try a sample build, change the text in the source and review the result. Choose **Install** to add the app to your Library. Installed apps have their own data, separate from the preview.

For a second example, choose **Examples → Document Intelligence → Install & open**. Import a Markdown file and search for a phrase in it. The search runs locally. **Developer Pulse** includes a practice workspace so you can explore a coding session before connecting a repository.

Press **F1** for the guide. From an app tab, choose **Library** to return or **Open in Studio** to make a change.

## Build with Copilot

1. If you already use [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli), choose **Use my Copilot CLI** beside the prompt. Otherwise install the CLI separately and run `copilot login`. The Copilot desktop app has its own sign-in.
2. Check the GitHub account and model in **Connections**. Choose a default under **Settings**. Lab remembers which CLI and account you selected. It asks you to reconnect if either changes.
3. Try “Build a recipe box with search, tags and a shopping list.” Watch the preview, ask for a change and install your app when you're happy with it.

Lab checks the models available to that account and the allowance reported by GitHub. If usage is exhausted, keep your draft and choose **Refresh** in Connections after the reset. Where GitHub can't confirm included usage, review billing before deciding whether to continue. Permission to use a plan that may incur charges ends when you disconnect or stop Lab. Lab never switches to a paid key or another account on its own.

**Disconnect** forgets this connection in Lab. It leaves you signed in to the CLI. You can still edit source, save drafts and run local apps. Connecting Studio doesn't give installed apps access to your account.

## Open, close and update

| Goal | What to do |
| --- | --- |
| Open another Library tab | Type `open` in the running terminal or run the same command again. |
| Use a particular browser | Run `npx artifacts-lab --no-open`. Open the printed address and enter the number from your tab in the starting terminal. |
| Choose a port | Use `npx artifacts-lab --port 4210`. Omit the port if it's busy. |
| Disconnect all tabs | Type `revoke` in the starting terminal. To reconnect, type `open`. |
| Stop Lab | Save changes and press **Ctrl+C** in the starting terminal. |
| Update | Stop the server, then run `npx artifacts-lab@latest`. |
| Run a particular build | Use `npx artifacts-lab@4.0.1`. Version 3 starts the older Windows launcher. |
| Run offline | Use `npx --offline artifacts-lab` after caching the package and registry metadata. |

Closing a tab leaves the server running. Automations and connected repositories remain available until you stop the server. **Lab starts** means the Node process starts. **Application opens** runs when you open or reload the installed app tab. Reconnecting to a running tab doesn't count as another open.

## Troubleshooting

* **I see a number.** Only a tab opened directly by Lab can connect automatically. A copied address, independently opened bookmark, expired session or browser that couldn't open the temporary page may need confirmation. Type `open` in the original terminal for a new Library tab. To keep this tab, type its number there instead. Never enter a number sent by someone else.
* **I still see the previous version.** Save your changes and stop that server before updating. Check the version in Settings. If your registry only has 3.x, use `npx artifacts-lab@4` to request the browser version explicitly.
* **Lab can't find my CLI.** Check that `copilot --version` works in a new terminal. After installing or changing PATH, restart Lab from that terminal. Use **Connections → Refresh**. If the CLI shows a different account, review it before reconnecting.
* **I lost the connection.** Keep the tab open. Copy any unsaved text. Restart Lab on the same port and reconnect that tab. Choose **Save draft** for text marked **Only in this tab**. Nothing is sent to an agent by reconnecting. Lab can only restore saved edits.
* **npm can't find the package.** Check the registry, proxy, authentication, certificates and cached version used by npm. Lab never selects a different registry automatically. An empty offline cache cannot install packages.

## Keep your library

Apps, versions, conversations and data live outside the npm cache. Desktop has its own independent library. To bring over an app, export the source, choose **Import an app** and review it in Studio. SDK 2 apps declare required, optional and alternative capabilities. Where Windows features are essential, such as PC Access in Tune my PC, use [Desktop](https://github.com/ThomasRohde/artifacts-lab/releases/latest).

For an older 3.x secondary library, quit the previous host, open **Settings → Review old library** and select an app. Lab checks compatibility, backs up the reviewed source and compiles a draft. The original data, permissions, history, schedules and connections remain in place. Keep the older version for those records.

For a complete backup, stop Lab and copy the library directory. The default is `~/.artifacts-lab-work`. The historical folder names are retained so upgrades find your apps. To use a different local folder, set `ARTIFACTS_LAB_WORK_HOME` before starting Lab. Keep it private and outside Desktop, npm, source trees and sync folders. Before upgrading a database, Lab verifies a recovery copy under `Profiles/Work/Recovery`. For recovery use a separate empty root, copy the saved database to `Profiles/Work/library.sqlite` and start the matching version there. Retain the original directory including its associated files.

[Optional integrations](browser-integrations.md) · [What's inside the package](browser-runtime.md) · [App SDK](sdk.md)
