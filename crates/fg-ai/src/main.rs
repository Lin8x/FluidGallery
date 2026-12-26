//! fluidgallery-ai: the optional helper that runs the AI models for fluidgallery-server.
//!
//! The inference engine is about three times the size of the whole server, so it lives in
//! this separate program. The server starts it only while there is work, and only after AI
//! features were switched on and the models downloaded. It reads and writes the same
//! catalog as the server and never touches the network.
//!
//! ```text
//! fluidgallery-ai faces --data DIR         find faces in new photos; one JSON line per batch
//! fluidgallery-ai mask --data DIR --id N [--file F]   subject mask of item N as a PNG on
//!                                          stdout; F is a readable copy of an encrypted item
//! ```

use fg_core::ai::{self, infer};
use fg_core::Library;
use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("fluidgallery-ai: {e}");
            ExitCode::FAILURE
        }
    }
}

fn flag(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn run(args: &[String]) -> Result<(), String> {
    let cmd = args.first().map(String::as_str).unwrap_or("");
    if cmd == "--version" || cmd == "-V" {
        println!("fluidgallery-ai {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    if cmd != "faces" && cmd != "mask" {
        return Err("usage: fluidgallery-ai faces|mask --data DIR [--id N]".into());
    }
    let data = PathBuf::from(flag(args, "--data").ok_or("--data DIR is needed")?);
    let lib = Library::open(&data).map_err(|e| e.to_string())?;
    let models = ai::models_dir(&data);
    match cmd {
        "faces" => {
            let m = infer::FaceModels::load(&models).map_err(|e| e.to_string())?;
            let mut out = std::io::stdout();
            loop {
                let r = lib
                    .scan_faces(&m, 16, &|| false)
                    .map_err(|e| e.to_string())?;
                let line = format!(
                    "{{\"photos\":{},\"faces\":{},\"left\":{}}}\n",
                    r.photos, r.faces, r.left
                );
                // The server closing the pipe means it wants us to stop.
                if out
                    .write_all(line.as_bytes())
                    .and_then(|_| out.flush())
                    .is_err()
                {
                    return Ok(());
                }
                if r.left == 0 || r.photos == 0 {
                    return Ok(());
                }
            }
        }
        _ => {
            let id: i64 = flag(args, "--id")
                .and_then(|v| v.parse().ok())
                .ok_or("--id N is needed")?;
            let m = infer::SubjectModel::load(&models).map_err(|e| e.to_string())?;
            let png = lib
                .subject_mask(&m, id, flag(args, "--file").map(PathBuf::from).as_deref())
                .map_err(|e| e.to_string())?;
            std::io::stdout().write_all(&png).map_err(|e| e.to_string())
        }
    }
}
