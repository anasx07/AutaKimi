package com.codixy.autakimi

import android.content.ComponentName
import android.content.pm.PackageManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AppIconModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private val ICON_ALIAS_MAP = mapOf(
            "crimson" to "com.codixy.autakimi.MainActivityCrimson",
            "midnight" to "com.codixy.autakimi.MainActivityMidnight",
            "indigo" to "com.codixy.autakimi.MainActivityIndigo",
            "cobalt" to "com.codixy.autakimi.MainActivityCobalt",
            "crimson-dark" to "com.codixy.autakimi.MainActivityCrimsonDark",
            "midnight-dark" to "com.codixy.autakimi.MainActivityMidnightDark",
            "indigo-dark" to "com.codixy.autakimi.MainActivityIndigoDark",
            "cobalt-dark" to "com.codixy.autakimi.MainActivityCobaltDark"
        )
        private const val DEFAULT_ICON_ID = "crimson"
    }

    override fun getName(): String = "AppIconModule"

    @ReactMethod
    fun getActiveIcon(promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val pkg = reactContext.packageName
            for ((iconId, className) in ICON_ALIAS_MAP) {
                val component = ComponentName(pkg, className)
                val state = pm.getComponentEnabledSetting(component)
                if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                    promise.resolve(iconId)
                    return
                }
                if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && iconId == DEFAULT_ICON_ID) {
                    promise.resolve(iconId)
                    return
                }
            }
            promise.resolve(DEFAULT_ICON_ID)
        } catch (e: Exception) {
            promise.reject("APP_ICON_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setIcon(iconId: String, promise: Promise) {
        try {
            val targetClass = ICON_ALIAS_MAP[iconId]
            if (targetClass == null) {
                promise.reject("INVALID_ICON", "Unsupported app icon id: $iconId")
                return
            }

            val pm = reactContext.packageManager
            val pkg = reactContext.packageName

            // Enable target alias first so Android never observes zero active LAUNCHER aliases.
            val targetComponent = ComponentName(pkg, targetClass)
            if (pm.getComponentEnabledSetting(targetComponent) != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                pm.setComponentEnabledSetting(
                    targetComponent,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
                )
            }

            for ((id, className) in ICON_ALIAS_MAP) {
                if (id == iconId) continue
                val other = ComponentName(pkg, className)
                val currentState = pm.getComponentEnabledSetting(other)
                if (currentState != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                        other,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    )
                }
            }

            promise.resolve(iconId)
        } catch (e: Exception) {
            promise.reject("APP_ICON_ERROR", e.message, e)
        }
    }
}
