# App signing key

Android only installs an update over an existing app when both are signed with the same key.
If the key ever changed, the phone would refuse the update, and the only way in would be to
uninstall the old app, which deletes its data.

`app-signing.keystore` is the key every build of this app has been signed with since version 1.0.0.
It is the standard Android debug key that `expo prebuild` puts in `android/app/debug.keystore`
(store password `android`, alias `androiddebugkey`, certificate SHA-256
`FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`).
It is public and not a secret; it's kept here so the key can't change if a future Expo template ships
a different one.

The GitHub workflow copies it into the generated Android project before building, checks the
fingerprint, and checks the finished APK's signature. A mismatch fails the build instead of
producing an APK that couldn't update the installed app.

Keep this file, and never replace it, or future versions won't install as updates.
