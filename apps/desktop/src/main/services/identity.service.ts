import { settingsRepo } from '../db'
import crypto from 'crypto'
import { safeStorage } from 'electron'
import { AppService, ServicePriority } from './service.registry'

const SAFE_PREFIX = 'safe:'

export class IdentityService implements AppService {
  public priority = ServicePriority.CORE
  private deviceId: string | null = null
  private syncSecret: string | null = null

  constructor() {}

  async initialize(): Promise<void> {
    this.deviceId = await settingsRepo.get('device_id')
    if (!this.deviceId) {
      this.deviceId = crypto.randomUUID()
      await settingsRepo.set('device_id', this.deviceId)
    }

    const rawSecret = await settingsRepo.get('sync_secret')
    if (rawSecret) {
      if (rawSecret.startsWith(SAFE_PREFIX)) {
        try {
          if (safeStorage.isEncryptionAvailable()) {
            this.syncSecret = safeStorage.decryptString(
              Buffer.from(rawSecret.slice(SAFE_PREFIX.length), 'base64')
            )
          }
        } catch (err) {
          console.warn('[IdentityService] Failed to decrypt sync_secret, regenerating:', err)
        }
      } else {
        this.syncSecret = rawSecret
        // Migrate legacy plaintext secret to safeStorage when available
        if (safeStorage.isEncryptionAvailable()) {
          const encrypted = safeStorage.encryptString(rawSecret).toString('base64')
          await settingsRepo.set('sync_secret', `${SAFE_PREFIX}${encrypted}`)
        }
      }
    }

    if (!this.syncSecret) {
      this.syncSecret = crypto.randomBytes(32).toString('hex')
      if (safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(this.syncSecret).toString('base64')
        await settingsRepo.set('sync_secret', `${SAFE_PREFIX}${encrypted}`)
      } else {
        await settingsRepo.set('sync_secret', this.syncSecret)
      }
    }

    // Migration and initialization of multiple repositories
    const reposJson = await settingsRepo.get('source_repositories')
    if (!reposJson) {
      // Check for old single URL to migrate
      const oldUrl = await settingsRepo.get('template_repo_url')
      const initialRepos = oldUrl 
        ? [oldUrl] 
        : []
      
      await settingsRepo.set('source_repositories', JSON.stringify(initialRepos))
    }
  }

  async shutdown(): Promise<void> {
    // No specific shutdown logic needed for identity
  }

  getDeviceId(): string {
    return this.deviceId || ''
  }

  getSyncSecret(): string {
    return this.syncSecret || ''
  }

  /**
   * Generates the pairing payload for the QR code
   */
  async getPairingPayload(ip: string, port: number): Promise<string> {
    if (!this.deviceId || !this.syncSecret) await this.initialize()
    return `autakimi-pair://${ip}:${port}?secret=${this.syncSecret}&id=${this.deviceId}`
  }
}

export const identityService = new IdentityService()
