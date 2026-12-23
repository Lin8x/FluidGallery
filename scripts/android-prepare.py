#!/usr/bin/env python3
"""Adds what FluidGallery needs to the Android project that `tauri android init` generates
in crates/fg-desktop/gen/android (it's not kept in git):

- access to the phone's photos and videos, asked for when the app opens, and to all files
  (Android 11 and later), asked for in the welcome tour and Settings,
- plain HTTP to its own library server on 127.0.0.1 (and nowhere else),
- room for the status and navigation bars,
- installing its own updates (Settings → Updates hands the checked APK to Android's installer),
- Android's share sheet for the Share button,
- Android's folder picker for adding library folders,
- "Open with", "Edit with" and Share for photos and videos from other apps, so FluidGallery
  is offered as a viewer and an editor (GalleryActivity opens them in the viewer or the editors),
- the app icons (adaptive, round, themed and the TV banner) and the ones to choose from in
  Settings: an activity-alias each, with only the default one switched on.

Updates and sharing hand files to other apps through the template's FileProvider, which serves the cache
folder.

The files it copies in are in crates/fg-desktop/android. Stops with an error if the
generated project doesn't look as expected, so a Tauri update can't quietly drop any of it.
"""
import json
import pathlib
import re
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
    # "All files access": reading library folders by path, including files Android's media
    # index leaves out. Asked for in the welcome tour and Settings, never required.
    '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
]
missing = [p for p in PERMISSIONS if p.split('"')[1] not in xml]
if missing:
    if xml.count("<application") != 1:
        fail("expected one <application> in AndroidManifest.xml")
    xml = xml.replace("<application", "\n    ".join(missing) + "\n    <application", 1)
# The updater and the share sheet hand files to other apps through the template's file
# provider, which serves the cache folder.
if '${applicationId}.fileprovider' not in xml:
    fail("the manifest has no ${applicationId}.fileprovider for installing updates and sharing")
paths = main / "res" / "xml" / "file_paths.xml"
if not paths.is_file() or "<cache-path" not in paths.read_text():
    fail(f"{paths} doesn't share the cache folder, which installing updates and sharing need")
if "networkSecurityConfig" not in xml:
    xml = xml.replace(
        "<application",
        '<application\n        android:networkSecurityConfig="@xml/network_security_config"',
        1,
    )
elif "@xml/network_security_config" not in xml:
    fail("the manifest already names another network security config")
# Offered as a photo and video viewer and editor ("Open with", "Edit with") and as a place to
# share photos and videos to. A filter with only a type matches content: and file: links.
OPEN_FILTERS = """
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <action android:name="android.intent.action.EDIT" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
                <data android:mimeType="video/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
                <data android:mimeType="video/*" />
            </intent-filter>
"""
if "android.intent.action.EDIT" not in xml:
    start = xml.find('android:name=".MainActivity"')
    if start < 0 or xml.count('android:name=".MainActivity"') != 1:
        fail("expected one .MainActivity in AndroidManifest.xml")
    end = xml.find("</activity>", start)
    if end < 0 or 'android:launchMode="singleTask"' not in xml[xml.rfind("<activity", 0, start):end]:
        # The activity takes files opened while the app runs in onNewIntent, which needs
        # the single instance the template asks for.
        fail("the generated MainActivity isn't singleTask any more")
    line = xml.rfind("\n", 0, end) + 1
    xml = xml[:line] + OPEN_FILTERS.lstrip("\n") + xml[line:]

# The app icon can be switched, which on Android means one activity-alias per icon, all opening
# the same activity, with one enabled at a time. The default one takes the name MainActivity, the
# activity's own name until 0.7.1, so icons already on people's home screens keep working; the
# activity itself becomes GalleryActivity.
variants = json.loads((crate.parent.parent / "design" / "icons" / "app" / "variants.json").read_text())
icons = [v["id"] for v in variants["variants"]]
if icons[0] != variants["default"]:
    fail("the default icon must come first in variants.json")
kotlin = (ours / "GalleryActivity.kt").read_text()
listed = re.search(r"private val ICONS = listOf\((.*?)\)", kotlin)
if not listed or re.findall(r'"(\w+)"', listed[1]) != icons:
    fail(f"ICONS in GalleryActivity.kt doesn't match variants.json: {icons}")
if "<activity-alias" not in xml:
    launcher = re.search(r"\n *<intent-filter>(?:(?!</intent-filter>).)*android\.intent\.category\.LAUNCHER.*?</intent-filter>", xml, re.S)
    if not launcher:
        fail("MainActivity has no launcher filter to move to the icons")
    xml = xml.replace(launcher[0], "", 1).replace('android:name=".MainActivity"', 'android:name=".GalleryActivity"')
    aliases = ""
    for i, icon in enumerate(icons):
        res = "ic_launcher" + (f"_{icon}" if i else "")
        aliases += f"""
        <activity-alias
            android:name=".{f"Icon_{icon}" if i else "MainActivity"}"
            android:targetActivity=".GalleryActivity"
            android:enabled="{"false" if i else "true"}"
            android:exported="true"
            android:icon="@mipmap/{res}"
            android:roundIcon="@mipmap/{res}_round"
            android:label="@string/main_activity_title">{launcher[0]}
        </activity-alias>"""
    end = xml.index("</activity>") + len("</activity>")
    xml = xml[:end] + aliases + xml[end:]
if "android:banner" not in xml:
    xml = xml.replace(
        "<application",
        '<application\n        android:banner="@drawable/banner"\n        android:roundIcon="@mipmap/ic_launcher_round"',
        1,
    )
manifest.write_text(xml)
shutil.copytree(ours / "res", main / "res", dirs_exist_ok=True)

(main / "res" / "xml").mkdir(parents=True, exist_ok=True)
shutil.copy(ours / "network_security_config.xml", main / "res" / "xml" / "network_security_config.xml")

activities = list((main / "java").rglob("MainActivity.kt"))
if len(activities) != 1:
    fail(f"expected one generated MainActivity.kt, found {len(activities)}")
if "package io.github.lin8x.fluidgallery" not in activities[0].read_text():
    fail("the generated MainActivity isn't in package io.github.lin8x.fluidgallery")
(activities[0].parent / "GalleryActivity.kt").write_text(kotlin)
activities[0].unlink()

print("android-prepare: added media access, the loopback HTTP rule, system bar padding, sharing, updates, opening files from other apps and the app icons")
