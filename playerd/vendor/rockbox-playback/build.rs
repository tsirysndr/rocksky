fn main() {
    println!("cargo:rustc-check-cfg=cfg(sndio)");
    // OpenBSD has no cpal backend; its native audio API is sndio. The `sndio`
    // feature compiles the same code elsewhere so it can be type-checked.
    let openbsd = std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("openbsd");
    if openbsd || std::env::var_os("CARGO_FEATURE_SNDIO").is_some() {
        println!("cargo:rustc-cfg=sndio");
    }
}
