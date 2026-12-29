# Artifacts Lab

Build a Windows app by describing it. Refine it in Studio, then install it with its own window, data and Start shortcut.

```powershell
npx artifacts-lab
npx artifacts-lab --profile work
npx artifacts-lab --profile personal
npx artifacts-lab@{{version}} --profile work
```

Use Windows x64 and x64 Node.js 22 or later with npm and npx. The default profile is Personal. Work opens directly into its own library and respects the administrator’s policy. Local apps and the narrated guide (F1) work without an AI account. Coding agents are optional and need their own permitted services.

## Optional PC Access

Open **Library → Examples** for Tune my PC, Process Lens and Toolbox. These apps ask before running Windows programs. Only approve code you trust with your Windows account. Even an inspection program can change files and use the network. The desktop includes its own execution helper. Individual operations may need a permitted local interpreter. Work blocks native execution by default. See [PC Access](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/pc-access.md).

## What npm installs

Approve both `artifacts-lab@{{version}}` and `@trohde/artifacts-lab-win32-x64@{{version}}` on your registry. npm handles authentication, registry access, proxy and CA configuration. The Windows dependency includes the desktop runtime, so first use requires a large transfer. No lifecycle scripts, external installer downloads, Git or administrator privileges are required. The launcher checks the publisher signature and file hashes. Windows executables are currently unsigned by Authenticode. Respect Windows and company controls.

## Updates and offline use

Quit the profile from the tray. In your approved npm environment, check with `npm view artifacts-lab version` and update with `npx artifacts-lab@latest --profile work`. Use `personal` for Personal. Your registry may offer a different latest version. After an online run, the same command with `npx --offline` and a cached package spec can run without registry access. A fresh cache needs the packages again. The profile’s Start menu shortcut works independently of npm.

If npm reports a missing package, authentication failure, certificate issue or policy error, check the exact pair with your registry administrator. Lab does not switch registries. If a newer copy has opened your library, request that version or later.

[Installation and troubleshooting](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/enterprise.md) · [SDK](https://github.com/ThomasRohde/artifacts-lab/blob/v{{version}}/docs/sdk.md) · [Issues](https://github.com/ThomasRohde/artifacts-lab/issues)
