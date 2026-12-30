#!/bin/sh
# Builds breakpoint.jar with the JDK only (no Gradle, no network).
set -e
cd "$(dirname "$0")"
mkdir -p out/classes/source/src/main/resources
javac --release 11 -encoding UTF-8 -d out/classes src/main/java/breakpoint/*.java
cp -R src/main/resources/web out/classes/
mkdir -p out/classes/source/src/main/java
cp -R src/main/java/breakpoint out/classes/source/src/main/java/
cp -R src/main/resources/. out/classes/source/src/main/resources/
cp README.md build.gradle settings.gradle server.log out/classes/source/
jar --create --file breakpoint.jar --main-class breakpoint.Main -C out/classes .
echo "breakpoint.jar is ready"
