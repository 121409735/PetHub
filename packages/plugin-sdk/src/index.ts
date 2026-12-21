export interface CommandOptions {
  icon?: string
  run: () => void | Promise<void>
}

export interface PetApi {
  command(label: string, options: CommandOptions): void
}

export interface PluginDefinition {
  setup(pet: PetApi): void | Promise<void>
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition
}
