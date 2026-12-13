#!/usr/bin/env python3
"""Adds what FluidGallery needs to the Android project that `tauri android init` generates
in crates/fg-desktop/gen/android (it's not kept in git):

- access to the phone's photos and videos, asked for when the app opens,
- plain HTTP to its own library server on 127.0.0.1 (and nowhere else),
- room for the status and navigation bars,
- Android's share sheet for the Share button (a FileProvider for the copies it hands out).

The files it copies in are in crates/fg-desktop/android. Stops with an error if the
generated project doesn't look as expected, so a Tauri update can't quietly drop any of it.
"""
import pathlib
import shutil
import sys

crate = pathlib.Path(__file__).resolve().parent.parent / "crates" / "fg-desktop"
ours = crate / "android"
main = crate / "gen" / "android" / "app" / "src" / "main"


def fail(msg):
    sys.exit(f"android-prepare: {msg}")


manifest = main / "AndroidManifest.xml"
if not manifest.is_file():
    fail(f"{manifest} is missing: run `tauri android init` first")
xml = manifest.read_text()

PERMISSIONS = [
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />',
    '<uses-permission android:name="android.permission.ACCESS_MEDIA_LOCATION" />',
]
if "READ_MEDIA_IMAGES" not in xml:
    if xml.count("<application") != 1:
        fail("expected one <application> in AndroidManifest.xml")
    xml = xml.replace("<application", "\n    ".join(PERMISSIONS) + "\n    <application", 1)
if "networkSecurityConfig" not in xml:
    xml = xml.replace(
        "<application",
        '<application\n        android:networkSecurityConfig="@xml/network_security_config"',
        1,
    )
elif "@xml/network_security_config" not in xml:
    fail("the manifest already names another network security config")
PROVIDER = """    <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="${applicationId}.files"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/share_paths" />
        </provider>
    </application>"""
if "@xml/share_paths" not in xml:
    if xml.count("</application>") != 1:
        fail("expected one </application> in AndroidManifest.xml")
    xml = xml.replace("</application>", PROVIDER, 1)
manifest.write_text(xml)

(main / "res" / "xml").mkdir(parents=True, exist_ok=True)
for f in ["network_security_config.xml", "share_paths.xml"]:
    shutil.copy(ours / f, main / "res" / "xml" / f)

activities = list((main / "java").rglob("MainActivity.kt"))
if len(activities) != 1:
    fail(f"expected one generated MainActivity.kt, found {len(activities)}")
if "package io.github.lin8x.fluidgallery" not in activities[0].read_text():
    fail("the generated MainActivity isn't in package io.github.lin8x.fluidgallery")
shutil.copy(ours / "MainActivity.kt", activities[0])

print("android-prepare: added media access, the loopback HTTP rule, system bar padding and sharing")
