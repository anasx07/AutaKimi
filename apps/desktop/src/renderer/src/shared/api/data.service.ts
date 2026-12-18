import { useUIStore } from '../model/ui.store'
import {
  DataService,
  DatabaseService,
  NetworkBridge,
  BypassService,
  setBypassStatusListener,
  ExtensionService,
  DownloadService,
  WindowService,
  SystemService,
  SourceService,
  PluginService,
  SyncService,
  TrackerService,
  BackupService,
  DiscordService
} from '@common/client/data.service'

setBypassStatusListener((isBypassing, domain) => {
  useUIStore.getState().setIsCfBypassing(isBypassing, domain)
})

export {
  DataService,
  DatabaseService,
  NetworkBridge,
  BypassService,
  ExtensionService,
  DownloadService,
  WindowService,
  SystemService,
  SourceService,
  PluginService,
  SyncService,
  TrackerService,
  BackupService,
  DiscordService
}
