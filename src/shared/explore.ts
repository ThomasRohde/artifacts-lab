export type Trial = {
  id: string
  input: Record<string, unknown>
  scenario: string
  live: boolean
  key: string
}
export type TrialResult = {
  live: boolean
  value?: unknown
  code?: string
  error?: string
  recovery?: string
  elapsed: number
}
export const playgroundId = 'inventory'
export const canReadHere = (id: string) =>
  [
    'system.resources.read',
    'system.info',
    'ai.usage.sources',
    'ai.usage.read',
    'ai.usage.history',
    'calendar.events.read',
    'mail.messages.search',
    'mail.messages.read',
    'contacts.search',
    'tasks.list',
    'messages.search',
    'repositories.issues.read',
    'web.json',
    'web.text',
  ].includes(id)
export const canReviewInPreview = (id: string) =>
  canReadHere(id) ||
  [
    'pc.execute',
    'pc.run',
    'pc.pickFolder',
    'pc.runtimes',
    'clipboard.readText',
    'clipboard.readImage',
    'clipboard.writeText',
    'clipboard.writeImage',
    'notifications.show',
    'ai.text.generate',
    'ai.structured.generate',
    'ai.text.summarize',
    'ai.text.classify',
    'ai.structured.extract',
    'ai.vision.analyze',
    'ai.images.generate',
    'ai.images.edit',
    'ai.audio.synthesize',
    'ai.audio.transcribe',
    'ai.embeddings.create',
  ].includes(id)
