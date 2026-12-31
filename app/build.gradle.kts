import com.sun.management.OperatingSystemMXBean
import java.lang.management.ManagementFactory

plugins {
    id("com.android.application")
}

val nativeDashboardOnly = providers.gradleProperty("nativeDashboardOnly").isPresent
val nativeCarCandidate = nativeDashboardOnly && providers.gradleProperty("nativeCarCandidate").isPresent

android {
    namespace = "app.mg4dash"
    // GeckoView brings androidx.core 1.17, which asks for 36
    compileSdk { version = release(36) { minorApiLevel = 1 } }

    defaultConfig {
        applicationId = "app.mg4dash"
        minSdk = 28
        // Targets Android 9 like the rest of the system: no background restrictions
        // or runtime permissions to handle for an app with the system uid.
        targetSdk = 28
        versionCode = 382
        versionName = "1.9.3-beta12"
        // A build made outside GitHub's runners is told apart: 1.9.0-dev, which the updater places just below
        // 1.9.0, so that 1.9.0 itself and every later version are still offered to it (docs/RELEASE.md)
        if (System.getenv("CI") == null) versionNameSuffix = "-dev"
        // Safety net trials only (never published): -PcrashTest=once|always builds a MG4Dash whose code "does not load"
        // at start (once: until MG4Dash Rescue has recompiled this install; always: every time); native: a native crash
        // at each start; freezestart: home's main thread blocked before its first frame (freezeboot: only within 5 min of boot); freeze: blocked a minute after
        // it (#193). Empty otherwise.
        buildConfigField("String", "CRASH_TEST", "\"${project.findProperty("crashTest") ?: ""}\"")
        buildConfigField("boolean", "NATIVE_APPS_PILOT", "false")
    }

    flavorDimensions += "target"
    productFlavors {
        // Car: system uid (src/car/AndroidManifest.xml), real carapi data.
        create("car") {
            dimension = "target"
            buildConfigField("boolean", "MOCK", "false")
            // The head units are 64-bit (Android 9, arm64): Conscrypt's native library for that one only (+2 MB, not +8)
            ndk { abiFilters += "arm64-v8a" }
        }
        // Emulator: same app without the system uid, simulated data.
        create("emulator") {
            dimension = "target"
            applicationIdSuffix = ".emu"
            // Debug key on its release build too, so the shrunk APK installs in an emulator (scripts/r8_smoke.sh)
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("boolean", "MOCK", "true")
        }
    }

    buildTypes {
        debug {
            buildConfigField("boolean", "NATIVE_APPS_PILOT", project.hasProperty("nativeAppsPilot").toString())
        }
        release {
            // R8 (24/11): shrinks the libraries and optimises, keeps every name (app/proguard-rules.pro)
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    // Only the app's own languages kept from the libraries' resources (09/12, size pass): the others would show a
    // library's few strings in a language the rest of MG4Dash does not speak
    androidResources {
        // Served from the package in parts (design/DesignServer.kt)
        noCompress += listOf("mp4", "webp")
        localeFilters += listOf("en", "cs", "de", "es", "fr", "it", "nl", "tr", "el")
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    // The design's page and its rendered clips, packed as they are (packDesign below)
    sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/design").get().asFile)
    sourceSets.getByName("main").kotlin.srcDir(if (nativeDashboardOnly) "src/nativeDashboard/kotlin" else "src/geckoDashboard/kotlin")
    sourceSets.getByName("testEmulator").kotlin.srcDir(if (nativeDashboardOnly) "src/testNativeDashboard/kotlin" else "src/testGeckoDashboard/kotlin")

    packaging { jniLibs { useLegacyPackaging = true } }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        // The screenshot renders build many home screens: more than the default 512 MB
        unitTests.all {
            it.maxHeapSize = "2g"
            // The embedded APKs' versions are checked (EmbeddedApksTest): a new one reruns the tests
            it.inputs.dir("src/car/assets")
            // The suite keeps memory from test to test: 2 GB filled up at 80 classes on CI (OOM in Robolectric)
            it.forkEvery = 35L
            // Several classes at once: half the cores, as far as the free memory allows (about 1.5 GB each)
            val os = ManagementFactory.getOperatingSystemMXBean() as OperatingSystemMXBean
            it.maxParallelForks = minOf(os.availableProcessors / 2, (os.freeMemorySize / 1_500_000_000L).toInt()).coerceAtLeast(1)
            // The pictures the checks also save (Pictures.kt)
            it.systemProperty("mg4dash.pictures", (project.hasProperty("pictures") || project.hasProperty("allTests")).toString())
            // No test asks a real site (the lyrics of a test song…): a proxy that is not there; Robolectric's own downloads pass
            for (k in listOf("http", "https")) { it.systemProperty("$k.proxyHost", "127.0.0.1"); it.systemProperty("$k.proxyPort", "9") }
            it.systemProperty("http.nonProxyHosts", "localhost|127.*|[::1]|*.maven.org|*.sonatype.org|maven.google.com")
            // Screens rendered to images (category Screenshot): apart, slow (-Pscreenshots: them only; -PallTests: everything)
            it.useJUnit {
                when {
                    project.hasProperty("screenshots") -> includeCategories("app.mg4dash.Screenshot")
                    !project.hasProperty("allTests") -> excludeCategories("app.mg4dash.Screenshot")
                }
            }
        }
    }

    lint {
        disable += setOf("ExpiredTargetSdkVersion", "OldTargetApi", "ProtectedPermissions", "QueryAllPackagesPermission")
        abortOnError = false
    }
}

androidComponents.beforeVariants { variant ->
    val emulatorDebug = variant.buildType == "debug" && ("target" to "emulator") in variant.productFlavors
    val carRelease = nativeCarCandidate && variant.buildType == "release" && ("target" to "car") in variant.productFlavors
    if (nativeDashboardOnly && !emulatorDebug && !carRelease) {
        variant.enable = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("org.osmdroid:osmdroid-android:6.1.20")
    implementation("com.google.zxing:core:3.5.4")
    // The browser engine that draws design/ as the home screen (design/DesignHome.kt). 144 is the last one checked that
    // builds with compileSdk 34; one architecture each: the head unit's, and the emulator's
    if (!nativeDashboardOnly) {
        "carImplementation"("org.mozilla.geckoview:geckoview-arm64-v8a:144.0.20251027123126")
        "emulatorImplementation"("org.mozilla.geckoview:geckoview-x86_64:144.0.20251027123126")
    }
    // TLS 1.3 for the speed camera alerter's OpenStreetMap downloads: overpass-api.de no longer accepts TLS 1.2,
    // the newest Android 9 has (radar/Overpass.kt)
    implementation("org.conscrypt:conscrypt-android:2.10.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.test:core:1.6.1")
    // Property-based tests (audit phase 2), called from the JUnit 4 tests
    testImplementation("io.kotest:kotest-property:6.2.6")
}

// No embedded ART profile (assets/dexopt): on the car, the "speed-profile" compilation
// done at install sometimes produced unusable code (ClassNotFoundException at startup).
configurations.all { exclude(group = "androidx.profileinstaller", module = "profileinstaller") }
tasks.configureEach {
    if (name.contains("ArtProfile", ignoreCase = true)) enabled = false
}

/**
 * design/ is the source of the home screen: the same files the browser preview serves, without the renderer. The clips
 * are rendered locally and not in git; a build without them keeps MG4Dash's own home (DesignHome.packed).
 */
val carDesignMedia = layout.buildDirectory.dir("generated/car-design-media")
val pixelDesignMedia = layout.buildDirectory.dir("generated/car-pixel-media")
/** Both looks have their own clips: half-size videos, and the pixel strips beside them in media/pixel. */
fun encoding(name: String, script: String, output: Provider<Directory>) = tasks.register<Exec>(name) {
    val source = rootProject.file("design/media")
    val clips = fileTree(source) { include("*.mp4", "*.webp") }
    val encoder = rootProject.file("design/$script")
    inputs.files(clips).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(encoder)
    inputs.file(rootProject.file("design/pixel/spec.js"))
    outputs.dir(output)
    onlyIf { !clips.isEmpty }
    // Nothing of an earlier encoding may stay behind in the package
    doFirst { output.get().asFile.deleteRecursively() }
    commandLine("node", encoder.absolutePath, source.absolutePath, output.get().asFile.absolutePath)
}
val encodeDesignMedia = encoding("encodeDesignMedia", "encode-car-media.mjs", carDesignMedia)
val encodePixelMedia = encoding("encodePixelMedia", "encode-car-pixel.mjs", pixelDesignMedia)
val packDesign by tasks.registering(Sync::class) {
    val design = rootProject.file("design")
    dependsOn(encodeDesignMedia, encodePixelMedia)
    into(layout.buildDirectory.dir("generated/design/design"))
    from(design) {
        if (!nativeDashboardOnly) {
            include("index.html", "app.js", "car.js", "player.js", "player-video.js", "player-pixel.js", "skin.js", "motion.js", "sound.js", "clips.js", "ride.js", "style.css", "fonts.css", "pixel.css", "pixel.ttf", "pixel/spec.js", "pixel/icons.js")
        }
        include("media/anchors.json", "pixel.ttf")
    }
    from(carDesignMedia) {
        into("media")
    }
    from(pixelDesignMedia) {
        into("media/pixel")
        exclude("**/*.ppm")
    }
    if (!nativeDashboardOnly) {
        val fonts = Regex("url\\((node_modules/[^)]+)\\)").findAll(design.resolve("fonts.css").readText()).map { it.groupValues[1] }.toList()
        val words = Regex("'([a-z0-9-]+)'").findAll(design.resolve("app.js").readText()).map { it.groupValues[1] }.toSet()
        from(design) { include(fonts); include(words.map { "node_modules/lucide-static/icons/$it.svg" }) }
    }
}
tasks.configureEach { if (name.startsWith("merge") && name.endsWith("Assets") || name.contains("Lint") || name.startsWith("lint")) dependsOn(packDesign) }

apply(from = rootProject.file("gradle/robolectric-offline.gradle.kts"))

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}
