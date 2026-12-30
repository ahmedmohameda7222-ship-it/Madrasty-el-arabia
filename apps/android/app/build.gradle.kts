import java.net.URI
import java.security.KeyFactory
import java.security.interfaces.RSAPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

fun httpsOrigin(value: String): String {
    if (value.isBlank()) return ""
    val uri = URI.create(value)
    require(uri.scheme == "https" && uri.host != null && uri.userInfo == null &&
        uri.rawQuery == null && uri.rawFragment == null && uri.path.orEmpty() in listOf("", "/"))
    return value.trimEnd('/')
}
val schoolApiOrigin = httpsOrigin(providers.gradleProperty("madrasty.apiOrigin").orElse("https://localhost").get())
val schoolPackage = providers.gradleProperty("madrasty.applicationId")
val schoolVersionCode = providers.gradleProperty("madrasty.versionCode").map(String::toInt).orElse(1)
val schoolVersionName = providers.gradleProperty("madrasty.versionName").orElse("0.1.0")
val signingInputs = listOf("MADRASTY_ANDROID_KEYSTORE","MADRASTY_ANDROID_STORE_PASSWORD",
    "MADRASTY_ANDROID_KEY_ALIAS","MADRASTY_ANDROID_KEY_PASSWORD").map { providers.environmentVariable(it).orNull }
val requireSchoolSignature = providers.gradleProperty("madrasty.requireReleaseSignature").orNull == "true"

val updatePublicKey = providers.gradleProperty("madrasty.updatePublicKeyBase64").orElse("").get().trim()
val updateArtifactOrigin = httpsOrigin(providers.gradleProperty("madrasty.updateArtifactOrigin").orElse("").get())
val requireAutoUpdate = providers.gradleProperty("madrasty.requireAutoUpdate").orNull == "true"
require(updatePublicKey.isNotEmpty() == updateArtifactOrigin.isNotEmpty()) { "Provide both update trust settings or neither." }
if (requireAutoUpdate) require(updatePublicKey.isNotEmpty()) { "Bind the owner's Android update trust anchor and artifact HTTPS origin." }
if (updatePublicKey.isNotEmpty()) {
    val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(updatePublicKey))) as RSAPublicKey
    require(key.modulus.bitLength() >= 2048 && URI.create(schoolApiOrigin).host != "localhost")
    require(Base64.getEncoder().encodeToString(key.encoded) == updatePublicKey)
}


if (requireSchoolSignature) {
    require(signingInputs.all { !it.isNullOrBlank() }) { "School release signing inputs are incomplete." }
    require(schoolPackage.isPresent && URI.create(schoolApiOrigin).host != "localhost") {
        "Bind the permanent school package ID and HTTPS origin before signing."
    }
}

// The native QA app is a separate, unsigned debug-only package. Its generated
// certificate is trusted only for the loopback host and never enters a release.
val nativeQaDir = providers.gradleProperty("madrasty.nativeQaDir").orNull?.let { supplied ->
    require(System.getenv("GITHUB_ACTIONS") == "true" &&
        System.getenv("RUNNER_ENVIRONMENT") == "github-hosted" && System.getenv("RUNNER_OS") == "Linux")
    require(schoolApiOrigin == "https://127.0.0.1:4301" &&
        schoolPackage.orNull == "de.madrasty.app.nativeqa" && !requireSchoolSignature)
    val temporary = file(requireNotNull(System.getenv("RUNNER_TEMP"))).canonicalFile
    val root = file(supplied).canonicalFile
    require(root != temporary && root.toPath().startsWith(temporary.toPath()))
    require(root.resolve("AndroidManifest.xml").isFile &&
        root.resolve("res/raw/qa_loopback_ca.pem").isFile &&
        root.resolve("res/xml/qa_network_security.xml").isFile &&
        root.resolve("assets/native-fixture.json").isFile)
    root
}


// Test-only overlay: same production updater with a disposable package, TLS CA
// and generated signing key. Never available for a school release.
val updateQaDir = providers.gradleProperty("madrasty.updateQaDir").orNull?.let { supplied ->
    require(System.getenv("GITHUB_ACTIONS") == "true" &&
        System.getenv("RUNNER_ENVIRONMENT") == "github-hosted" && System.getenv("RUNNER_OS") == "Linux")
    require(nativeQaDir == null && schoolApiOrigin == "https://127.0.0.1:4301" &&
        schoolPackage.orNull == "de.madrasty.app.updateqa" && !requireSchoolSignature && requireAutoUpdate)
    val temporary = file(requireNotNull(System.getenv("RUNNER_TEMP"))).canonicalFile
    val root = file(supplied).canonicalFile
    require(root != temporary && root.toPath().startsWith(temporary.toPath()))
    require(root.resolve("AndroidManifest.xml").isFile &&
        root.resolve("res/raw/update_qa_ca.pem").isFile &&
        root.resolve("res/xml/update_qa_network_security.xml").isFile)
    root
}

android {
    namespace = "de.madrasty.app"
    compileSdk = 37

    defaultConfig {
        applicationId = schoolPackage.orElse("de.madrasty.app.prelaunch").get()
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        minSdk = 26
        targetSdk = 37
        versionCode = schoolVersionCode.get()
        versionName = schoolVersionName.get()
        buildConfigField("String", "API_ORIGIN", "\"$schoolApiOrigin\"")
        buildConfigField("String", "UPDATE_PUBLIC_KEY", "\"$updatePublicKey\"")
        buildConfigField("String", "UPDATE_ARTIFACT_ORIGIN", "\"$updateArtifactOrigin\"")
        manifestPlaceholders["appLinkHost"] = URI.create(schoolApiOrigin).host
    }

    if (requireSchoolSignature) {
        val schoolRelease = signingConfigs.create("schoolRelease") {
            storeFile = file(requireNotNull(signingInputs[0]))
            storePassword = signingInputs[1]
            keyAlias = signingInputs[2]
            keyPassword = signingInputs[3]
        }
        buildTypes.named("release") { signingConfig = schoolRelease }
    }

    if (nativeQaDir != null) {
        sourceSets.named("debug") {
            manifest.srcFile(nativeQaDir.resolve("AndroidManifest.xml"))
            res.srcDir(nativeQaDir.resolve("res"))
        }
        sourceSets.named("androidTest") {
            kotlin.directories += "src/nativeQaAndroidTest/java"
            assets.srcDir(nativeQaDir.resolve("assets"))
        }
    }

    if (updateQaDir != null) {
        sourceSets.named("debug") {
            manifest.srcFile(updateQaDir.resolve("AndroidManifest.xml"))
            res.srcDir(updateQaDir.resolve("res"))
        }
        sourceSets.named("androidTest") {
            kotlin.directories += "src/updateQaAndroidTest/java"
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

androidComponents {
    beforeVariants(selector().withBuildType("release")) { variant ->
        if (nativeQaDir != null || updateQaDir != null) variant.enable = false
    }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.material3)
    implementation(libs.okhttp)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test:runner:1.7.0")
    // Real keyboard dismissal/system Back in the isolated authenticated audit.
    if (nativeQaDir != null) androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
