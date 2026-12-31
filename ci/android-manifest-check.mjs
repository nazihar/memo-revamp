#!/usr/bin/env node
// What the released Android app may ask of the phone and offer to other apps (docs/security/masvs-checklist.md). A library
// can add a permission or an open door to the merged manifest without a line of ours changing; this fails the build then.
//   node ci/android-manifest-check.mjs [merged manifest]
import { readFileSync } from 'node:fs'

const PERMISSIONS = new Set([
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.CAMERA', // the connect code
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.HIDE_OVERLAY_WINDOWS',
  'android.permission.USE_BIOMETRIC',
  'android.permission.USE_FINGERPRINT',
  'android.permission.WAKE_LOCK', // Firebase
  'com.google.android.c2dm.permission.RECEIVE', // Firebase
  'com.memo.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION', // AndroidX, the app's own
])
// Open to other apps, and the permission that only the system or Google's services hold; null for the app's one door.
const EXPORTED = new Map([
  ['com.memo.app.MainActivity', null],
  ['com.google.firebase.iid.FirebaseInstanceIdReceiver', 'com.google.android.c2dm.permission.SEND'],
  ['androidx.profileinstaller.ProfileInstallReceiver', 'android.permission.DUMP'],
])

const file = process.argv[2] ?? 'mobile/android/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml'
const xml = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
const tags = (names) => [...xml.matchAll(new RegExp(`<(?:${names})\\s([^>]*)>`, 'g'))].map(([, attributes]) => attributes)
const attribute = (tag, name) => tag.match(new RegExp(`android:${name}="([^"]*)"`))?.[1]
const problems = []

for (const tag of tags('uses-permission(?:-sdk-23)?')) {
  const name = attribute(tag, 'name')
  if (!PERMISSIONS.has(name)) problems.push(`asks for ${name}`)
}
for (const tag of tags('activity|activity-alias|service|receiver|provider')) {
  const name = attribute(tag, 'name')
  if (attribute(tag, 'exported') !== 'true') continue
  if (!EXPORTED.has(name)) problems.push(`opens ${name} to other apps`)
  else if ((attribute(tag, 'permission') ?? null) !== EXPORTED.get(name)) problems.push(`opens ${name} without ${EXPORTED.get(name)}`)
}
const [app] = tags('application')
if (!app) problems.push('has no application: is this the merged manifest?')
else {
  if (attribute(app, 'debuggable') === 'true') problems.push('is debuggable')
  if (attribute(app, 'usesCleartextTraffic') === 'true') problems.push('allows connections without TLS')
  if (attribute(app, 'allowBackup') !== 'false') problems.push('allows backups')
  if (!attribute(app, 'networkSecurityConfig')) problems.push('has no network security configuration')
}

if (problems.length > 0) {
  console.error(problems.map((problem) => `The released Android app ${problem}.`).join('\n'))
  process.exit(1)
}
console.log('The released Android app asks for and opens only what is listed.')
