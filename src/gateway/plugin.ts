import { join } from 'node:path'
import { localFolder, replace } from './pipe'
export function writeLocalPlugin(dir: string, exe: string, profile: string, client: string) {
  const slug = 'lab-' + profile.toLowerCase() + '-' + client.slice(0, 8)
  const folder = join(dir, 'plugins', slug)
  for (const path of [
    dir,
    join(dir, '.agents'),
    join(dir, '.agents', 'plugins'),
    join(dir, 'plugins'),
    folder,
    join(folder, '.codex-plugin'),
  ])
    localFolder(path)
  const json = (path: string, data: unknown) => replace(path, JSON.stringify(data, null, 2) + '\n')
  json(join(dir, '.agents', 'plugins', 'marketplace.json'), {
    name: slug,
    plugins: [
      {
        name: slug,
        source: { source: 'local', path: './plugins/' + slug },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Productivity',
      },
    ],
  })
  json(join(folder, '.codex-plugin', 'plugin.json'), {
    name: slug,
    version: '1.0.0',
    description: 'Use approved Artifacts Lab capabilities in ' + profile + ' on this computer.',
    mcpServers: './.mcp.json',
    interface: {
      displayName: 'Artifacts Lab · ' + profile,
      shortDescription: 'Approved local application tools',
    },
  })
  json(join(folder, '.mcp.json'), {
    mcpServers: {
      [slug]: {
        type: 'stdio',
        command: exe,
        args: ['mcp', '--stdio', '--profile', profile.toLowerCase(), '--client', client],
      },
    },
  })
}
