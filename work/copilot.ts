// The Work bundle includes only the SDK transport to an independently installed CLI.
// Block both SDK paths to an embedded native runtime, including its downloader.
export async function ensureRuntimeBundle(): Promise<never> {
  throw Error('Connect your installed CLI in Connections.')
}
export class FfiRuntimeHost {
  constructor() {
    throw Error('Use an installed CLI to connect an agent in the browser.')
  }
}
