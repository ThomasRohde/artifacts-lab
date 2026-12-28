import type { Request, Environment } from './adapter'
import { stop } from '../contracts/errors'
import { exchange, cleanResponse } from './http'
import { opaque, mediaKey, recordCompletion } from './meter'
import type { Attachment } from '../shared/agent'
export const mediaModels: Record<string, string> = {
  'ai.images.generate': 'gpt-image-2.6-flare',
  'ai.images.edit': 'gpt-image-2.6-flare',
  'ai.audio.transcribe': 'gpt-transcribe',
  'ai.embeddings.create': 'text-embedding-3-small',
}
export function attach(image: string, index: number): Attachment {
  const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image)
  const mime = match?.[1]
  if (!match || !(mime === 'jpeg' ? match[2].startsWith('/9j/') : match[2].startsWith('iVBOR')))
    stop('INVALID', 'Use JPEG or PNG data.')
  return {
    name: 'image-' + index + (mime === 'jpeg' ? '.jpg' : '.png'),
    mime: 'image/' + mime,
    data: match[2],
  }
}
export function parseAudio(data: string) {
  const match = /^data:audio\/(mpeg|wav|webm);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data)
  if (!match) stop('INVALID', 'Provide a WAV, MP3 or WebM recording.')
  return {
    file: match[1] === 'mpeg' ? 'audio.mp3' : 'audio.' + match[1],
    blob: new Blob([Buffer.from(match[2], 'base64')], { type: 'audio/' + match[1] }),
  }
}
export async function media(env: Environment, r: Request, keyId: string) {
  const model = mediaModels[r.contract.id],
    input = r.input
  const { credentials: vault, transport } = env.hooks
  if (!model || !vault) stop('UNAVAILABLE')
  const token = await vault.read('media', keyId)
  const call = (path: string, body: FormData | Record<string, unknown>) =>
    exchange(new URL('https://api.openai.com/v1/' + path), token, r.caller.signal, body, transport)
  let result: any, tokens: unknown
  switch (r.contract.id) {
    case 'ai.images.edit':
    case 'ai.images.generate': {
      let res
      if (input.image) {
        const x = attach(input.image, 1)
        const form = new FormData()
        form.set('model', model)
        form.set('prompt', input.prompt)
        form.set('size', '1024x1024')
        form.set('output_format', 'jpeg')
        form.set('quality', 'low')
        form.set('image[]', new Blob([Buffer.from(x.data, 'base64')], { type: x.mime }), x.name)
        res = await call('images/edits', form)
      } else
        res = await call('images/generations', {
          model,
          prompt: input.prompt,
          n: 1,
          quality: 'low',
          size: '1024x1024',
          output_format: 'jpeg',
        })
      tokens = res?.usage?.total_tokens
      const b64 = res?.data?.[0]?.b64_json
      if (typeof b64 !== 'string' || !b64.startsWith('/9j/') || !/^[A-Za-z0-9+/=]+$/.test(b64))
        stop('BAD_RESPONSE')
      result = { image: 'data:image/jpeg;base64,' + b64, model }
      break
    }
    case 'ai.audio.transcribe': {
      const { blob, file } = parseAudio(input.audio)
      const form = new FormData()
      form.set('file', blob, file)
      form.set('model', model)
      const data = await call('audio/transcriptions', form)
      if (typeof data?.text !== 'string') stop('BAD_RESPONSE')
      tokens = data.usage?.total_tokens
      result = { text: data.text, model }
      break
    }
    case 'ai.embeddings.create': {
      const dimensions = 384
      const data = await call('embeddings', {
        model,
        input: input.texts,
        encoding_format: 'float',
        dimensions,
      })
      if (!Array.isArray(data?.data) || data.data.length !== input.texts.length || data.model !== model)
        stop('BAD_RESPONSE')
      tokens = data.usage?.total_tokens
      const vectors = data.data
        .sort((a: any, b: any) => a.index - b.index)
        .map((row: any, i: number) => {
          if (
            row.index !== i ||
            !Array.isArray(row.embedding) ||
            row.embedding.length !== dimensions ||
            row.embedding.some((x: unknown) => !Number.isFinite(x))
          )
            stop('BAD_RESPONSE')
          return row.embedding
        })
      result = {
        model,
        space: opaque('OpenAI', model, dimensions),
        vectors,
        tokens: data.usage?.total_tokens,
      }
      break
    }
  }
  if (!vault.list().some((k) => k.id === keyId)) stop('CHANGED')
  vault.verified(keyId)
  const value = cleanResponse(result)
  recordCompletion(env.db, mediaKey(keyId, model), tokens)
  return value
}
