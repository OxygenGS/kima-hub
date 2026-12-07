plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.hilt) apply false
}

// A test that fails says why in the build's own output: the reports are not always at hand where the
// build ran.
subprojects {
    tasks.withType<Test>().configureEach {
        testLogging {
            events(org.gradle.api.tasks.testing.logging.TestLogEvent.FAILED)
            exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
            showCauses = true
            showStackTraces = true
        }
    }
}

// The tests against a real server share that server's test accounts: they count the account's devices
// and change its saved queue. So only one module's tests talk to it at a time, however the build is
// started.
abstract class OneAtATime : BuildService<BuildServiceParameters.None>

val realServer = gradle.sharedServices.registerIfAbsent("kimaTestServer", OneAtATime::class) { maxParallelUsages = 1 }
val realServerNamed = !providers.gradleProperty("kimaTestServer").orElse(providers.environmentVariable("KIMA_TEST_SERVER")).orNull.isNullOrBlank()
subprojects {
    tasks.withType<Test>().configureEach {
        if (realServerNamed) usesService(realServer)
    }
}
