export interface PluginScaffoldOptions {
  id: string
  name?: string
  icon?: string
  dir?: string
  builtin?: boolean
}

export function validatePluginId(id: string): string | null
export function renderPluginFiles(options: PluginScaffoldOptions): Record<string, string>
export function scaffoldPlugin(options: PluginScaffoldOptions): {
  targetDir: string
  files: string[]
}
