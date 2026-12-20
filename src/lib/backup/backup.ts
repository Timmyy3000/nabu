import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { AwsClient } from 'aws4fetch'
import * as tar from 'tar'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')

const HOUR_MS = 60 * 60 * 1000
const METADATA_DATABASE = 'shared-spaces.sqlite'
const VAULT_TEMP_FILE = /\.[0-9a-f-]{36}\.tmp$/
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000
const BACKUP_KEY = /^nabu-backup-(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2}\.\d{3}Z)\.tar\.gz$/

export type BackupConfig = {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  prefix: string
  intervalMs: number
  retain: number
}

export type BackupResult = {
  status: 'created' | 'skipped'
  key: string
  pruned: string[]
}

function positiveInteger(env: Record<string, string | undefined>, name: string, fallback: number) {
  const raw = env[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive whole number.`)
  }
  return value
}

export function readBackupConfig(env: Record<string, string | undefined> = process.env): BackupConfig | null {
  const bucket = env.NABU_BACKUP_S3_BUCKET?.trim()
  if (!bucket) return null

  const required = [
    'NABU_BACKUP_S3_ENDPOINT',
    'NABU_BACKUP_S3_ACCESS_KEY_ID',
    'NABU_BACKUP_S3_SECRET_ACCESS_KEY',
  ] as const
  const missing = required.filter((name) => !env[name]?.trim())
  if (missing.length > 0) {
    throw new Error(`S3 backups need ${missing.join(', ')} when NABU_BACKUP_S3_BUCKET is set.`)
  }

  const prefix = env.NABU_BACKUP_S3_PREFIX?.trim().replace(/^\/+|\/+$/g, '') ?? 'nabu-backups'

  return {
    endpoint: env.NABU_BACKUP_S3_ENDPOINT!.trim().replace(/\/+$/, ''),
    bucket,
    region: env.NABU_BACKUP_S3_REGION?.trim() || 'auto',
    accessKeyId: env.NABU_BACKUP_S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: env.NABU_BACKUP_S3_SECRET_ACCESS_KEY!.trim(),
    prefix: prefix ? `${prefix}/` : '',
    intervalMs: positiveInteger(env, 'NABU_BACKUP_INTERVAL_HOURS', 24) * HOUR_MS,
    retain: positiveInteger(env, 'NABU_BACKUP_RETAIN', 14),
  }
}

function keyTime(key: string, prefix: string): number | null {
  const match = BACKUP_KEY.exec(key.slice(prefix.length))
  const time = key.startsWith(prefix) && match ? Date.parse(`${match[1]}:${match[2]}:${match[3]}`) : NaN
  return Number.isFinite(time) ? time : null
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function createBucket(config: BackupConfig) {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: config.region,
    retries: 2,
  })
  // Path-style URLs work on R2, MinIO, B2 and AWS without per-provider DNS rules.
  const bucketUrl = `${config.endpoint}/${encodeURIComponent(config.bucket)}`
  const objectUrl = (key: string) => `${bucketUrl}/${key.split('/').map(encodeURIComponent).join('/')}`

  async function send(method: string, url: string, body?: Uint8Array) {
    const response = await client.fetch(url, {
      method,
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: body ? { 'content-type': 'application/gzip' } : undefined,
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      throw new Error(`S3 ${method} failed with ${response.status}: ${detail}`)
    }
    return response
  }

  return {
    async listKeys(prefix: string) {
      const keys: string[] = []
      let token: string | null = null
      do {
        const query = new URLSearchParams({ 'list-type': '2', prefix })
        if (token) query.set('continuation-token', token)
        const xml = await (await send('GET', `${bucketUrl}?${query}`)).text()
        for (const match of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(decodeXml(match[1]))
        token = null
        if (/<IsTruncated>true<\/IsTruncated>/.test(xml)) {
          token = decodeXml(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '')
          if (!token) throw new Error('S3 listing was truncated without a continuation token.')
        }
      } while (token)
      return keys
    },
    put: (key: string, body: Uint8Array) => send('PUT', objectUrl(key), body),
    delete: (key: string) => send('DELETE', objectUrl(key)),
  }
}

async function createArchive(knowledgePath: string, dataPath: string, workDir: string) {
  if ((await readdir(knowledgePath)).length === 0) {
    // An empty vault usually means a lost volume mount; uploading it would rotate out real backups.
    throw new Error('Refusing to back up an empty vault. Check that KNOWLEDGE_PATH is mounted.')
  }
  const staging = path.join(workDir, 'staging')
  // ponytail: copies the vault to get a stable snapshot to tar; stream from the live tree if disk gets tight.
  await cp(knowledgePath, path.join(staging, 'knowledge'), {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source) => !VAULT_TEMP_FILE.test(source),
  })
  await mkdir(path.join(staging, 'app-data'), { recursive: true })

  const databasePath = path.join(dataPath, METADATA_DATABASE)
  const hasDatabase = await stat(databasePath).then(
    () => true,
    () => false,
  )
  if (hasDatabase) {
    const db = new DatabaseSync(databasePath, { readOnly: true, timeout: 5000 })
    try {
      // VACUUM INTO gives a consistent copy of a live WAL database; a file copy may not.
      db.prepare('VACUUM INTO ?').run(path.join(staging, 'app-data', METADATA_DATABASE))
    } finally {
      db.close()
    }
  }

  const archivePath = path.join(workDir, 'backup.tar.gz')
  await tar.create({ gzip: true, portable: true, file: archivePath, cwd: staging }, ['knowledge', 'app-data'])
  return archivePath
}

export async function runBackupIfDue(
  config: BackupConfig,
  input: { knowledgePath: string; dataPath: string; now?: Date },
): Promise<BackupResult> {
  const now = input.now ?? new Date()
  const bucket = createBucket(config)
  const existing = (await bucket.listKeys(config.prefix))
    .map((key) => ({ key, time: keyTime(key, config.prefix) }))
    // Unparseable or future-dated keys are left alone so they can neither block nor be pruned.
    .filter((entry): entry is { key: string; time: number } => entry.time !== null && entry.time <= now.getTime())
    .sort((a, b) => b.time - a.time)

  const newest = existing[0]
  if (newest && now.getTime() - newest.time < config.intervalMs) {
    return { status: 'skipped', key: newest.key, pruned: [] }
  }

  const key = `${config.prefix}nabu-backup-${now.toISOString().replace(/:/g, '-')}.tar.gz`
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'nabu-backup-'))
  try {
    const archivePath = await createArchive(input.knowledgePath, input.dataPath, workDir)
    // ponytail: single PUT buffers the archive in memory (S3 caps it at 5 GB); use multipart for huge vaults.
    await bucket.put(key, await readFile(archivePath))
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }

  const pruned = existing
    .slice(Math.max(config.retain - 1, 0))
    .map((entry) => entry.key)
    .reverse()
  for (const oldKey of pruned) await bucket.delete(oldKey)

  return { status: 'created', key, pruned }
}

const scheduleState = globalThis as typeof globalThis & { __nabuBackupScheduled?: boolean }

export function startBackupSchedule(resolvePaths: () => Promise<{ knowledgePath: string; dataPath: string }>) {
  if (scheduleState.__nabuBackupScheduled) return
  let config: BackupConfig | null
  try {
    config = readBackupConfig()
  } catch (error) {
    console.error(`[nabu] Backups disabled: ${(error as Error).message}`)
    return
  }
  if (!config) return
  scheduleState.__nabuBackupScheduled = true

  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const result = await runBackupIfDue(config, await resolvePaths())
      if (result.status === 'created') {
        console.info(`[nabu] Backup uploaded to ${config.bucket}/${result.key}; pruned ${result.pruned.length}.`)
      }
    } catch (error) {
      console.error(`[nabu] Backup failed: ${(error as Error).message}`)
    } finally {
      running = false
    }
  }

  console.info(
    `[nabu] S3 backups enabled: every ${config.intervalMs / HOUR_MS}h to ${config.bucket}/${config.prefix}, keeping ${config.retain}.`,
  )
  setTimeout(tick, 60_000).unref()
  setInterval(tick, HOUR_MS).unref()
}
