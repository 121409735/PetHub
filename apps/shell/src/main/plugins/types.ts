export type PluginErrorStage = 'manifest' | 'compile' | 'load' | 'runtime'

export interface PluginError {
  pluginId: string
  stage: PluginErrorStage
  message: string
  file?: string
  missingFields?: string[]
}
