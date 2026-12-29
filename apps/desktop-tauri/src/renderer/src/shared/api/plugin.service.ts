import { getApi, callIpc } from './base'

export const PluginService = {
  getAll: () => callIpc(() => getApi().plugins.getAll()),
  toggle: (id: string, enabled: boolean) => callIpc(() => getApi().plugins.toggle(id, enabled)),
  install: (plugin: any) => callIpc(() => getApi().plugins.install(plugin)),
  uninstall: (id: string) => callIpc(() => getApi().plugins.uninstall(id)),
  execute: (id: string, context?: Record<string, unknown>) =>
    callIpc(() => (getApi().plugins as any).execute(id, context)),
  getSettings: (id: string) =>
    callIpc(() => (getApi().plugins as any).getSettings(id)),
  setSettings: (id: string, settings: Record<string, unknown>) =>
    callIpc(() => (getApi().plugins as any).setSettings(id, settings))
}
