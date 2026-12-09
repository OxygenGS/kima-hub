plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "io.github.oxygengs.kimahub.core"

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
        consumerProguardFiles("consumer-rules.pro")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
    // The stand-in server and the reader of the contract examples, shared with the other modules' tests.
    testFixtures {
        enable = true
    }
}

// The layout of the offline database is written down per version (core/schemas), so that a later change
// can be converted and the conversion tested. The library cache is not: it simply starts empty.
ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

// The Android models are held to the same example answers the server's own tests write.
val contractFixtures = rootProject.file("../shared/contract/fixtures")
tasks.withType<Test>().configureEach {
    inputs.dir(contractFixtures).withPathSensitivity(PathSensitivity.RELATIVE)
    systemProperty("kima.contract.fixtures", contractFixtures.path)
    // The offline database is opened in its earlier versions, as the exported schemas describe them.
    inputs.dir("$projectDir/schemas").withPathSensitivity(PathSensitivity.RELATIVE)
    systemProperty("kima.offline.schemas", "$projectDir/schemas")
    // The tests against a real server (RealServerTest) run only when one is named, and then every time:
    //   ./gradlew :core:testDebugUnitTest -PkimaTestServer=http://127.0.0.1:3140
    val testServer = providers.gradleProperty("kimaTestServer").orElse(providers.environmentVariable("KIMA_TEST_SERVER")).orNull
    if (!testServer.isNullOrBlank()) {
        systemProperty("kima.test.server", testServer)
        outputs.upToDateWhen { false }
    }
}

dependencies {
    implementation(libs.androidx.core)
    // Only for the generated colours and sizes (KimaTokens): values, no screens, so no Compose compiler here.
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)

    api(libs.okhttp)
    implementation(libs.retrofit)
    implementation(libs.retrofit.serialization)
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.android)

    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    implementation(libs.room.paging)
    ksp(libs.room.compiler)
    api(libs.paging.runtime)
    implementation(libs.androidx.datastore)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testFixturesApi(libs.okhttp.mockwebserver)
    testFixturesApi(libs.okhttp.tls)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.turbine)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.okhttp.tls)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.paging.testing)
}
