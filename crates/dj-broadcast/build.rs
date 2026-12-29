// LAME probes the CPU with the compiler's `__builtin_cpu_supports`, whose
// runtime (`__cpu_model`) lives in the compiler's support library. Rust links
// with -nodefaultlibs, so on x86_64 macOS and the BSDs nothing else on the
// link line brings it in; the C compiler is asked where that library is.

use std::path::Path;
use std::process::Command;

fn main() {
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    if arch != "x86_64"
        || !matches!(
            os.as_str(),
            "macos" | "freebsd" | "netbsd" | "openbsd" | "dragonfly"
        )
    {
        return;
    }
    let archive = if os == "macos" {
        macos_archive()
    } else {
        libgcc_archive()
    };
    let Some(archive) = archive else {
        println!("cargo:warning=compiler runtime library not found; LAME may fail to link on x86_64 {os}");
        return;
    };
    let dir = archive.parent().unwrap_or(Path::new("."));
    let name = archive
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix("lib"))
        .and_then(|n| n.strip_suffix(".a"));
    let Some(name) = name else {
        println!(
            "cargo:warning=unexpected runtime library {}",
            archive.display()
        );
        return;
    };
    println!("cargo:rustc-link-search=native={}", dir.display());
    println!("cargo:rustc-link-lib=static={name}");
}

fn output(cmd: &str, args: &[&str]) -> Option<String> {
    Command::new(cmd)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
}

fn cc() -> String {
    let target = std::env::var("TARGET").unwrap_or_default();
    std::env::var(format!("CC_{target}"))
        .or_else(|_| std::env::var(format!("CC_{}", target.replace('-', "_"))))
        .or_else(|_| std::env::var("CC"))
        .unwrap_or_else(|_| "cc".into())
}

/// `cc -print-libgcc-file-name`: libgcc.a with GCC, the compiler-rt builtins
/// archive with clang (FreeBSD's libclang_rt.builtins, OpenBSD's libcompiler_rt).
fn libgcc_archive() -> Option<std::path::PathBuf> {
    let path = output(&cc(), &["-print-libgcc-file-name"])?;
    let path = std::path::PathBuf::from(path);
    path.exists().then_some(path)
}

fn macos_archive() -> Option<std::path::PathBuf> {
    let clang = output("xcrun", &["--find", "clang"]).unwrap_or_else(|| "clang".into());
    let resource_dir = output(&clang, &["--print-resource-dir"])?;
    let path = Path::new(&resource_dir).join("lib/darwin/libclang_rt.osx.a");
    path.exists().then_some(path)
}
