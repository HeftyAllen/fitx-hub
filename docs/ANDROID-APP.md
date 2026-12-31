# The Android app

The `android` folder is Kilojoy as an Android app. It opens the live website full screen, with no browser bar, using Android's Trusted Web Activity. There is one codebase: when the website is updated, the app is updated too. A new app version is only needed when something inside `android` changes.

Camera, photo uploads, Google sign-in, offline use and notifications work the way they do in Chrome, because Chrome runs underneath.

## Order of work

1. **Put the new version live** (see `POSTGRES-MOVE.md`). The app shows whatever is at the address in `android/gradle.properties`.
2. **Decide on the web address.** The app is tied to it. If Kilojoy will get its own domain, do that first, then change `fitxHost` and `fitxPath`.
3. **Make the signing key, once.** Keep the file and its password somewhere safe and private. It can't be replaced for an app that is installed by hand.
   ```
   keytool -genkeypair -v -keystore android/fitx.jks -alias fitx -keyalg RSA -keysize 4096 -validity 10000
   ```
   Then create `android/keystore.properties` (git ignores it and the key):
   ```
   storeFile=fitx.jks
   storePassword=…
   keyAlias=fitx
   keyPassword=…
   ```
4. **Publish the ownership file.** Without it the app works, but shows a browser bar.
   ```
   keytool -list -v -keystore android/fitx.jks -alias fitx
   node android/links.mjs <the SHA256 line>
   ```
   Android only looks at the very top of the address: `https://heftyallen.github.io/.well-known/assetlinks.json`. While Kilojoy is on GitHub Pages that needs a separate public repository called `heftyallen.github.io`, holding `.well-known/assetlinks.json` and an empty `.nojekyll` file. On an own domain the file goes in `public/.well-known/`.
5. **Build**, from the `android` folder:
   ```
   gradlew.bat assembleRelease     the APK, to install by hand:  app/build/outputs/apk/release/app-release.apk
   gradlew.bat bundleRelease       the AAB, for Google Play:     app/build/outputs/bundle/release/app-release.aab
   ```
   Gradle needs the Java that comes with Android Studio: `set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr`.

A debug build (`gradlew.bat assembleDebug`) is signed with a different key, so it shows the browser bar unless that key's fingerprint is in the file too.

## Before Google Play

- **Payments.** Google requires its own billing for digital subscriptions sold inside an app. Either the app has no buy buttons and plans are sold on the website, or Google Play billing is added. Until that is decided, the app sells plans through Paystack exactly like the website, which is fine on your own phone but not on Google Play.
- **Google signs the app itself** with a second key. Copy that SHA-256 fingerprint from the Play Console (App signing) and run step 4 again with both fingerprints.
- **The name `za.co.toran.kilojoy`** in `android/app/build.gradle` can never change after the first upload.
- **Every upload** needs a higher `fitxVersionCode` in `android/gradle.properties`.
- The Play Console also asks for a privacy policy link (`/privacy`), a way to delete an account from the web, the health apps form, screenshots, and for a new personal account 12 testers for 14 days.
