//! Ogg page framing. Listeners joining an Ogg stream need the codec's
//! header pages first and must start on a page boundary, so the source side
//! splits what it receives into whole pages.

use bytes::Bytes;

const CAPTURE: &[u8] = b"OggS";

pub struct Page {
    pub data: Bytes,
    pub bos: bool,
    pub eos: bool,
    pub granule: u64,
}

#[derive(Default)]
pub struct Splitter {
    pending: Vec<u8>,
}

impl Splitter {
    /// Feeds bytes and returns every page completed by them.
    pub fn push(&mut self, bytes: &[u8]) -> Vec<Page> {
        self.pending.extend_from_slice(bytes);
        let mut pages = Vec::new();
        loop {
            match self.next_page() {
                Some(page) => pages.push(page),
                None => break,
            }
        }
        pages
    }

    fn next_page(&mut self) -> Option<Page> {
        let start = self.pending.windows(4).position(|w| w == CAPTURE)?;
        if start > 0 {
            self.pending.drain(..start);
        }
        if self.pending.len() < 27 {
            return None;
        }
        let segments = self.pending[26] as usize;
        let header_len = 27 + segments;
        if self.pending.len() < header_len {
            return None;
        }
        let body_len: usize = self.pending[27..header_len]
            .iter()
            .map(|&s| s as usize)
            .sum();
        let total = header_len + body_len;
        if self.pending.len() < total {
            return None;
        }
        let flags = self.pending[5];
        let granule = u64::from_le_bytes(self.pending[6..14].try_into().unwrap());
        let data: Vec<u8> = self.pending.drain(..total).collect();
        Some(Page {
            data: Bytes::from(data),
            bos: flags & 0x02 != 0,
            eos: flags & 0x04 != 0,
            granule,
        })
    }
}

/// Header pages carry no audio: the stream's beginning-of-stream page and
/// the pages after it whose granule position is still zero.
pub fn is_header(page: &Page) -> bool {
    page.bos || page.granule == 0
}

pub fn is_ogg(content_type: &str) -> bool {
    let ct = content_type.to_ascii_lowercase();
    ct.contains("ogg") || ct.contains("opus") || ct.contains("vorbis") || ct.contains("flac")
}

#[cfg(test)]
mod tests {
    use super::*;

    pub fn page(bos: bool, granule: u64, body: &[u8]) -> Vec<u8> {
        let mut p = Vec::new();
        p.extend_from_slice(b"OggS");
        p.push(0);
        p.push(if bos { 0x02 } else { 0 });
        p.extend_from_slice(&granule.to_le_bytes());
        p.extend_from_slice(&1u32.to_le_bytes());
        p.extend_from_slice(&0u32.to_le_bytes());
        p.extend_from_slice(&0u32.to_le_bytes());
        let segments = body.len().div_ceil(255).max(1);
        p.push(segments as u8);
        let mut left = body.len();
        for _ in 0..segments {
            let s = left.min(255);
            p.push(s as u8);
            left -= s;
        }
        p.extend_from_slice(body);
        p
    }

    #[test]
    fn splits_pages_across_arbitrary_chunks() {
        let a = page(true, 0, b"head");
        let b = page(false, 0, b"tags");
        let c = page(false, 960, &[7u8; 600]);
        let all: Vec<u8> = [a.clone(), b.clone(), c.clone()].concat();
        let mut s = Splitter::default();
        let mut got = Vec::new();
        for chunk in all.chunks(13) {
            got.extend(s.push(chunk));
        }
        assert_eq!(got.len(), 3);
        assert!(got[0].bos && is_header(&got[0]));
        assert!(is_header(&got[1]));
        assert!(!is_header(&got[2]));
        assert_eq!(got[2].data.len(), c.len());
        assert_eq!(&got[0].data[..], &a[..]);
    }

    #[test]
    fn resyncs_on_garbage() {
        let mut s = Splitter::default();
        let mut input = b"junk".to_vec();
        input.extend(page(false, 5, b"x"));
        assert_eq!(s.push(&input).len(), 1);
    }
}
