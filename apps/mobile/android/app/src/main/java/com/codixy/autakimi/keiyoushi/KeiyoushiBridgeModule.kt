package com.codixy.autakimi.keiyoushi

import com.facebook.react.bridge.*

class KeiyoushiBridgeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "KeiyoushiBridge"
    }

    @ReactMethod
    fun loadKeiyoushiApk(apkUrl: String, className: String, pkg: String, promise: Promise) {
        promise.reject(
            "DISABLED_FOR_SECURITY",
            "Dynamic APK/DEX loading is disabled until signature verification is implemented."
        )
    }

    @ReactMethod
    fun executeSource(pkg: String, method: String, paramsJson: String, promise: Promise) {
        promise.reject(
            "DISABLED_FOR_SECURITY",
            "Dynamic APK/DEX execution is disabled."
        )
    }
}
