import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import highlight from 'rehype-highlight'
import type { Props } from './controls'
export default function Formatted({ text, onLink }: Props<'Markdown'>) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      rehypePlugins={text.length < 90000 ? [highlight] : []}
      disallowedElements={[
        'img',
        'input',
        'video',
        'audio',
        'iframe',
        'textarea',
        'source',
        'script',
        'style',
        'form',
      ]}
      components={{
        a: ({ children, href }) =>
          href && /^https?:\/\//.test(href) && onLink ? (
            <button type="button" className="ui-link" title={href} onClick={() => onLink(href)}>
              {children}
            </button>
          ) : (
            <span>{children}</span>
          ),
      }}
    >
      {text}
    </Markdown>
  )
}
