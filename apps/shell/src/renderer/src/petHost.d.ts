import type { PetHostApi } from '../../shared/ipc'

declare global {
  interface Window {
    petHost: PetHostApi
  }
}

export {}
