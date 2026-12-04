plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val generatedAppId = providers.gradleProperty("applicationId").orElse("com.ksi.generated").get()
val generatedAppName = providers.gradleProperty("appName").orElse("KSI Native App").get()
val generatedScreenTitle = providers.gradleProperty("screenTitle").orElse("Bem-vindo").get()
val generatedWelcomeMessage = providers.gradleProperty("welcomeMessage").orElse("Criado com KSIC").get()
val generatedSecondScreenTitle = providers.gradleProperty("secondScreenTitle").orElse("Mais recursos").get()
val generatedSecondScreenMessage = providers.gradleProperty("secondScreenMessage").orElse("Esta é a segunda tela nativa do seu aplicativo.").get()
val generatedActionButtonLabel = providers.gradleProperty("actionButtonLabel").orElse("TESTAR AÇÃO NATIVA").get()
val generatedAccentColor = providers.gradleProperty("accentColor").orElse("#00FF66").get()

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
        resValue("string", "screen_title", generatedScreenTitle)
        resValue("string", "welcome_message", generatedWelcomeMessage)
        resValue("string", "second_screen_title", generatedSecondScreenTitle)
        resValue("string", "second_screen_message", generatedSecondScreenMessage)
        resValue("string", "action_button_label", generatedActionButtonLabel)
        resValue("string", "accent_color", generatedAccentColor)
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
