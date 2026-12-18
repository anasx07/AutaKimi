package ma.autakimi.core

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import uniffi.autakimi_uniffi.compareVersions as rustCompareVersions
import uniffi.autakimi_uniffi.computeChallengeHmac as rustComputeChallengeHmac
import uniffi.autakimi_uniffi.isPrivateOrLoopbackHost as rustIsPrivateOrLoopbackHost
import uniffi.autakimi_uniffi.listCbzPages as rustListCbzPages
import uniffi.autakimi_uniffi.verifyChallengeHmac as rustVerifyChallengeHmac

class AutaKimiCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AutaKimiCore")

    Function("isPrivateOrLoopbackHost") { hostname: String ->
      rustIsPrivateOrLoopbackHost(hostname)
    }

    Function("compareVersions") { v1: String, v2: String ->
      rustCompareVersions(v1, v2).toInt()
    }

    Function("computeChallengeHmac") { secret: String, challenge: String ->
      rustComputeChallengeHmac(secret, challenge)
    }

    Function("verifyChallengeHmac") { secret: String, challenge: String, responseHex: String ->
      rustVerifyChallengeHmac(secret, challenge, responseHex)
    }

    Function("listCbzPages") { archivePath: String ->
      rustListCbzPages(archivePath)
    }
  }
}
