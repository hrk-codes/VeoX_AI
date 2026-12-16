import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const uuidPattern = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const uuid = new RegExp(uuidPattern);

function checkId(id: string) {
  if (!uuid.test(id)) throw new Error('Invalid storage identifier.');
  return id;
}

function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

export class LocalStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async save(projectId: string, assetId: string, bytes: Buffer, format: 'json' | 'png' | 'mp4' = 'json') {
    const directory = join(this.root, checkId(projectId));
    const destination = join(directory, checkId(assetId) + '.' + format);
    const candidate = join(directory, randomUUID() + '.tmp');
    await mkdir(directory, {recursive: true, mode: 0o700});
    try {
      await writeFile(candidate, bytes, {flag: 'wx', mode: 0o600});
      await rename(candidate, destination);
    } catch (error) {
      await rm(candidate, {force: true}).catch(() => undefined);
      throw error;
    }
    return {size: bytes.length, sha256: sha256(bytes)};
  }

  async read(projectId: string, asset: {id: string; size_bytes: number; sha256: string}, format: 'json' | 'png' | 'mp4' = 'json') {
    const path = join(this.root, checkId(projectId), checkId(asset.id) + '.' + format);
    const bytes = await readFile(path);
    if (bytes.length !== asset.size_bytes || sha256(bytes) !== asset.sha256) {
      throw new Error('Stored asset failed integrity verification.');
    }
    return bytes;
  }

  async purge(projectId: string) {
    await rm(join(this.root, checkId(projectId)), {recursive: true, force: true});
  }
}
