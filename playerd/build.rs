fn main() {
    println!("cargo:rustc-check-cfg=cfg(sndio)");
    // OpenBSD plays through sndio instead of cpal; the `sndio` feature
    // compiles that path on other hosts for type-checking.
    let openbsd = std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("openbsd");
    if openbsd || std::env::var_os("CARGO_FEATURE_SNDIO").is_some() {
        println!("cargo:rustc-cfg=sndio");
    }
}
