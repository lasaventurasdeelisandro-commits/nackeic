# Reglas ProGuard / R8 para NAKEIC Android
-keepattributes Signature,InnerClasses,EnclosingMethod
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations

# Retrofit & Gson
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}
-keep,allowobfuscation,allowshrinking class com.nakeic.app.domain.model.** { *; }
-keep,allowobfuscation,allowshrinking class com.nakeic.app.data.network.** { *; }
