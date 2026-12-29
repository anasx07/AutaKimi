import type {
  InstallPluginArgs,
  PluginExecuteResult,
  PluginView
} from '@common/services/plugin.service'
import { getApi, callIpc } from './base'

type ExtendedPluginsApi = ReturnType<typeof getApi>['plugins'] & {
  execute?: (
    id: string,
    context?: Record<string, unknown>
  ) => Promise<{ ok: true; value: PluginExecuteResult } | { ok: false; error: string }>
  getSettings?: (
    id: string
  ) => Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; error: string }>
  setSettings?: (
    id: string,
    settings: Record<string, unknown>
  ) => Promise<{ ok: true; value: { success: boolean } } | { ok: false; error: string }>
}

export const PluginService = {
  getAll: () => callIpc(() => getApi().plugins.getAll()) as Promise<PluginView[]>,
  toggle: (id: string, enabled: boolean) => callIpc(() => getApi().plugins.toggle(id, enabled)),
  install: (plugin: InstallPluginArgs) =>
    callIpc(() => getApi().plugins.install(plugin as unknown as Parameters<ExtendedPluginsApi['install']>[0])),
  uninstall: (id: string) => callIpc(() => getApi().plugins.uninstall(id)),
  execute: (id: string, context?: Record<string, unknown>) =>
    callIpc(() => (getApi().plugins as ExtendedPluginsApi).execute!(id, context)) as Promise<PluginExecuteResult>,
  getSettings: (id: string) =>
    callIpc(() => (getApi().plugins as ExtendedPluginsApi).getSettings!(id)) as Promise<Record<string, unknown>>,
  setSettings: (id: string, settings: Record<string, unknown>) =>
    callIpc(() => (getApi().plugins as ExtendedPluginsApi).setSettings!(id, settings)) as Promise<{ success: boolean }>
}
