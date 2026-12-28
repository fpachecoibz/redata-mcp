import { cp, rm } from 'node:fs/promises';

import { $ } from 'bun';

import packageJson from '../package.json' with { type: 'json' };
import serverJson from '../server.json' with { type: 'json' };

const folder = 'extension';
const entryPoint = 'server/index.mjs';

/**
 * Manifest of the extension for Claude Desktop, with the details of the package and of the listing in
 * the MCP Registry.
 */
const manifest = {
  manifest_version: '0.3',
  name: packageJson.name,
  display_name: serverJson.title,
  version: packageJson.version,
  description: serverJson.description,
  long_description: packageJson.description,
  author: { name: 'Fernando Pacheco Ibáñez', url: 'https://github.com/fpachecoibz' },
  repository: packageJson.repository,
  homepage: packageJson.homepage,
  support: packageJson.bugs,
  license: packageJson.license,
  keywords: packageJson.keywords,
  server: {
    type: 'node',
    entry_point: entryPoint,
    mcp_config: {
      command: 'node',
      args: [`\${__dirname}/${entryPoint}`],
    },
  },
  tools_generated: true,
  compatibility: {
    platforms: ['darwin', 'win32', 'linux'],
    runtimes: { node: packageJson.engines.node },
  },
};

await rm(folder, { recursive: true, force: true });

const { metafile } = await Bun.build({
  entrypoints: ['src/index.ts'],
  metafile: true,
  minify: true,
  naming: entryPoint,
  outdir: folder,
  target: 'node',
});

const bundledPackages = new Set(
  Object.keys(metafile?.inputs ?? {}).flatMap(
    (path) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path)?.[1] ?? [],
  ),
);

await cp('LICENSE', `${folder}/LICENSE`);
await Promise.all(
  [...bundledPackages].map(async (name) =>
    cp(`node_modules/${name}/LICENSE`, `${folder}/licenses/${name}/LICENSE`),
  ),
);
await Bun.write(`${folder}/manifest.json`, JSON.stringify(manifest, undefined, 2));
await $`zip -q -r -D -X ${packageJson.name}.mcpb manifest.json LICENSE licenses server`.cwd(folder);
