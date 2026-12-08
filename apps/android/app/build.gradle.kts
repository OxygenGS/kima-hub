import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

// The version of a release comes from its tag (the release workflow passes it); a local build is the
// version that is being worked on.
val appVersionName = providers.gradleProperty("kimaVersionName").orNull?.takeIf { it.isNotBlank() } ?: "0.3.0-beta.1"
val appVersionCode = Regex("""^(\d+)\.(\d+)\.(\d+)""").find(appVersionName)?.destructured
    ?.let { (major, minor, patch) -> major.toInt() * 1_000_000 + minor.toInt() * 1_000 + patch.toInt() }
    ?: error("The app version must begin with three numbers, as in 1.2.3: $appVersionName")

// Which build this is, shown next to the version and in the playback diagnosis: the commit it was made
// from, so that two builds of one version can be told apart.
val buildStamp = providers.gradleProperty("kimaBuildStamp").orNull?.takeIf { it.isNotBlank() }
    ?: runCatching {
        providers.exec {
            commandLine("git", "rev-parse", "--short=9", "HEAD")
            isIgnoreExitValue = true
        }.standardOutput.asText.get().trim()
    }.getOrNull()?.takeIf { Regex("[0-9a-f]{7,40}").matches(it) }
    ?: "local"

// The key that signs releases is never in the repository. Its place and passwords are read from
// keystore.properties (ignored by git; see README.md), written by hand or by the release workflow.
val signingProperties = rootProject.file("keystore.properties").takeIf { it.isFile }
    ?.let { file -> Properties().apply { file.inputStream().use { load(it) } } }

android {
    namespace = "io.github.oxygengs.kimahub"

    lint {
        // A warning is looked at when it appears, not when there are fifty. What is ignored on purpose is in lint.xml.
        warningsAsErrors = true
        abortOnError = true
        lintConfig = rootProject.file("lint.xml")
    }
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "io.github.oxygengs.kimahub"
        minSdk = 26
        targetSdk = 37
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "BUILD_STAMP", "\"$buildStamp\"")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    signingConfigs {
        if (signingProperties != null) {
            create("release") {
                storeFile = rootProject.file(signingProperties.getProperty("storeFile"))
                storePassword = signingProperties.getProperty("storePassword")
                keyAlias = signingProperties.getProperty("keyAlias")
                keyPassword = signingProperties.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        release {
            // Without the key the release is built unsigned: good for checking that it builds, not for installing.
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
    bundle {
        // The language can be chosen inside the app, so every language is in every install.
        language { enableSplit = false }
    }
}

// The connect flow is tested against the same example answers the server's own tests write.
val contractFixtures = rootProject.file("../shared/contract/fixtures")
tasks.withType<Test>().configureEach {
    // One process per test class. These tests share what a process has one of (Dispatchers.Main, the
    // picture loader, Robolectric's Android), and work one class leaves behind must not reach the next.
    forkEvery = 1
    inputs.dir(contractFixtures).withPathSensitivity(PathSensitivity.RELATIVE)
    systemProperty("kima.contract.fixtures", contractFixtures.path)
    // The screen tests also save a picture of each screen, to look at without a device. They are a
    // record, not a comparison: fonts are drawn a little differently from one machine to the next.
    systemProperty("roborazzi.test.record", "true")
    systemProperty("kima.screenshots", layout.buildDirectory.dir("outputs/screenshots").get().asFile.path)
}

dependencies {
    implementation(project(":core"))
    implementation(project(":player"))

    implementation(libs.androidx.core)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    // Downloads and what waits to be sent go on while the app is closed.
    implementation(libs.androidx.work)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    debugImplementation(libs.compose.ui.tooling)

    implementation(libs.paging.compose)
    implementation(libs.coil.compose)
    implementation(libs.coil.okhttp)
    implementation(libs.zxing.core)
    implementation(libs.camerax.camera2)
    implementation(libs.camerax.lifecycle)
    implementation(libs.camerax.view)

    implementation(libs.hilt.android)
    implementation(libs.hilt.navigation.compose)
    ksp(libs.hilt.compiler)

    testImplementation(testFixtures(project(":core")))
    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.androidx.test.core)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.room.runtime)
    testImplementation(libs.paging.runtime)
    testImplementation(libs.androidx.datastore)
    testImplementation(libs.androidx.work.testing)
    // The whole app, put together as on a device, with only the Keystore stood in for.
    testImplementation(libs.hilt.testing)
    kspTest(libs.hilt.compiler)
    debugImplementation(libs.compose.ui.test.manifest)

    // On a device or emulator: the Keystore and the playback service, which a JVM cannot stand in for.
    androidTestImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.core)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.kotlinx.coroutines.test)
    androidTestImplementation(libs.okhttp.mockwebserver)
    androidTestImplementation(libs.media3.session)
    // The app's own screens, tapped as a person taps them.
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.kotlinx.serialization.json)
}
