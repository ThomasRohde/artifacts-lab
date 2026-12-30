# Artifacts Lab

Build your own apps in a browser. Describe what you want in Studio, try the live preview, edit the source and keep the result in your Library.

```powershell
npx artifacts-lab
```

You'll need Windows, Node.js 24 or newer, npm and an existing browser such as Chrome or Edge. The Library opens automatically. Keep the terminal running while you use Lab.

## Try it now

* **Search a document.** Choose **Examples → Document Intelligence → Install & open**. Pick a file and search it locally. No AI account required.
* **Build an app.** Choose **Use my Copilot CLI** to connect [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli). Check the account and model, then try “Make a project notebook with searchable notes, tags and a list of decisions.” Use the live preview to refine it. Install the result and open it in a new tab.
* **Explore development activity.** Open **Developer Pulse** from Examples. Try its practice workspace, follow a session and drill into a failed test. Open the source in Studio to adapt it.

Your apps, drafts and data stay on this PC outside the npm cache. Lab includes the editor, local search model and examples. There are no npm runtime dependencies, lifecycle scripts, installers or bundled browsers.

## Add Lab to Start

In Chrome or Edge, choose **Install Lab** and confirm in the browser. You can also install from the browser menu. Open **Artifacts Lab (Browser)** from Start or right-click its taskbar icon for **New app**, **Examples**, **Activity** and **Lab Guide**. Your tabs and installed window share the same library.

Keep the terminal running for your apps and Studio. After restarting your PC, run `npx artifacts-lab` again. The installed window can reconnect automatically in the same browser. **Settings → Offline guide** shows when the three narrated lessons are available without the server. Optional notifications show an attention count while the window is in the background.

## Everyday commands

| Goal | Command |
| --- | --- |
| Reopen the Library | Type `open` in the running terminal |
| Stop Lab | Press **Ctrl+C** |
| Update | Stop Lab and run `npx artifacts-lab@latest` |
| Start offline with a populated cache | `npx --offline artifacts-lab` |
| Choose your own browser and port | `npx artifacts-lab --no-open --port 4210` |

Version 4 opens in your browser. Version 3 remains available with `npx artifacts-lab@3` for the older Windows launcher. For native windows, per-app Windows shortcuts and PC Access, use [Artifacts Lab Desktop](https://github.com/ThomasRohde/artifacts-lab/releases/latest). Your Desktop library stays separate.

[Browser guide](https://github.com/ThomasRohde/artifacts-lab/blob/main/docs/browser.md) · [What's inside the package](https://github.com/ThomasRohde/artifacts-lab/blob/main/docs/browser-runtime.md) · [Source and SDK](https://github.com/ThomasRohde/artifacts-lab)
