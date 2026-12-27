#!/bin/sh
# Ubuntu: sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk-headless
set -e
J=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf bin u.apk a.apk; mkdir bin
javac --release 8 -cp $J -d bin src/br/oficina/Main.java
dalvik-exchange --dex --output=classes.dex bin
aapt package -f -M AndroidManifest.xml -A assets -I $J -F u.apk
aapt add u.apk classes.dex
zipalign -f 4 u.apk a.apk
[ -f k.jks ] || keytool -genkeypair -keystore k.jks -storepass oficina123 -keypass oficina123 -alias k -keyalg RSA -validity 10000 -dname CN=Oficina
apksigner sign --ks k.jks --ks-pass pass:oficina123 --out OficinaDoUno.apk a.apk
