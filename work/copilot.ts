// The Work bundle includes only the SDK transport to an independently installed CLI.
// Block both SDK paths to an embedded native runtime, including its downloader.
export async function ensureRuntimeBundle(): Promise<never> {
  throw Error('Work requires a policy-approved local agent.')
}
export class FfiRuntimeHost {
  constructor() {
    throw Error('Native agent runtimes are disabled in Work.')
  }
}
