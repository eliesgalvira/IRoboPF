/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base de un espejo de originales del BOE (`<base>/sha256/<huella>`). */
  readonly VITE_BOE_ARCHIVO_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
