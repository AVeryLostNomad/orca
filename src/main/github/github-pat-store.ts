import { mkdir, readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  readStoredCredentialToken,
  writeEncryptedCredential
} from '../credentials/integration-credential-file'

// Tokens for Orca-stored GitHub accounts; their metadata lives in GlobalSettings.githubPatAccounts.

function getTokenDir(): string {
  return join(homedir(), '.orca', 'github-tokens')
}

function getTokenPath(patId: string): string {
  return join(getTokenDir(), `${Buffer.from(patId).toString('base64url')}.enc`)
}

export async function saveGithubPatToken(patId: string, token: string): Promise<void> {
  await mkdir(getTokenDir(), { recursive: true })
  await writeEncryptedCredential('GitHub', getTokenPath(patId), token)
}

/** Null when no token is saved; throws when the saved token cannot be decrypted. */
export async function loadGithubPatToken(patId: string): Promise<string | null> {
  let raw: Buffer
  try {
    raw = await readFile(getTokenPath(patId))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
  return readStoredCredentialToken('GitHub', raw)
}

export async function deleteGithubPatToken(patId: string): Promise<void> {
  await rm(getTokenPath(patId), { force: true })
}
