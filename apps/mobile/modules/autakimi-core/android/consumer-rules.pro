# Keep UniFFI / JNA classes intact during R8/ProGuard minification.
-keep class com.sun.jna.** { *; }
-keep class * implements com.sun.jna.** { *; }
-keep class uniffi.autakimi_uniffi.** { *; }
-keep class ma.autakimi.core.** { *; }
