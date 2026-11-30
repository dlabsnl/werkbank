//! Updates (Settings > About): the newest release of github.com/dlabsnl/werkbank, checked by its minisign signature
//! against the release key built in here, and put in place of the exe the way a build is installed by hand (the
//! running one becomes `<name>.old.exe`). It never restarts Werkbank: the new version starts the next time you open
//! it. Only std, serde_json and minisign-verify, so it is tested natively too (src-tauri/native-tests).

use minisign_verify::{PublicKey, Signature};
use std::{fs, io, path::Path, process::Command};

const LATEST: &str = "https://api.github.com/repos/dlabsnl/werkbank/releases/latest";
/// Where a release's files must come from; GitHub redirects these to its file servers (https only, see `get`).
const DOWNLOADS: &str = "https://github.com/dlabsnl/werkbank/releases/download/";
/// The release key; its secret half is only in the vault ("werkbank · release signing key").
const KEY: &str = "RWQBzfUyq6hhJpPs6sg/4sXCZAejUXpgG+nkRqTV3Xm5xyOhUdWpBvF+";

/// `1.2.0` or `v1.2.0`; anything else (a pre-release, a fourth number) is not a version an update goes to.
pub fn version(s: &str) -> Option<(u32, u32, u32)> {
    let mut parts = s
        .strip_prefix('v')
        .unwrap_or(s)
        .split('.')
        .map(|n| n.parse().ok());
    let v = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(v)
}

/// A release newer than the running version: its version and the links to its exe and that exe's signature.
#[derive(Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub exe: String,
    pub sig: String,
}

/// The release in GitHub's answer when it is newer than `current`; it must have the Windows exe and its signature.
pub fn newer(json: &str, current: &str) -> Result<Option<Release>, String> {
    let v: serde_json::Value =
        serde_json::from_str(json).map_err(|e| format!("GitHub's answer: {e}"))?;
    let tag = v["tag_name"]
        .as_str()
        .ok_or("GitHub's answer has no release")?;
    let new = version(tag).ok_or(format!("not a version: {tag}"))?;
    if new <= version(current).ok_or(format!("not a version: {current}"))? {
        return Ok(None);
    }
    let version = format!("{}.{}.{}", new.0, new.1, new.2);
    let exe = format!("werkbank-{version}-windows-x64.exe");
    let link = |name: &str| {
        v["assets"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|a| a["name"] == name)
            .and_then(|a| a["browser_download_url"].as_str())
            .filter(|u| u.starts_with(DOWNLOADS))
            .map(str::to_string)
            .ok_or(format!("release {version} has no {name}"))
    };
    Ok(Some(Release {
        exe: link(&exe)?,
        sig: link(&format!("{exe}.minisig"))?,
        version,
    }))
}

/// The exe is the one signed with `key` for exactly this version.
pub fn verify(exe: &[u8], sig: &str, version: &str, key: &str) -> Result<(), String> {
    let key = PublicKey::from_base64(key).map_err(|e| format!("release key: {e}"))?;
    let sig = Signature::decode(sig).map_err(|e| format!("signature: {e}"))?;
    key.verify(exe, &sig, false)
        .map_err(|e| format!("signature does not match: {e}"))?;
    // the trusted comment is signed too: an older signed exe cannot pass for a newer version
    if sig.trusted_comment() != format!("werkbank {version}") {
        return Err(format!(
            "signature is for {:?}, not werkbank {version}",
            sig.trusted_comment()
        ));
    }
    Ok(())
}

/// Puts `exe` in place of `target`. A file that is not running is simply replaced; the running exe cannot be, but
/// Windows lets it be renamed, so it becomes `<name>.old.exe` (an older one goes first) and the new one takes its
/// name. If that last step fails, the running exe gets its name back: the shortcut and a restart keep working.
pub fn stage(target: &Path, exe: &[u8]) -> io::Result<()> {
    let stem = target
        .file_stem()
        .ok_or_else(|| io::Error::other("no file name"))?
        .to_string_lossy();
    let new = target.with_file_name(format!("{stem}.new.exe"));
    let old = target.with_file_name(format!("{stem}.old.exe"));
    fs::write(&new, exe)?;
    if fs::rename(&new, target).is_ok() {
        return Ok(());
    }
    let _ = fs::remove_file(&old);
    let moved = fs::rename(target, &old).and_then(|()| {
        fs::rename(&new, target).inspect_err(|_| {
            let _ = fs::rename(&old, target);
        })
    });
    if moved.is_err() {
        let _ = fs::remove_file(&new);
    }
    moved
}

/// A download with Windows' own curl.exe (TLS by Windows, https only, also after a redirect), without a window.
/// `-q` (must come first) skips the user's _curlrc; the size cap keeps a hostile host from filling memory.
fn get(url: &str) -> Result<Vec<u8>, String> {
    let curl =
        std::env::var("SystemRoot").map_or("curl".into(), |r| format!(r"{r}\System32\curl.exe"));
    let mut cmd = Command::new(&curl);
    cmd.args([
        "-q",
        "-fsSL",
        "--max-filesize",
        "200M",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--max-time",
        "600",
    ])
    .args([
        "-A",
        "Werkbank",
        "-H",
        "Accept: application/vnd.github+json",
        url,
    ])
    .stdin(std::process::Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000); // CREATE_NO_WINDOW
    let out = cmd.output().map_err(|e| format!("{curl}: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "{url}: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    Ok(out.stdout)
}

/// Looks for a release newer than `current` and stages it over `target`; the version staged, or None when there is
/// none newer.
pub fn check(target: &Path, current: &str) -> Result<Option<String>, String> {
    let Some(r) = newer(&String::from_utf8_lossy(&get(LATEST)?), current)? else {
        return Ok(None);
    };
    let exe = get(&r.exe)?;
    verify(
        &exe,
        &String::from_utf8_lossy(&get(&r.sig)?),
        &r.version,
        KEY,
    )?;
    stage(target, &exe).map_err(|e| format!("{}: {e}", target.display()))?;
    Ok(Some(r.version))
}

#[cfg(test)]
mod tests {
    use super::*;

    // a throwaway key (not the release key) and its signature of b"werkbank test exe" for "werkbank 9.9.9"
    const TEST_KEY: &str = "RWSFvTjfjHqi/4wv9N/tTCDXgDEuLTsc/L2du5kOc+C3nqG16hokgskS";
    const TEST_SIG: &str = "untrusted comment: signature from minisign secret key
RUSFvTjfjHqi/+4ZvMvk3/5WRnJxMWwqG3hMHwNyyF/GN2OvA7mAeEUiskrfDWLGF3XATuVt+XgI1HFtWvtSturJMW/fGz29HQs=
trusted comment: werkbank 9.9.9
Ms0E+cAGaTSotwwZcDxo9CyHrt7SO2m777l3DunzQPRfB0ZhKEH3M+ds3zdPCI10IRv/rfUC7ufw6eDoiRFiCw==
";

    fn answer(tag: &str, names: &[&str]) -> String {
        let assets: Vec<_> = names
            .iter()
            .map(|n| serde_json::json!({ "name": n, "browser_download_url": format!("{DOWNLOADS}{tag}/{n}") }))
            .collect();
        serde_json::json!({ "tag_name": tag, "assets": assets }).to_string()
    }

    #[test]
    fn versions() {
        assert_eq!(version("v1.2.0"), Some((1, 2, 0)));
        assert_eq!(version("1.10.3"), Some((1, 10, 3)));
        assert_eq!(version("v1.2.0-beta"), None);
        assert_eq!(version("1.2"), None);
        assert_eq!(version("1.2.0.1"), None);
    }

    #[test]
    fn only_a_newer_signed_release() {
        let both = [
            "werkbank-1.3.0-windows-x64.exe",
            "werkbank-1.3.0-windows-x64.exe.minisig",
        ];
        let r = newer(&answer("v1.3.0", &both), "1.2.0").unwrap().unwrap();
        assert_eq!(r.version, "1.3.0");
        assert!(r.exe.ends_with("/v1.3.0/werkbank-1.3.0-windows-x64.exe"));
        assert!(r.sig.ends_with(".exe.minisig"));
        // 1.10 is newer than 1.9: numbers, not text
        assert!(newer(&answer("v1.10.0", &[]), "1.9.0").is_err());
        assert_eq!(newer(&answer("v1.3.0", &both), "1.3.0").unwrap(), None);
        assert_eq!(newer(&answer("v1.1.0", &both), "1.2.0").unwrap(), None);
        // no signature: no update
        assert!(newer(&answer("v1.3.0", &both[..1]), "1.2.0").is_err());
        // a link to anywhere else than the release downloads
        let elsewhere = answer("v1.3.0", &both).replace(DOWNLOADS, "https://example.com/");
        assert!(newer(&elsewhere, "1.2.0").is_err());
    }

    #[test]
    fn signature() {
        assert_eq!(
            verify(b"werkbank test exe", TEST_SIG, "9.9.9", TEST_KEY),
            Ok(())
        );
        // one byte changed
        assert!(verify(b"werkbank test exf", TEST_SIG, "9.9.9", TEST_KEY).is_err());
        // a signature for another version
        assert!(verify(b"werkbank test exe", TEST_SIG, "9.9.10", TEST_KEY).is_err());
        // signed with another key than the release key
        assert!(verify(b"werkbank test exe", TEST_SIG, "9.9.9", KEY).is_err());
    }

    #[test]
    fn stage_replaces_a_file_that_is_not_running() {
        let dir = std::env::temp_dir().join(format!("werkbank-stage-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let target = dir.join("werkbank.exe");
        fs::write(&target, b"old").unwrap();
        stage(&target, b"new").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"new");
        assert!(!dir.join("werkbank.new.exe").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    // the new exe cannot take the name (here: held open without delete sharing): the old one gets its name back
    #[cfg(windows)]
    #[test]
    fn stage_rolls_back_when_the_new_exe_cannot_take_its_name() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = std::env::temp_dir().join(format!("werkbank-stage-back-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let target = dir.join("werkbank.exe");
        fs::write(&target, b"old").unwrap();
        fs::write(dir.join("werkbank.new.exe"), b"").unwrap();
        // FILE_SHARE_READ | FILE_SHARE_WRITE: it can be written, but not renamed
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(dir.join("werkbank.new.exe"))
            .unwrap();
        let result = stage(&target, b"new");
        drop(held);
        assert!(result.is_err());
        assert_eq!(fs::read(&target).unwrap(), b"old");
        assert!(!dir.join("werkbank.old.exe").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    // the real GitHub, through curl.exe like `check`: `werkbank-tests.exe --ignored github`
    #[test]
    #[ignore]
    fn github() {
        let json = String::from_utf8(get(LATEST).unwrap()).unwrap();
        let tag = serde_json::from_str::<serde_json::Value>(&json).unwrap()["tag_name"]
            .as_str()
            .unwrap()
            .to_string();
        // an exe of a release comes through GitHub's redirect to its file servers, byte for byte
        let v = tag.trim_start_matches('v');
        let exe = get(&format!("{DOWNLOADS}{tag}/werkbank-{v}-windows-x64.exe")).unwrap();
        let sums =
            String::from_utf8(get(&format!("{DOWNLOADS}{tag}/SHA256SUMS.txt")).unwrap()).unwrap();
        assert!(
            exe.starts_with(b"MZ") && exe.len() > 1_000_000,
            "{} bytes",
            exe.len()
        );
        assert!(sums.contains(&format!("werkbank-{v}-windows-x64.exe")));
        match newer(&json, "0.0.1") {
            Ok(Some(r)) => assert_eq!(r.version, v),
            Err(e) => assert!(e.contains(".minisig"), "{e}"), // a release from before the updates
            Ok(None) => panic!("{tag} is not newer than 0.0.1"),
        }
    }

    // the real case: the exe is running, so it can only be renamed, not replaced
    #[cfg(windows)]
    #[test]
    fn stage_renames_the_running_exe() {
        let dir = std::env::temp_dir().join(format!("werkbank-stage-run-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let target = dir.join("werkbank.exe");
        let system = std::env::var("SystemRoot").unwrap();
        fs::copy(format!(r"{system}\System32\ping.exe"), &target).unwrap();
        fs::write(dir.join("werkbank.old.exe"), b"an older one").unwrap();
        let mut running = Command::new(&target)
            .args(["-n", "6", "127.0.0.1"])
            .spawn()
            .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let result = stage(&target, b"new");
        let old_is_ping = fs::metadata(dir.join("werkbank.old.exe")).map(|m| m.len() > 100);
        let _ = running.kill();
        let _ = running.wait();
        result.unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"new");
        assert!(
            old_is_ping.unwrap(),
            "the running exe became werkbank.old.exe"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
