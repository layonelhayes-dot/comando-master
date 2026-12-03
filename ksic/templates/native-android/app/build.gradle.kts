plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val generatedAppId = providers.gradleProperty("applicationId").orElse("com.ksi.generated").get()
val generatedAppName = providers.gradleProperty("appName").orElse("KSI Native App").get()

android {
    namespace = "com.ksi.generated"
    compileSdk = 35

    defaultConfig {
        applicationId = generatedAppId
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        resValue("string", "app_name", generatedAppName)
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
