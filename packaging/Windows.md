# Artifacts Lab for Windows x64

This package supplies the signed runtime metadata and the compressed, per-user desktop payload for `artifacts-lab@{{version}}`. Approve or mirror both packages at the same version. Start with `npx artifacts-lab@{{version}} --profile work` or `--profile personal`.

The launcher checks the publisher signature and the setup digest before extraction, then verifies every runtime file before startup. Use the launcher to provision the application. This package has no install hooks. The setup executable has no Authenticode signature.

The desktop includes the optional PC Access worker. Installation runs no application scripts and grants no PC operations. Native code you later approve can act as your Windows account.

The extracted program includes Artifacts Lab License.txt, third-party notices and Chromium and Electron licences.
