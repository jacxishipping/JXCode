/** Gradle (Kotlin DSL) + manifest + resources for the exported Android app. Versions pinned to a known-good set. */
export const VERSIONS = { agp: "8.7.3", kotlin: "2.0.21", composeBom: "2024.12.01", activity: "1.9.3", lifecycle: "2.8.7", browser: "1.8.0", coil: "2.7.0", quickjs: "3.2.3", razorpay: "1.6.41", gradle: "8.10.2", compileSdk: 35, minSdk: 26 };

export function gradleFiles(o: { app: string; pkg: string; scheme: string; label: string; primary: string; background: string; razorpay?: boolean; navIcons?: boolean; maps?: boolean; push?: boolean; ident?: { version: string; build: number; iconBg: string; splashBg: string; splashDark?: string; hasIcon: boolean; hasSplash: boolean }; device?: { permissions: string[]; application: string; files: Record<string, string> } }): Record<string, string> {
  const v = VERSIONS;
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "\\'");
  return {
    "settings.gradle.kts": `pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "${o.app}"
include(":app")
`,
    "build.gradle.kts": `plugins {
    id("com.android.application") version "${v.agp}" apply false
    id("org.jetbrains.kotlin.android") version "${v.kotlin}" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "${v.kotlin}" apply false${o.push ? `\n    id("com.google.gms.google-services") version "4.4.2" apply false` : ""}
}
`,
    "gradle.properties": `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
    "gradle/wrapper/gradle-wrapper.properties": `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-${v.gradle}-bin.zip
networkTimeout=10000
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`,
    "app/build.gradle.kts": `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}${o.push ? `
// Push: Firebase reads app/google-services.json (Wren adds it when Firebase is connected).
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")` : ""}

android {
    namespace = "${o.pkg}"
    compileSdk = ${v.compileSdk}
    defaultConfig {
        applicationId = "${o.pkg}"
        minSdk = ${v.minSdk}
        targetSdk = ${v.compileSdk}
        versionCode = ${o.ident?.build ?? 1}
        versionName = "${o.ident?.version ?? "1.0"}"
    }
    // Store builds: keystore.properties (storeFile, storePassword, keyAlias, keyPassword) signs release builds.
    // It stays out of git; the GitHub workflow writes it from secrets. Without it, release builds are unsigned.
    val keys = rootProject.file("keystore.properties")
    signingConfigs {
        create("release") {
            if (keys.exists()) {
                val k = java.util.Properties().apply { keys.inputStream().use { load(it) } }
                storeFile = rootProject.file(k.getProperty("storeFile"))
                storePassword = k.getProperty("storePassword")
                keyAlias = k.getProperty("keyAlias")
                keyPassword = k.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        release {
            if (keys.exists()) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
        // FlowRow, pagers and bottom sheets are still marked experimental in Compose.
        freeCompilerArgs += listOf(
            "-opt-in=androidx.compose.foundation.layout.ExperimentalLayoutApi",
            "-opt-in=androidx.compose.foundation.ExperimentalFoundationApi",
            "-opt-in=androidx.compose.material3.ExperimentalMaterial3Api",
            "-opt-in=androidx.compose.animation.ExperimentalAnimationApi",
        )
    }
    buildFeatures { compose = true }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:${v.composeBom}")
    implementation(bom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")${o.navIcons ? `
    // Tab bar + side menu icons (R8 keeps only the ones the app uses).
    implementation("androidx.compose.material:material-icons-extended")` : ""}
    implementation("androidx.compose.material:material-icons-core")${o.maps ? `
    // Maps: OpenStreetMap tiles, no Google key.
    implementation("org.osmdroid:osmdroid-android:6.1.20")` : ""}
    implementation("androidx.compose.animation:animation")
    implementation("androidx.activity:activity-compose:${v.activity}")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:${v.lifecycle}")
    implementation("androidx.browser:browser:${v.browser}")
    implementation("io.coil-kt:coil-compose:${v.coil}")
    // Wren's logic engine runs in QuickJS (small, fast, no WebView needed).
    implementation("wang.harlon.quickjs:wrapper-android:${v.quickjs}")${o.razorpay ? `
    // Razorpay's native checkout sheet (the website's server checks every payment).
    implementation("com.razorpay:checkout:${v.razorpay}")` : ""}${o.push ? `
    // Push: Firebase Cloud Messaging (the token + delivery).
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")` : ""}
    debugImplementation("androidx.compose.ui:ui-tooling")
}
`,
    "app/proguard-rules.pro": `# Keep the QuickJS bridge (called from native code).
-keep class com.whl.quickjs.** { *; }
${o.razorpay ? `# Razorpay (per Razorpay's integration guide).
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepattributes JavascriptInterface
-keepattributes *Annotation*
-dontwarn com.razorpay.**
-keep class com.razorpay.** {*;}
-optimizations !method/inlining/
-keepclasseswithmembers class * { public void onPayment*(...); }
` : ""}`,
    "app/src/main/AndroidManifest.xml": `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />${[...new Set([...(o.device?.permissions ?? []), ...(o.push ? ["android.permission.POST_NOTIFICATIONS"] : [])])].map((x) => `\n    <uses-permission android:name="${x}" />`).join("")}
    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"${o.ident?.hasIcon ? `
        android:roundIcon="@mipmap/ic_launcher_round"` : ""}
        android:supportsRtl="true"
        android:theme="@style/Theme.Wren">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:theme="@style/Theme.Wren.Starting"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <!-- Email links (sign-in, confirm, reset) + payments come back to ${o.scheme}:// -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${o.scheme}" />
            </intent-filter>
        </activity>${o.device?.application ?? ""}${o.push ? `
        <!-- Push (FCM): messages while the app is open + new tokens. -->
        <service android:name=".WrenPushService" android:exported="false">
            <intent-filter><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter>
        </service>
        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="wren_push" />` : ""}
    </application>
    <queries>
        <intent><action android:name="android.support.customtabs.action.CustomTabsService" /></intent>
    </queries>
</manifest>
`,
    "app/src/main/res/values/strings.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${xml(o.label)}</string>
</resources>
`,
    "app/src/main/res/values/themes.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Wren" parent="android:Theme.Material.Light.NoActionBar">
        <item name="android:windowBackground">@color/wren_background</item>
        <item name="android:colorAccent">@color/wren_primary</item>
    </style>
    <!-- Launch screen (Android 12+ splash API, back-ported by core-splashscreen). -->
    <style name="Theme.Wren.Starting" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">@color/splash_background</item>
        <item name="windowSplashScreenAnimatedIcon">${o.ident?.hasSplash ? "@drawable/splash_logo" : "@mipmap/ic_launcher"}</item>
        <item name="postSplashScreenTheme">@style/Theme.Wren</item>
    </style>
</resources>
`,
    "app/src/main/res/values/colors.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="wren_primary">${hex(o.primary)}</color>
    <color name="wren_background">${hex(o.background)}</color>
    <color name="splash_background">${hex(o.ident?.splashBg ?? o.background)}</color>
    <color name="ic_launcher_background">${hex(o.ident?.iconBg ?? o.primary)}</color>
</resources>
`,
    ...(o.ident?.splashDark ? { "app/src/main/res/values-night/colors.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="splash_background">${hex(o.ident.splashDark)}</color>
</resources>
` } : {}),
    "app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml": `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
    ...(o.ident?.hasIcon ? { "app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml": `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
` } : {}),
    ...(o.ident?.hasIcon ? {} : { "app/src/main/res/drawable/ic_launcher_foreground.xml": `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FFFFFF" android:pathData="M54,34a20,20 0,1 1,0 40a20,20 0,1 1,0 -40z" />
</vector>
` }),
    // Push the folder to GitHub and Actions builds a debug APK you can install: a real compile check.
    ".github/workflows/android.yml": `# Built by Wren: compiles the app every push and keeps the debug APK as a download.
name: Android build
on: [push, pull_request, workflow_dispatch]
jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "${v.gradle}"
      - name: Build
        run: gradle assembleDebug --stacktrace
      - uses: actions/upload-artifact@v4
        with:
          name: ${o.app}-debug-apk
          path: app/build/outputs/apk/debug/*.apk
  # Store build: a signed .aab for Google Play, once these repository secrets exist:
  # ANDROID_KEYSTORE_BASE64 (base64 of your upload keystore), ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD.
  release:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    if: \${{ github.event_name != 'pull_request' }}
    env:
      KEYSTORE: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
    steps:
      - uses: actions/checkout@v4
        if: env.KEYSTORE != ''
      - uses: actions/setup-java@v4
        if: env.KEYSTORE != ''
        with:
          distribution: temurin
          java-version: "17"
      - uses: gradle/actions/setup-gradle@v4
        if: env.KEYSTORE != ''
        with:
          gradle-version: "${v.gradle}"
      - name: Signing
        if: env.KEYSTORE != ''
        run: |
          echo "$KEYSTORE" | base64 -d > upload.jks
          printf 'storeFile=upload.jks\\nstorePassword=%s\\nkeyAlias=%s\\nkeyPassword=%s\\n' "\${{ secrets.ANDROID_KEYSTORE_PASSWORD }}" "\${{ secrets.ANDROID_KEY_ALIAS }}" "\${{ secrets.ANDROID_KEY_PASSWORD }}" > keystore.properties
      - name: Store build (.aab)
        if: env.KEYSTORE != ''
        run: gradle bundleRelease --stacktrace
      - uses: actions/upload-artifact@v4
        if: env.KEYSTORE != ''
        with:
          name: ${o.app}-release-aab
          path: app/build/outputs/bundle/release/*.aab
`,
    ".gitignore": `.gradle/
build/
local.properties
keystore.properties
*.jks
*.keystore
.idea/
*.iml
captures/
.externalNativeBuild/
.cxx/
`,
  };
}

/** #rgb / #rrggbb / rgb() → #RRGGBB for resources (anything else falls back to a neutral). */
function hex(css: string): string {
  const s = css.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return `#${m[1]!.split("").map((c) => c + c).join("").toUpperCase()}`;
  m = /^#([0-9a-f]{6})/i.exec(s);
  if (m) return `#${m[1]!.toUpperCase()}`;
  const r = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (r) return `#${[r[1], r[2], r[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  return "#3D5A80";
}
