import { networkClient } from './network'
import { repositoryService } from './repository.service'
import { keiyoushiService } from './keiyoushi.service'

export interface ScrapingTemplate {
  id: string
  name: string
  generate(baseUrl: string, ua: string): string
}

export class TemplateService {
  private static instance: TemplateService
  private templates = new Map<string, ScrapingTemplate>()

  public static getInstance(): TemplateService {
    if (!TemplateService.instance) {
      TemplateService.instance = new TemplateService()
    }
    return TemplateService.instance
  }

  async hydrateManifest(manifest: any): Promise<{ success: boolean; count: number }> {
    try {
      if (
        Boolean(manifest.isKeiyoushi) ||
        keiyoushiService.isKeiyoushiUrl(manifest.baseUrl) ||
        manifest.catalogs?.manga === 'index.json' ||
        manifest.catalogs?.manga === 'index.min.json'
      ) {
        return { success: true, count: 0 }
      }

      const fetchUrl = `${manifest.baseUrl}${manifest.templates}`
      return await this.fetchTemplates(fetchUrl)
    } catch (e) {
      console.error(`[TemplateService] Error hydrating manifest at ${manifest.baseUrl}:`, e)
      return { success: false, count: 0 }
    }
  }

  /**
   * Fetches template definitions from multiple remote JSON files
   */
  async loadAllRepositories(urls: string[]): Promise<{ success: boolean; totalCount: number }> {
    let totalCount = 0
    for (const url of urls) {
      try {
        const manifest = await repositoryService.resolveManifest(url)
        const fetchUrl = `${manifest.baseUrl}${manifest.templates}`
        const res = await this.fetchTemplates(fetchUrl)
        if (res.success) totalCount += res.count
      } catch (e) {
        console.error(`[TemplateService] Error resolving manifest for ${url}:`, e)
      }
    }
    return { success: true, totalCount }
  }

  /**
   * Fetches template definitions from a remote JSON file
   */
  async fetchTemplates(url: string, depth = 0): Promise<{ success: boolean; count: number; error?: string }> {
    try {
      if (depth > 2) {
        throw new Error('Template manifest redirect depth exceeded')
      }
      const res = await networkClient.fetch(url)
      if (!res.ok) throw new Error(`Failed to fetch templates: ${res.error}`)

      const response = res.value
      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}: Failed to retrieve file`)
      }

      const contentType = response.headers.get('content-type') || ''
      if (contentType.includes('text/html')) {
        throw new Error('Expected JSON response, but received HTML. Please make sure the URL points to a valid templates.json file.')
      }

      const data = await response.json()

      // If data is a repository manifest pointing to a relative templates file, resolve and fetch that file
      if (typeof data.templates === 'string') {
        const resolvedUrl = new URL(data.templates, url).toString()
        if (resolvedUrl === url) {
          throw new Error('Cyclic templates manifest reference detected')
        }
        return this.fetchTemplates(resolvedUrl, depth + 1)
      }

      if (!data.templates || !Array.isArray(data.templates)) {
        // If it's a Keiyoushi manifest or catalog-only manifest with no templates, succeed gracefully
        if (data.catalogs || data.sources || data.isKeiyoushi) {
          return { success: true, count: 0 }
        }
        throw new Error('Invalid template repository format')
      }

      for (const item of data.templates) {
        this.registerDynamicTemplate(item)
      }

      return { success: true, count: data.templates.length }
    } catch (err: any) {
      console.error('[TemplateService] Fetch failed:', err)
      return { success: false, count: 0, error: err.message }
    }
  }

  /**
   * Registers a template from a dynamic JSON definition
   */
  private registerDynamicTemplate(def: { id: string; name: string; generator: string }) {
    try {
      this.templates.set(def.id, {
        id: def.id,
        name: def.name,
        generate: (baseUrl: string, ua: string) => {
          const match = def.generator.match(/return\s*`([\s\S]*)`/)
          if (!match) {
            throw new Error('Invalid template generator format: must return a backtick string.')
          }
          let content = match[1]
          const safeLiteral = (s: string) => JSON.stringify(s).slice(1, -1).replace(/'/g, "\\'")

          content = content.replace(/\${JSON\.stringify\(baseUrl\)}/g, () => JSON.stringify(baseUrl))
          content = content.replace(/\${JSON\.stringify\(ua\)}/g, () => JSON.stringify(ua))
          content = content.replace(/\${baseUrl}/g, () => safeLiteral(baseUrl))
          content = content.replace(/\${ua}/g, () => safeLiteral(ua))
          content = content.replace(/\\`/g, '`')

          return content
        }
      })

      console.log(`[TemplateService] Registered template: ${def.name}`)
    } catch (err) {
      console.error(`[TemplateService] Failed to register template ${def.name}:`, err)
    }
  }

  getTemplate(id: string): ScrapingTemplate | undefined {
    return this.templates.get(id)
  }

  getAllTemplates(): ScrapingTemplate[] {
    return Array.from(this.templates.values())
  }
}

export const templateService = TemplateService.getInstance()
