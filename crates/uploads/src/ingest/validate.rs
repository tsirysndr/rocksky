//! The API's acceptance rules for an upload's tags (`metadata.missing`),
//! kept identical so a file the API refused is refused here with the same
//! message, and vice versa.

use rocksky_audio::Tags;

/// Title, artist and album all absent: the file carries no tags at all.
pub fn has_no_tags(tags: &Tags) -> bool {
    [&tags.title, &tags.artist, &tags.album]
        .iter()
        .all(|value| value.trim().is_empty())
}

fn required(value: &str, name: &str, max: usize) -> Option<String> {
    let text = value.trim();
    if text.is_empty() {
        return Some(name.to_string());
    }
    if text.encode_utf16().count() > max {
        return Some(format!("{name} (too long, max {max} chars)"));
    }
    None
}

/// What keeps the file out of the library, in the API's order and wording.
pub fn missing(tags: &Tags) -> Vec<String> {
    let mut missing = Vec::new();
    missing.extend(required(&tags.title, "title", 512));
    missing.extend(required(&tags.artist, "artist", 256));
    missing.extend(required(&tags.album, "album", 256));
    if tags.duration_ms < 1 {
        missing.push("duration".into());
    }
    if tags.picture.is_none() {
        missing.push("album art".into());
    }
    if tags.album_artist().trim().encode_utf16().count() > 256 {
        missing.push("albumArtist (too long, max 256 chars)".into());
    }
    missing
}

#[cfg(test)]
mod tests {
    use super::*;

    fn complete() -> Tags {
        Tags {
            title: "Song".into(),
            artist: "Artist".into(),
            album: "Album".into(),
            duration_ms: 1000,
            picture: Some(("image/jpeg".into(), vec![0xff, 0xd8])),
            ..Default::default()
        }
    }

    #[test]
    fn a_complete_file_has_nothing_missing() {
        assert!(missing(&complete()).is_empty());
        assert!(!has_no_tags(&complete()));
    }

    #[test]
    fn untagged_files_are_told_apart_from_incomplete_ones() {
        let untagged = Tags::default();
        assert!(has_no_tags(&untagged));
        let partial = Tags {
            title: "Song".into(),
            ..Default::default()
        };
        assert!(!has_no_tags(&partial));
        assert_eq!(
            missing(&partial),
            vec!["artist", "album", "duration", "album art"]
        );
    }

    #[test]
    fn album_art_is_required_like_the_api_does() {
        let mut tags = complete();
        tags.picture = None;
        assert_eq!(missing(&tags), vec!["album art"]);
    }

    #[test]
    fn overlong_fields_say_so() {
        let mut tags = complete();
        tags.title = "x".repeat(513);
        tags.album_artist = "y".repeat(257);
        assert_eq!(
            missing(&tags),
            vec![
                "title (too long, max 512 chars)",
                "albumArtist (too long, max 256 chars)"
            ]
        );
    }
}
