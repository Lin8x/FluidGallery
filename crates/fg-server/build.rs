// The web app is built into the binary from web/dist. If it hasn't been built yet, put a
// small page there that says how to build it, so `cargo build` works on a fresh checkout.
fn main() {
    let dist = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/dist");
    println!("cargo:rerun-if-changed={}", dist.display());
    if !dist.join("index.html").exists() {
        std::fs::create_dir_all(&dist).expect("create web/dist");
        std::fs::write(
            dist.join("index.html"),
            "<!doctype html><meta charset=utf-8><title>FluidGallery</title><p>The web app wasn't built into this server. Run <code>npm ci &amp;&amp; npm run build</code> in <code>web/</code>, then build the server again.",
        )
        .expect("write placeholder");
    }
}
