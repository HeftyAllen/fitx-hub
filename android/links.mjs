// Writes the file that proves the website and the Android app belong together. Without it Android shows a browser bar.
// Usage: node android/links.mjs <SHA-256 fingerprint> [more fingerprints]
import { writeFileSync } from "node:fs";
const prints = process.argv.slice(2).map(print => print.toUpperCase());
if (!prints.length || prints.some(print => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(print))) { console.error("Give one or more SHA-256 fingerprints, like AB:CD:… with 32 pairs."); process.exit(1); }
const out = new URL("./assetlinks.json", import.meta.url);
writeFileSync(out, `${JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.fitxjourney.app", sha256_cert_fingerprints: prints } }], null, 2)}\n`);
console.log("Wrote android/assetlinks.json");
