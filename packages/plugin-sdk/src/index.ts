export interface CommandOptions {
  icon?: string
  run: () => void | Promise<void>
}

export interface PanelRequest {
  id?: string
  title?: string
  props?: Record<string, unknown>
}

export interface PanelProps {
  props: Record<string, unknown>
  close(): void
  toast(message: string): void
}

export type PanelComponent = (props: PanelProps) => unknown

export interface UiApi {
  panel(request?: PanelRequest): void
  toast(message: string): void
}

export interface HttpRequestOptions {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface HttpResponse {
  ok: boolean
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  url: string
}

export interface HttpApi {
  request(request: string | HttpRequestOptions): Promise<HttpResponse>
}

export interface StorageApi {
  get<T = unknown>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  remove(key: string): Promise<void>
}

export interface PetApi {
  command(label: string, options: CommandOptions): void
  ui: UiApi
  http: HttpApi
  storage: StorageApi
}

export interface PluginDefinition {
  setup(pet: PetApi): void | Promise<void>
  panels?: Record<string, PanelComponent>
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition
}
