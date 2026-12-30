export function audioFile(path: string) {
  return /\.(mp3|wav|m4a|m4b|flac|aac)$/i.test(path)
}
