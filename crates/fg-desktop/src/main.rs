//! FluidGallery for Linux and Windows. The app itself is in lib.rs, shared with Android.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    fluidgallery_lib::run()
}
