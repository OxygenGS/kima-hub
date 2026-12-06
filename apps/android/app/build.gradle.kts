plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "io.github.oxygengs.kimahub"

    lint {
        // A warning is looked at when it appears, not when there are fifty. What is ignored on purpose is in lint.xml.
        warningsAsErrors = true
        abortOnError = true
    }
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "io.github.oxygengs.kimahub"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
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
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

// The connect flow is tested against the same example answers the server's own tests write.
val contractFixtures = rootProject.file("../shared/contract/fixtures")
tasks.withType<Test>().configureEach {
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
    debugImplementation(libs.compose.ui.test.manifest)
}
