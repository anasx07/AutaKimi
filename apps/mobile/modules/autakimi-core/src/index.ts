import { requireOptionalNativeModule } from 'expo-modules-core'

export interface AutaKimiCoreNativeInterface {
  isPrivateOrLoopbackHost(hostname: string): boolean
  compareVersions(v1: string, v2: string): number
  computeChallengeHmac(secret: string, challenge: string): string
  verifyChallengeHmac(secret: string, challenge: string, responseHex: string): boolean
  listCbzPages(archivePath: string): string[]
}

const nativeCore = requireOptionalNativeModule<AutaKimiCoreNativeInterface>('AutaKimiCore')

/**
 * Returns `true` when the compiled Rust `autakimi-uniffi` native library is
 * linked into the current Android/iOS build.
 */
export function isRustCoreAvailable(): boolean {
  return nativeCore != null
}

export function getRustCore(): AutaKimiCoreNativeInterface | null {
  return nativeCore
}
