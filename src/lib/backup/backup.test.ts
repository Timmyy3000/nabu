import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import * as tar from 'tar'
import { readBackupConfig, runBackupIfDue, type BackupConfig } from './backup'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')

const HOUR = 60 * 60 * 1000

type FakeS3 = { objects: Map<string, Uint8Array>; requests: string[]; failPut: boolean }

function xmlEscape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function installFakeS3(bucket: string, pageSize = 2): FakeS3 {
  const s3: FakeS3 = { objects: new Map(), requests: [], failPut: false }
  vi.stubGlobal('fetch', async (input: Request) => {
    const url = new URL(input.url)
    s3.requests.push(`${input.method} ${url.pathname}`)
    expect(input.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=test-key\//)
    const [, urlBucket, ...rest] = url.pathname.split('/')
    expect(urlBucket).toBe(bucket)
    const key = rest.map(decodeURIComponent).join('/')

    if (input.method === 'PUT') {
      if (s3.failPut) return new Response('<Error>SlowDown</Error>', { status: 503 })
      s3.objects.set(key, new Uint8Array(await input.arrayBuffer()))
      return new Response(null, { status: 200 })
    }
    if (input.method === 'DELETE') {
      s3.objects.delete(key)
      return new Response(null, { status: 204 })
    }
    if (input.method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = url.searchParams.get('prefix') ?? ''
      const all = [...s3.objects.keys()].filter((k) => k.startsWith(prefix)).sort()
      const start = Number(url.searchParams.get('continuation-token') ?? 0)
      const page = all.slice(start, start + pageSize)
      const truncated = start + pageSize < all.length
      const body = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>${page
        .map((k) => `<Contents><Key>${xmlEscape(k)}</Key><Size>1</Size></Contents>`)
        .join('')}<IsTruncated>${truncated}</IsTruncated>${
        truncated ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>` : ''
      }</ListBucketResult>`
      return new Response(body, { status: 200 })
    }
    return new Response('unexpected', { status: 400 })
  })
  return s3
}

const config: BackupConfig = {
  endpoint: 'https://account.r2.example.com',
  bucket: 'backups',
  region: 'auto',
  accessKeyId: 'test-key',
  secretAccessKey: 'test-secret',
  prefix: 'nabu/',
  intervalMs: 24 * HOUR,
  retain: 3,
}

const tempRoots: string[] = []
let knowledgePath: string
let dataPath: string
let writer: InstanceType<typeof DatabaseSync> | null = null

async function tempDir(label: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), `nabu-backup-${label}-`))
  tempRoots.push(dir)
  return dir
}

function backupKey(iso: string) {
  return `nabu/nabu-backup-${iso.replace(/:/g, '-')}.tar.gz`
}

beforeEach(async () => {
  knowledgePath = await tempDir('vault')
  dataPath = await tempDir('data')
  await mkdir(path.join(knowledgePath, 'ideas'), { recursive: true })
  await writeFile(path.join(knowledgePath, 'ideas', 'note.md'), '# Note\n\nhello [[other]]\n')
  writer = new DatabaseSync(path.join(dataPath, 'shared-spaces.sqlite'))
  writer.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE marker (value TEXT)')
  writer.exec("INSERT INTO marker VALUES ('kept')")
})

afterEach(async () => {
  writer?.close()
  writer = null
  vi.unstubAllGlobals()
  await Promise.allSettled(tempRoots.map((root) => rm(root, { recursive: true, force: true })))
  tempRoots.length = 0
})

describe('readBackupConfig', () => {
  it('is disabled when no bucket is configured', () => {
    expect(readBackupConfig({})).toBeNull()
  })

  it('applies daily schedule and two-week retention defaults', () => {
    expect(
      readBackupConfig({
        NABU_BACKUP_S3_BUCKET: 'b',
        NABU_BACKUP_S3_ENDPOINT: 'https://s3.example.com/',
        NABU_BACKUP_S3_ACCESS_KEY_ID: 'id',
        NABU_BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
      }),
    ).toEqual({
      endpoint: 'https://s3.example.com',
      bucket: 'b',
      region: 'auto',
      accessKeyId: 'id',
      secretAccessKey: 'secret',
      prefix: 'nabu-backups/',
      intervalMs: 24 * HOUR,
      retain: 14,
    })
  })

  it('reads explicit schedule, retention, region, and prefix', () => {
    expect(
      readBackupConfig({
        NABU_BACKUP_S3_BUCKET: 'b',
        NABU_BACKUP_S3_ENDPOINT: 'https://s3.us-east-1.amazonaws.com',
        NABU_BACKUP_S3_ACCESS_KEY_ID: 'id',
        NABU_BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
        NABU_BACKUP_S3_REGION: 'us-east-1',
        NABU_BACKUP_S3_PREFIX: 'prod',
        NABU_BACKUP_INTERVAL_HOURS: '6',
        NABU_BACKUP_RETAIN: '28',
      }),
    ).toMatchObject({ region: 'us-east-1', prefix: 'prod/', intervalMs: 6 * HOUR, retain: 28 })
  })

  it('rejects a partial configuration instead of silently skipping backups', () => {
    expect(() => readBackupConfig({ NABU_BACKUP_S3_BUCKET: 'b' })).toThrow(
      'NABU_BACKUP_S3_ENDPOINT, NABU_BACKUP_S3_ACCESS_KEY_ID, NABU_BACKUP_S3_SECRET_ACCESS_KEY',
    )
  })

  it('rejects prefixes with dot segments and endpoints with embedded credentials', () => {
    const base = {
      NABU_BACKUP_S3_BUCKET: 'b',
      NABU_BACKUP_S3_ENDPOINT: 'https://s3.example.com',
      NABU_BACKUP_S3_ACCESS_KEY_ID: 'id',
      NABU_BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    }
    expect(() => readBackupConfig({ ...base, NABU_BACKUP_S3_PREFIX: 'foo/../prod' })).toThrow('NABU_BACKUP_S3_PREFIX')
    let message = ''
    try {
      readBackupConfig({ ...base, NABU_BACKUP_S3_ENDPOINT: 'https://user:hunter2@s3.example.com' })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('NABU_BACKUP_S3_ENDPOINT')
    expect(message).not.toContain('hunter2')
  })

  it('rejects non-positive retention and interval', () => {
    const base = {
      NABU_BACKUP_S3_BUCKET: 'b',
      NABU_BACKUP_S3_ENDPOINT: 'https://s3.example.com',
      NABU_BACKUP_S3_ACCESS_KEY_ID: 'id',
      NABU_BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    }
    expect(() => readBackupConfig({ ...base, NABU_BACKUP_RETAIN: '0' })).toThrow('NABU_BACKUP_RETAIN')
    expect(() => readBackupConfig({ ...base, NABU_BACKUP_INTERVAL_HOURS: 'daily' })).toThrow(
      'NABU_BACKUP_INTERVAL_HOURS',
    )
  })
})

describe('runBackupIfDue', () => {
  it('uploads a tar.gz with the vault and a consistent metadata snapshot', async () => {
    const s3 = installFakeS3('backups')
    const now = new Date('2026-12-20T03:00:00.000Z')

    const result = await runBackupIfDue(config, { knowledgePath, dataPath, now })

    expect(result).toEqual({ status: 'created', key: backupKey('2026-12-20T03:00:00.000Z'), pruned: [] })
    const archive = s3.objects.get(backupKey('2026-12-20T03:00:00.000Z'))!
    const extracted = await tempDir('extract')
    await writeFile(path.join(extracted, 'backup.tar.gz'), archive)
    await tar.extract({ file: path.join(extracted, 'backup.tar.gz'), cwd: extracted })

    expect(await readFile(path.join(extracted, 'knowledge', 'ideas', 'note.md'), 'utf8')).toBe(
      '# Note\n\nhello [[other]]\n',
    )
    const restored = new DatabaseSync(path.join(extracted, 'app-data', 'shared-spaces.sqlite'))
    expect(restored.prepare('SELECT value FROM marker').get()).toEqual({ value: 'kept' })
    restored.close()
  })

  it('backs up the vault alone when no metadata database exists yet', async () => {
    const s3 = installFakeS3('backups')
    const emptyData = await tempDir('empty-data')

    const result = await runBackupIfDue(config, { knowledgePath, dataPath: emptyData, now: new Date() })

    expect(result.status).toBe('created')
    expect(s3.objects.size).toBe(1)
  })

  it('skips when the newest backup is younger than the interval, even after a restart', async () => {
    const s3 = installFakeS3('backups')
    s3.objects.set(backupKey('2026-12-20T03:00:00.000Z'), new Uint8Array([1]))

    const result = await runBackupIfDue(config, {
      knowledgePath,
      dataPath,
      now: new Date('2026-12-21T02:59:00.000Z'),
    })

    expect(result).toEqual({ status: 'skipped', key: backupKey('2026-12-20T03:00:00.000Z'), pruned: [] })
    expect(s3.requests.some((r) => r.startsWith('PUT'))).toBe(false)
  })

  it('keeps only the newest backups across paginated listings and never touches foreign objects', async () => {
    const s3 = installFakeS3('backups', 2)
    for (const day of ['15', '16', '17', '18']) {
      s3.objects.set(backupKey(`2026-12-${day}T03:00:00.000Z`), new Uint8Array([1]))
    }
    s3.objects.set('nabu/manual-export.tar.gz', new Uint8Array([1]))
    s3.objects.set('other/nabu-backup-2020-01-01T00-00-00.000Z.tar.gz', new Uint8Array([1]))

    const result = await runBackupIfDue(config, {
      knowledgePath,
      dataPath,
      now: new Date('2026-12-20T03:00:00.000Z'),
    })

    expect(result.pruned).toEqual([
      backupKey('2026-12-15T03:00:00.000Z'),
      backupKey('2026-12-16T03:00:00.000Z'),
    ])
    expect([...s3.objects.keys()].sort()).toEqual([
      'nabu/manual-export.tar.gz',
      backupKey('2026-12-17T03:00:00.000Z'),
      backupKey('2026-12-18T03:00:00.000Z'),
      backupKey('2026-12-20T03:00:00.000Z'),
      'other/nabu-backup-2020-01-01T00-00-00.000Z.tar.gz',
    ])
  })

  it('ignores future-dated and malformed backup keys instead of letting them block or be pruned', async () => {
    const s3 = installFakeS3('backups')
    s3.objects.set(backupKey('2099-01-01T00:00:00.000Z'), new Uint8Array([1]))
    s3.objects.set('nabu/nabu-backup-2026-13-45T00-00-00.000Z.tar.gz', new Uint8Array([1]))
    s3.objects.set('nabu/nabu-backup-2026-02-31T00-00-00.000Z.tar.gz', new Uint8Array([1]))

    const result = await runBackupIfDue(
      { ...config, retain: 1 },
      { knowledgePath, dataPath, now: new Date('2026-12-20T03:00:00.000Z') },
    )

    expect(result).toEqual({ status: 'created', key: backupKey('2026-12-20T03:00:00.000Z'), pruned: [] })
    expect(s3.objects.size).toBe(4)
  })

  it('refuses to upload an empty vault so a lost mount cannot rotate out real backups', async () => {
    const s3 = installFakeS3('backups')
    s3.objects.set(backupKey('2026-12-18T03:00:00.000Z'), new Uint8Array([1]))
    const emptyVault = await tempDir('empty-vault')

    await expect(
      runBackupIfDue(
        { ...config, retain: 1 },
        { knowledgePath: emptyVault, dataPath, now: new Date('2026-12-20T03:00:00.000Z') },
      ),
    ).rejects.toThrow('Refusing to back up an empty vault')
    expect([...s3.objects.keys()]).toEqual([backupKey('2026-12-18T03:00:00.000Z')])
  })

  it('refuses a vault that holds only empty folders and in-progress temp files', async () => {
    installFakeS3('backups')
    const hollowVault = await tempDir('hollow-vault')
    await mkdir(path.join(hollowVault, 'empty', 'nested'), { recursive: true })
    await writeFile(path.join(hollowVault, '.a.md.0b6f2c1e-1f7a-4c39-9a8d-5f0e7f1b2c3d.tmp'), 'partial')

    await expect(
      runBackupIfDue(config, { knowledgePath: hollowVault, dataPath, now: new Date() }),
    ).rejects.toThrow('Refusing to back up an empty vault')
  })

  it('backs up the contents of a symlinked vault root', async () => {
    const s3 = installFakeS3('backups')
    const linkParent = await tempDir('vault-link')
    const linkedVault = path.join(linkParent, 'vault')
    await symlink(knowledgePath, linkedVault, 'junction')

    const result = await runBackupIfDue(config, { knowledgePath: linkedVault, dataPath, now: new Date() })

    const extracted = await tempDir('extract-link')
    await writeFile(path.join(extracted, 'b.tar.gz'), s3.objects.get(result.key)!)
    await tar.extract({ file: path.join(extracted, 'b.tar.gz'), cwd: extracted })
    expect(await readFile(path.join(extracted, 'knowledge', 'ideas', 'note.md'), 'utf8')).toBe(
      '# Note\n\nhello [[other]]\n',
    )
  })

  it('leaves in-progress vault temp files out of the archive', async () => {
    const s3 = installFakeS3('backups')
    await writeFile(path.join(knowledgePath, 'ideas', '.note.md.0b6f2c1e-1f7a-4c39-9a8d-5f0e7f1b2c3d.tmp'), 'partial')

    const result = await runBackupIfDue(config, { knowledgePath, dataPath, now: new Date() })

    const extracted = await tempDir('extract-temp')
    await writeFile(path.join(extracted, 'b.tar.gz'), s3.objects.get(result.key)!)
    const entries: string[] = []
    await tar.list({ file: path.join(extracted, 'b.tar.gz'), onReadEntry: (entry) => entries.push(entry.path) })
    expect(entries.filter((entry) => entry.endsWith('.tmp'))).toEqual([])
    expect(entries).toContain('knowledge/ideas/note.md')
  })

  it('does not prune anything when the upload fails', async () => {
    const s3 = installFakeS3('backups')
    for (const day of ['15', '16', '17', '18']) {
      s3.objects.set(backupKey(`2026-12-${day}T03:00:00.000Z`), new Uint8Array([1]))
    }
    s3.failPut = true

    await expect(
      runBackupIfDue(config, { knowledgePath, dataPath, now: new Date('2026-12-20T03:00:00.000Z') }),
    ).rejects.toThrow('S3 PUT failed with 503')
    expect(s3.objects.size).toBe(4)
  })
})
