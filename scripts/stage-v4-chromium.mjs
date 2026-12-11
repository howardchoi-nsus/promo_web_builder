import {copyFile, mkdir, realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';

if (process.env.VERCEL === '1') {
  const require = createRequire(import.meta.url);
  const entry = await realpath(require.resolve('@sparticuz/chromium'));
  const source = join(dirname(entry), '..', 'bin');
  const destination = new URL('../runtime-assets/v4-chromium/', import.meta.url);
  await mkdir(destination, {recursive:true});
  for (const file of ['chromium.br','fonts.tar.br','swiftshader.tar.br','al2023.tar.br']) {
    await copyFile(join(source,file),new URL(file,destination));
  }
}
