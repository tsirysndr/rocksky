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

/// The compiler's builtins archive: libgcc.a with GCC, compiler-rt with
/// clang. FreeBSD's clang names a per-triple path that does not exist, so
/// the base system's libcompiler_rt.a and the resource directory are tried
/// as well.
fn libgcc_archive() -> Option<std::path::PathBuf> {
    let cc = cc();
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    for args in [
        ["-print-libgcc-file-name", ""],
        ["-print-file-name", "libcompiler_rt.a"],
        ["-print-file-name", "libgcc.a"],
    ] {
        let printed = if args[1].is_empty() {
            output(&cc, &[args[0]])
        } else {
            output(&cc, &[&format!("{}={}", args[0], args[1])])
        };
        if let Some(p) = printed {
            candidates.push(std::path::PathBuf::from(p));
        }
    }
    if let Some(dir) = output(&cc, &["-print-resource-dir"]) {
        candidates.push(
            Path::new(&dir)
                .join("lib")
                .join(&os)
                .join(format!("libclang_rt.builtins-{arch}.a")),
        );
    }
    candidates
        .into_iter()
        .find(|p| p.is_absolute() && p.exists())
}

fn macos_archive() -> Option<std::path::PathBuf> {
    let clang = output("xcrun", &["--find", "clang"]).unwrap_or_else(|| "clang".into());
    let resource_dir = output(&clang, &["--print-resource-dir"])?;
    let path = Path::new(&resource_dir).join("lib/darwin/libclang_rt.osx.a");
    path.exists().then_some(path)
}
