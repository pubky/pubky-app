// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeIndexFile, encodeIndexFile, INDEX_FILE_VERSION } from './indexFile';
import { folderOf, hotPath } from './savedIndex.layout';
import { createSocialDomain } from './social/social.domain';

// docs/saved-index-format.md specifies the files for programs other than the app; its example must stay a file the
// app reads and writes byte for byte, so the page changes with the format.
const SPEC = readFileSync(join(process.cwd(), 'docs/saved-index-format.md'), 'utf8');

function example(): unknown {
  const block = /<!-- saved-index-example:start -->\s*```json\n([\s\S]*?)```\s*<!-- saved-index-example:end -->/.exec(
    SPEC,
  );
  if (block === null) throw new Error('docs/saved-index-format.md has no example block');
  return JSON.parse(block[1]);
}

describe('docs/saved-index-format.md', () => {
  it('names the version and the folder the app uses', async () => {
    expect(SPEC).toContain(`# Saved index format, version ${INDEX_FILE_VERSION}`);
    const folder = await folderOf(createSocialDomain().groups.map(({ id }) => id));
    // The folder the app gives the library (`INDEXER_FILES_PATH`); the library may not import app config.
    expect(SPEC).toContain(`/priv/app.pubky/v1/index/${INDEX_FILE_VERSION}/g<tag>/`);
    expect(SPEC).toContain(`its folder is \`${hotPath(folder).replace(/hot$/, '')}\``);
  });

  it('has an example the app reads and writes back as it is', async () => {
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
