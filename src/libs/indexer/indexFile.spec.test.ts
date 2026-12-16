// @vitest-environment node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeIndexFile, encodeIndexFile, INDEX_FILE_MAX_BYTES, INDEX_FILE_VERSION } from './indexFile';
import { folderOf, hotPath } from './savedIndex.layout';
import { createSocialDomain } from './social/social.domain';

// saved-index-format.md specifies the files for other programs; its example must stay a file this library reads and
// writes byte for byte, so the page changes with the format.
const SPEC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'saved-index-format.md'), 'utf8');

function example(): unknown {
  const block = /<!-- saved-index-example:start -->\s*```json\n([\s\S]*?)```\s*<!-- saved-index-example:end -->/.exec(
    SPEC,
  );
  if (block === null) throw new Error('saved-index-format.md has no example block');
  return JSON.parse(block[1]);
}

describe('saved-index-format.md', () => {
  it('names the version, the folder and the unpack cap of this library', async () => {
    expect(SPEC).toContain(`# Saved index format, version ${INDEX_FILE_VERSION}`);
    const folder = await folderOf(createSocialDomain().groups.map(({ id }) => id));
    expect(SPEC).toContain(`<root>${INDEX_FILE_VERSION}/g<tag>/`);
    expect(SPEC).toContain(`its folder is \`${hotPath(folder).replace(/hot$/, '')}\``);
    expect(SPEC).toContain(`past ${INDEX_FILE_MAX_BYTES / 1024 / 1024} MB (\`INDEX_FILE_MAX_BYTES\``);
  });

  it('has an example this library reads and writes back as it is', async () => {
    const json = example();
    const model = await decodeIndexFile(gzipSync(JSON.stringify(json)));
    expect(model).toMatchObject({
      part: { kind: 'hot', shards: 0, folded: [{ writer: 'w1a2b3c4d5', gen: 3 }] },
      seed: 'alice',
      members: [
        { user: 'alice', hop: 0 },
        { user: 'bob', hop: 1 },
      ],
    });
    expect(model.runs.flatMap((run) => run.entries)).toHaveLength(5);
    expect(JSON.parse(gunzipSync(await encodeIndexFile(model)).toString('utf8'))).toEqual(json);
  });
});
