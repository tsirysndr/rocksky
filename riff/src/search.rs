//! Parsing and SQL generation for `GET /v1/search`.
//!
//! Callers in this repo do not send bare keywords — `apps/api`'s `matchSong`
//! builds `q=track:"Some Title" artist:"Some Artist"&type=track`, sometimes with
//! several `artist:` filters. So the field-filter grammar is the primary path,
//! not a nicety.

use duckdb::types::Value;

/// The escape character for `ILIKE`. `!` rather than `\` so the SQL literal
/// (`ESCAPE '!'`) needs no backslash handling of its own.
const ESC: char = '!';

#[derive(Debug, Default, PartialEq, Eq)]
pub struct SearchQuery {
    /// Terms with no `field:` prefix. Each must match *something* (name, artist
    /// or album), mirroring how Spotify treats loose keywords.
    pub free: Vec<String>,
    pub track: Vec<String>,
    pub artist: Vec<String>,
    pub album: Vec<String>,
    pub genre: Vec<String>,
    pub isrc: Option<String>,
    pub upc: Option<String>,
    /// Inclusive `[from, to]`; `year:2019` yields `(2019, 2019)`.
    pub year: Option<(i32, i32)>,
}

impl SearchQuery {
    pub fn is_empty(&self) -> bool {
        self.free.is_empty()
            && self.track.is_empty()
            && self.artist.is_empty()
            && self.album.is_empty()
            && self.genre.is_empty()
            && self.isrc.is_none()
            && self.upc.is_none()
            && self.year.is_none()
    }
}

/// Splits a Spotify query string into field filters and loose terms.
///
/// Understands `field:bare`, `field:"quoted value"`, bare words and `"quoted
/// phrases"`. An unrecognized field is kept verbatim as a loose term rather
/// than dropped, so `foo:bar` still searches for the literal text.
pub fn parse(q: &str) -> SearchQuery {
    let chars: Vec<char> = q.chars().collect();
    let mut out = SearchQuery::default();
    let mut i = 0;

    while i < chars.len() {
        if chars[i].is_whitespace() {
            i += 1;
            continue;
        }

        let start = i;
        let mut field: Option<String> = None;

        // Consume a bare word, stopping at the first ':' (which makes the text
        // so far a field name) or at whitespace.
        if chars[i] != '"' {
            while i < chars.len() && !chars[i].is_whitespace() {
                if chars[i] == ':' && i > start {
                    field = Some(chars[start..i].iter().collect::<String>().to_lowercase());
                    i += 1;
                    break;
                }
                i += 1;
            }
        }

        let value: String = if i < chars.len() && chars[i] == '"' {
            i += 1;
            let vs = i;
            // Titles legitimately contain double quotes — `Team - From "Marvel
            // Rising: Heart of Iron"` — and closing at the first one shreds the
            // phrase into free-text terms, which is both wrong and the one slow
            // query shape riff has (measured as the source of every search
            // timeout in the 2026-08-22 backfill). A quote only closes the
            // phrase when what follows reads as the end of the query, another
            // `field:`, or a new phrase; otherwise it is part of the value.
            let mut end = None;
            let mut j = i;
            while j < chars.len() {
                if chars[j] == '"' && quote_closes(&chars[j + 1..]) {
                    end = Some(j);
                    break;
                }
                j += 1;
            }
            let e = end.unwrap_or(chars.len());
            let v = chars[vs..e].iter().collect();
            i = (e + 1).min(chars.len());
            v
        } else {
            let vs = if field.is_some() { i } else { start };
            while i < chars.len() && !chars[i].is_whitespace() {
                i += 1;
            }
            chars[vs..i].iter().collect()
        };

        let value = value.trim().to_string();
        if value.is_empty() {
            continue;
        }

        match field.as_deref() {
            Some("track") | Some("title") => out.track.push(value),
            Some("artist") => out.artist.push(value),
            Some("album") => out.album.push(value),
            Some("genre") => out.genre.push(value),
            Some("isrc") => out.isrc = Some(value),
            Some("upc") => out.upc = Some(value),
            Some("year") => out.year = parse_year(&value),
            // `tag:new` / `tag:hipster` have no equivalent in the dump. Dropping
            // them is right: keeping them as loose text would match nothing and
            // turn an otherwise good query into zero results.
            Some("tag") => {}
            Some(other) => out.free.push(format!("{other}:{value}")),
            None => out.free.push(value),
        }
    }

    out
}

/// Does a `"` at this position close the current phrase? Yes when the rest of
/// the input reads as *after* a phrase: nothing left, another `field:"..."`
/// filter, a new quoted phrase, or bare words with no quotes at all. A quote
/// followed by anything else — `"Marvel` inside a title, `12"` in a record
/// size — is content.
fn quote_closes(rest: &[char]) -> bool {
    if rest.is_empty() {
        return true;
    }
    if !rest[0].is_whitespace() {
        return false;
    }
    let trimmed: String = rest.iter().skip_while(|c| c.is_whitespace()).collect();
    if trimmed.is_empty() || trimmed.starts_with('"') {
        return true;
    }
    // `field:` ahead — the phrase is over.
    if trimmed
        .split_once(':')
        .is_some_and(|(f, _)| !f.is_empty() && f.chars().all(|c| c.is_alphanumeric() || c == '_'))
    {
        return true;
    }
    // No quotes anywhere later: bare free-text terms follow.
    !trimmed.contains('"')
}

fn parse_year(v: &str) -> Option<(i32, i32)> {
    match v.split_once('-') {
        Some((a, b)) => Some((a.trim().parse().ok()?, b.trim().parse().ok()?)),
        None => {
            let y = v.trim().parse().ok()?;
            Some((y, y))
        }
    }
}

/// Wraps a user term for a substring `ILIKE`, neutralizing the wildcards a
/// track title may legitimately contain (`%`, `_`).
pub fn contains(term: &str) -> String {
    let mut p = String::with_capacity(term.len() + 2);
    p.push('%');
    for c in term.chars() {
        if c == '%' || c == '_' || c == ESC {
            p.push(ESC);
        }
        p.push(c);
    }
    p.push('%');
    p
}

pub struct Built {
    pub where_sql: String,
    pub where_params: Vec<Value>,
    pub order_sql: String,
    pub order_params: Vec<Value>,
}

fn and(parts: Vec<String>) -> String {
    if parts.is_empty() {
        "TRUE".to_string()
    } else {
        parts.join(" AND ")
    }
}

/// A search term as a `name_key` parameter: the maps store `lower(name)`, so
/// the term is lowered (and trimmed) on the way in and compared with plain `=`.
///
/// Equality is the deliberate semantic. Substring `ILIKE` over the 256M-row
/// tracks relation is a full 23G scan per query — that is the outage of
/// 2026-08-22, where every search held a pooled connection for minutes and the
/// pool starved. Exact match hits the sorted `*_names` maps, where zone maps
/// prune it to a handful of row groups. The fuzzy cases riff loses are exactly
/// the ones the Spotify proxy falls back on: a riff miss costs one Spotify
/// call, a riff scan cost the whole service.
/// Emitted as an escaped SQL *literal*, not a bound parameter, deliberately:
/// the bundled engine planned parameterized comparisons without scan pruning,
/// turning millisecond map lookups into multi-second scans (measured with
/// riff-sql). Escaping is quote-doubling; DuckDB standard strings give
/// backslashes no special meaning.
fn name_key(term: &str) -> String {
    lit(&term.trim().to_lowercase())
}

/// Any string as an escaped single-quoted SQL literal.
fn lit(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// `ORDER BY` for a search over one of the `*_names` maps: all surviving rows
/// matched the name exactly, so popularity is the only rank that is left.
/// `row_id` breaks ties so paging is stable.
fn order_by(alias: &str) -> (String, Vec<Value>) {
    (
        format!("ORDER BY COALESCE({alias}.popularity, 0) DESC, {alias}.row_id"),
        Vec::new(),
    )
}

/// Semijoin from track rows to an artist-name list:
/// track -> track_artists_by_artist -> artist_names, every hop against a
/// relation sorted by the column being probed.
pub(crate) fn keys(terms: &[String]) -> String {
    terms
        .iter()
        .map(|t| name_key(t))
        .collect::<Vec<_>>()
        .join(",")
}

fn tracks_by_artist_names(terms: &[String]) -> String {
    format!(
        "t.row_id IN (SELECT ta.track_rowid FROM track_artists_by_artist ta \
         WHERE ta.artist_rowid IN (SELECT row_id FROM artist_names WHERE name_key IN ({})))",
        keys(terms)
    )
}

fn tracks_by_album_names(terms: &[String]) -> String {
    format!(
        "t.row_id IN (SELECT tr.row_id FROM tracks tr \
         WHERE tr.album_rowid IN (SELECT row_id FROM album_names WHERE name_key IN ({})))",
        keys(terms)
    )
}

fn albums_by_artist_names(terms: &[String]) -> String {
    format!(
        "al.row_id IN (SELECT aa.album_rowid FROM artist_albums_expanded aa \
         WHERE aa.artist_rowid IN (SELECT row_id FROM artist_names WHERE name_key IN ({})))",
        keys(terms)
    )
}

/// Predicates over `track_names t`.
pub fn tracks(q: &SearchQuery) -> Built {
    tracks_with_ids(q, None, AlbumTerms::ByName)
}

/// Row ids as an inlined `IN` list. Literals (never bound parameters) are what
/// let the engine prune a sorted relation's row groups.
pub(crate) fn literal_ids(ids: &[i64]) -> String {
    ids.iter().map(i64::to_string).collect::<Vec<_>>().join(",")
}

/// How the `album:` terms enter the track predicates. `tracks` is not laid out
/// by album, so no album predicate prunes it: a nested name subquery hash-joins
/// all 256M rows, and so does a literal album list. That one statement was most
/// of riff's CPU. The catalog therefore narrows by name and artist first and
/// probes `tracks` by its own sort key; see `catalog::narrow_by_album`.
pub(crate) enum AlbumTerms<'a> {
    /// Nested name subqueries: the fallback when narrowing is not possible.
    ByName,
    /// Already applied: only these track row ids satisfy every album term.
    TrackIds(&'a [i64]),
    /// Left out, for the candidate query that computes `TrackIds`.
    Skip,
}

// Resolve explicit artist names before building the large track semijoin.
// Literal IDs let the sorted artist-credit relation prune its row groups.
pub(crate) fn tracks_with_ids(
    q: &SearchQuery,
    artist_ids: Option<&[i64]>,
    album: AlbumTerms<'_>,
) -> Built {
    let mut sql = Vec::new();

    for term in &q.track {
        sql.push(format!("t.name_key = {}", name_key(term)));
    }

    // A loose term may be the title, a credited artist, or the album.
    for term in &q.free {
        sql.push(format!(
            "(t.name_key = {} OR {} OR {})",
            name_key(term),
            tracks_by_artist_names(std::slice::from_ref(term)),
            tracks_by_album_names(std::slice::from_ref(term))
        ));
    }

    if !q.artist.is_empty() {
        sql.push(match artist_ids {
            Some([]) => "FALSE".to_string(),
            Some(ids) => format!(
                "t.row_id IN (SELECT track_rowid FROM track_artists_by_artist WHERE artist_rowid IN ({}))",
                literal_ids(ids)
            ),
            None => tracks_by_artist_names(&q.artist),
        });
    }

    match album {
        AlbumTerms::ByName => {
            for term in &q.album {
                sql.push(tracks_by_album_names(std::slice::from_ref(term)));
            }
        }
        AlbumTerms::TrackIds([]) => sql.push("FALSE".to_string()),
        AlbumTerms::TrackIds(ids) => sql.push(format!("t.row_id IN ({})", literal_ids(ids))),
        AlbumTerms::Skip => {}
    }

    if let Some(isrc) = &q.isrc {
        sql.push(format!(
            "t.row_id IN (SELECT row_id FROM track_isrcs WHERE isrc_key = upper({}))",
            lit(isrc)
        ));
    }

    if let Some((from, to)) = q.year {
        sql.push(format!(
            "t.row_id IN (SELECT tr.row_id FROM tracks tr WHERE tr.album_rowid IN \
             (SELECT al2.row_id FROM albums al2 \
              WHERE TRY_CAST(substr(al2.release_date, 1, 4) AS INTEGER) BETWEEN {from} AND {to}))"
        ));
    }

    let (order_sql, order_params) = order_by("t");
    Built {
        where_sql: and(sql),
        where_params: Vec::new(),
        order_sql,
        order_params,
    }
}

/// Predicates over `artist_names a`.
pub fn artists(q: &SearchQuery) -> Built {
    let mut sql = Vec::new();

    for term in q.artist.iter().chain(q.free.iter()).chain(q.track.iter()) {
        sql.push(format!("a.name_key = {}", name_key(term)));
    }

    // Genres are short labels on a small relation, so this keeps substring
    // matching — `genre:rock` finding "indie rock" is the useful behavior and
    // costs nothing at this size.
    for term in &q.genre {
        sql.push(format!(
            "a.row_id IN (SELECT artist_rowid FROM artist_genres WHERE genre ILIKE {} ESCAPE '!')",
            lit(&contains(term))
        ));
    }

    let (order_sql, order_params) = order_by("a");
    Built {
        where_sql: and(sql),
        where_params: Vec::new(),
        order_sql,
        order_params,
    }
}

/// Predicates over `album_names al`.
pub fn albums(q: &SearchQuery) -> Built {
    albums_with_artist_ids(q, None)
}

/// Like [`tracks_with_ids`]: literal artist ids prune the artist-album relation
/// instead of a nested name subquery scanning it.
pub(crate) fn albums_with_artist_ids(q: &SearchQuery, artist_ids: Option<&[i64]>) -> Built {
    let mut sql = Vec::new();

    for term in &q.album {
        sql.push(format!("al.name_key = {}", name_key(term)));
    }

    for term in &q.free {
        sql.push(format!(
            "(al.name_key = {} OR {})",
            name_key(term),
            albums_by_artist_names(std::slice::from_ref(term))
        ));
    }

    if !q.artist.is_empty() {
        sql.push(match artist_ids {
            Some([]) => "FALSE".to_string(),
            Some(ids) => format!(
                "al.row_id IN (SELECT aa.album_rowid FROM artist_albums_expanded aa WHERE aa.artist_rowid IN ({}))",
                literal_ids(ids)
            ),
            None => albums_by_artist_names(&q.artist),
        });
    }

    if let Some(upc) = &q.upc {
        sql.push(format!(
            "al.row_id IN (SELECT row_id FROM albums WHERE upper(external_id_upc) = upper({}))",
            lit(upc)
        ));
    }

    if let Some((from, to)) = q.year {
        sql.push(format!(
            "al.row_id IN (SELECT row_id FROM albums \
             WHERE TRY_CAST(substr(release_date, 1, 4) AS INTEGER) BETWEEN {from} AND {to})"
        ));
    }

    let (order_sql, order_params) = order_by("al");
    Built {
        where_sql: and(sql),
        where_params: Vec::new(),
        order_sql,
        order_params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The exact shape `apps/api`'s matchSong sends once actix has percent-decoded it.
    #[test]
    fn parses_match_song_query() {
        let q = parse(r#"track:"Blue Monday" artist:"New Order""#);
        assert_eq!(q.track, vec!["Blue Monday"]);
        assert_eq!(q.artist, vec!["New Order"]);
        assert!(q.free.is_empty());
    }

    #[test]
    fn parses_repeated_artist_filters() {
        let q = parse(r#"track:"Numb" artist:"Linkin Park" artist:"Jay-Z""#);
        assert_eq!(q.track, vec!["Numb"]);
        assert_eq!(q.artist, vec!["Linkin Park", "Jay-Z"]);
    }

    #[test]
    fn parses_bare_and_quoted_free_text() {
        let q = parse(r#"daft punk "get lucky""#);
        assert_eq!(q.free, vec!["daft", "punk", "get lucky"]);
    }

    #[test]
    fn parses_unquoted_field_values() {
        let q = parse("artist:radiohead year:1997");
        assert_eq!(q.artist, vec!["radiohead"]);
        assert_eq!(q.year, Some((1997, 1997)));
    }

    #[test]
    fn parses_year_ranges() {
        assert_eq!(parse("year:1990-1999").year, Some((1990, 1999)));
        assert_eq!(parse("year:nonsense").year, None);
    }

    #[test]
    fn keeps_unknown_fields_as_literal_text() {
        assert_eq!(parse("mood:sad").free, vec!["mood:sad"]);
    }

    #[test]
    fn drops_unsupported_tag_filter() {
        let q = parse("tag:new artist:Boards");
        assert!(q.free.is_empty());
        assert_eq!(q.artist, vec!["Boards"]);
    }

    #[test]
    fn escapes_like_wildcards_in_terms() {
        assert_eq!(contains("50%_off"), "%50!%!_off%");
    }

    #[test]
    fn name_keys_are_lowered_and_trimmed() {
        assert_eq!(name_key("  Blue Monday "), "'blue monday'");
    }

    /// Wildcards carry no meaning under equality — a literal "%" can only match
    /// a track actually named "%".
    #[test]
    fn album_terms_enter_as_names_ids_or_not_at_all() {
        let q = parse(r#"track:"eat the rich" artist:aerosmith album:"get a grip""#);
        let nested = tracks_with_ids(&q, Some(&[493653]), AlbumTerms::ByName).where_sql;
        assert!(nested.contains("FROM album_names WHERE name_key IN ('get a grip')"));

        let narrowed =
            tracks_with_ids(&q, Some(&[493653]), AlbumTerms::TrackIds(&[7, 11])).where_sql;
        assert!(narrowed.contains("t.row_id IN (7,11)"));
        assert!(!narrowed.contains("album_names"));
        assert!(narrowed.contains("artist_rowid IN (493653)"));

        let none = tracks_with_ids(&q, Some(&[493653]), AlbumTerms::TrackIds(&[])).where_sql;
        assert!(none.contains("FALSE"));

        let candidates = tracks_with_ids(&q, Some(&[493653]), AlbumTerms::Skip).where_sql;
        assert!(!candidates.contains("album"));
        assert!(candidates.contains("t.name_key = 'eat the rich'"));
    }

    #[test]
    fn album_terms_keep_one_predicate_each_by_name() {
        let q = parse(r#"album:live album:"greatest hits""#);
        let sql = tracks_with_ids(&q, None, AlbumTerms::ByName).where_sql;
        assert!(sql.contains("name_key IN ('live')"));
        assert!(sql.contains("name_key IN ('greatest hits')"));
        assert_eq!(sql.matches("FROM tracks tr").count(), 2);
    }

    #[test]
    fn resolved_artist_ids_prune_the_album_search() {
        let q = parse(r#"album:"wasted summers" artist:juju"#);
        let nested = albums_with_artist_ids(&q, None).where_sql;
        assert!(nested.contains("FROM artist_names WHERE name_key IN ('juju')"));
        let literal = albums_with_artist_ids(&q, Some(&[42])).where_sql;
        assert!(literal.contains("aa.artist_rowid IN (42)"));
        assert!(!literal.contains("artist_names"));
        assert!(albums_with_artist_ids(&q, Some(&[]))
            .where_sql
            .contains("FALSE"));
    }

    #[test]
    fn name_keys_keep_wildcards_literal() {
        assert_eq!(name_key("100%"), "'100%'");
    }

    /// The literal path is fed user input; embedded quotes must double, and
    /// backslashes pass through untouched (DuckDB standard strings).
    #[test]
    fn literals_escape_embedded_quotes() {
        assert_eq!(lit("it's"), "'it''s'");
        assert_eq!(name_key("Don't Stop"), "'don''t stop'");
        assert_eq!(lit(r"a\b"), r"'a\b'");
        assert_eq!(
            lit("'; DROP TABLE tracks; --"),
            "'''; DROP TABLE tracks; --'"
        );
    }

    #[test]
    fn empty_query_is_detected() {
        assert!(parse("   ").is_empty());
        assert!(!parse("hello").is_empty());
    }

    #[test]
    fn unterminated_quote_still_yields_the_term() {
        let q = parse(r#"track:"unclosed"#);
        assert_eq!(q.track, vec!["unclosed"]);
    }

    /// Titles legitimately contain double quotes; the phrase must not close at
    /// them. This exact shape caused every search timeout in the 2026-08-22
    /// metadata backfill.
    #[test]
    fn embedded_quotes_stay_inside_the_phrase() {
        let q = parse(r#"track:"Team - From "Marvel Rising: Heart of Iron"" artist:"Tova""#);
        assert_eq!(
            q.track,
            vec![r#"Team - From "Marvel Rising: Heart of Iron""#]
        );
        assert_eq!(q.artist, vec!["Tova"]);
        assert!(q.free.is_empty());

        let q = parse(r#"track:"Thieves like Us - 12" Extended" artist:"New Order""#);
        assert_eq!(q.track, vec![r#"Thieves like Us - 12" Extended"#]);
        assert_eq!(q.artist, vec!["New Order"]);

        // A quoted value holding a colon after a quote is still one phrase.
        let q = parse(r#"track:""Help" - Live: London" artist:"X""#);
        assert_eq!(q.track, vec![r#""Help" - Live: London"#]);
        assert_eq!(q.artist, vec!["X"]);
    }

    /// The permissive closing rule must not break the ordinary shapes.
    #[test]
    fn plain_phrases_still_close_normally() {
        let q = parse(r#""get lucky" daft punk"#);
        assert_eq!(q.free, vec!["get lucky", "daft", "punk"]);

        let q = parse(r#""a" "b""#);
        assert_eq!(q.free, vec!["a", "b"]);
    }
}
