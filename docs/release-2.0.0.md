# Artifacts Lab 2.0 for Windows

Describe an app in Studio, try it with sample data, then install it with its own window and Start shortcut. Apps can share the parts you choose. For example, Morning Brief can publish today’s agenda to Personal Dashboard while keeping the rest of your calendar private.

## Get started on Windows x64

1. Download [Artifacts-Lab-2.0.0-Setup-x64.exe](https://github.com/ThomasRohde/artifacts-lab/releases/download/v2.0.0/Artifacts-Lab-2.0.0-Setup-x64.exe). The updater verifies a signed checksum. The installer does not have a Windows Authenticode certificate.
2. For a fresh install, run setup, choose **Install**, then **Open Lab**. If you have a 1.x library, read the [migration guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/migration.md) first.
3. Press **F1** for nine narrated lessons with offline exercises. To explore without an AI account, open **Explorer → Playground** and simulate a calendar connection.

## Build apps that work together

* **Try a capability first.** Explorer has 119 operations with examples and 47 interactive UI components. Simulate a missing account, an exhausted allowance or a failed action before installing anything.
* **Build in Studio.** Choose the development agent and model. Studio uses the generated SDK, checks TypeScript and runs smoke tests. Choose a separate runtime AI route for installed apps. A paid key always needs an explicit choice.
* **Use your files locally.** Read and create common document formats. Search records by keyword or meaning with the bundled English model. Choose what an app may share with another.
* **Automate a routine.** Run workflows on a schedule or event. Inspect each step and review background access. A closed app can keep working while its profile remains in the tray.

Try [Quota, Morning Brief, Document Intelligence and Personal Dashboard](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/applications.md) from source. They use the same SDK as an ordinary project. Build their importable packages with `npm run apps` after building the checkout.

## Before you connect

Availability depends on the selected account, model, quota and local policy. Development access alone cannot establish runtime eligibility. Cloud media and separately metered models require explicit credentials. See [agents and charges](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/providers.md), [service coverage](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/services.md) and [what was verified](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/verification.md).

## Moving from 1.x

**SDK v2 requires app conversion.** Quit Lab from the tray, including any running Work profile. Keep a complete backup of each profile and your previous installer. Read the [migration and recovery guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.0.0/docs/migration.md) before running setup.

Use the x64 installer directly. On first opening an older profile, choose **Back up and upgrade** only when ready. Review each conversion in Studio, recheck permissions and recreate schedules. Downgrading in place cannot undo a profile upgrade.
