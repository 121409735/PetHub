import type { PetHostApi, PetPanelApi } from '../../shared/ipc'

declare global {
  interface Window {
    petHost: PetHostApi
    petPanel: PetPanelApi
  }
}

export {}
