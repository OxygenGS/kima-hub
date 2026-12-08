plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "io.github.oxygengs.kimahub.player"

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
        minSdk = 26
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

// The tests against a real server (RealServerPlaybackTest) run only when one is named, and then every time:
//   ./gradlew :player:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
tasks.withType<Test>().configureEach {
    val testServer = providers.gradleProperty("kimaTestServer").orElse(providers.environmentVariable("KIMA_TEST_SERVER")).orNull
    if (!testServer.isNullOrBlank()) {
        systemProperty("kima.test.server", testServer)
        outputs.upToDateWhen { false }
    }
}

dependencies {
    implementation(project(":core"))
    implementation(libs.androidx.core)
    api(libs.media3.common)
    api(libs.media3.session)
    implementation(libs.media3.exoplayer)
    implementation(libs.media3.datasource.okhttp)
    implementation(libs.kotlinx.coroutines.guava)
    implementation(libs.androidx.datastore)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testImplementation(testFixtures(project(":core")))
    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.media3.test.utils)
    testImplementation(libs.media3.test.utils.robolectric)
    // The offline store as the app puts it together, for the tests that play from the device.
    testImplementation(libs.room.runtime)
}
