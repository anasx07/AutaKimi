export type ExtensionStatus = 'supported' | 'partial' | 'broken'

export interface Extension {
  name: string
  pkg: string
  version: string
  lang: string
  icon?: string
  nsfw?: boolean
  hasReadme?: boolean
  hasChangelog?: boolean
  status?: ExtensionStatus | string
  isFullySupported?: boolean
  type?: 'manga' | 'anime'
}

export interface RepoResponse {
  extensions?: Extension[]
  error?: string
}
