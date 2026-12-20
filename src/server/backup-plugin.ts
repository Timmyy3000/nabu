import { startBackupSchedule } from '../lib/backup/backup'
import { resolveSharedSpaceDataPath } from '../lib/shared-spaces/store'
import { getVaultConfig } from '../lib/vault/config'

export default function backupPlugin() {
  startBackupSchedule(async () => ({
    knowledgePath: (await getVaultConfig()).rootPath,
    dataPath: resolveSharedSpaceDataPath(),
  }))
}
