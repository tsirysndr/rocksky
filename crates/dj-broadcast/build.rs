// LAME probes the CPU with the compiler's `__builtin_cpu_supports`, whose
// runtime lives in compiler-rt. On x86_64 macOS nothing else on the link
// line brings it in, so the final binary would miss `___cpu_model`.

use std::process::Command;

fn main() {
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    if os != "macos" || arch != "x86_64" {
        return;
    }
    let clang = Command::new("xcrun")
        .args(["--find", "clang"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| "clang".into());
    let resource_dir = Command::new(&clang)
        .arg("--print-resource-dir")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    let Some(resource_dir) = resource_dir else {
        println!(
            "cargo:warning=clang resource dir not found; LAME may fail to link on x86_64 macOS"
        );
        return;
    };
    let lib = std::path::Path::new(&resource_dir).join("lib/darwin");
    if !lib.join("libclang_rt.osx.a").exists() {
        println!(
            "cargo:warning=libclang_rt.osx.a not found under {}; LAME may fail to link",
            lib.display()
        );
        return;
    }
    println!("cargo:rustc-link-search=native={}", lib.display());
    println!("cargo:rustc-link-lib=static=clang_rt.osx");
}
