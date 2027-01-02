/**
 * GENERATED CODE - DO NOT MODIFY
 */
import { type LexiconDoc, Lexicons } from "@atproto/lexicon";

export const schemaDict = {
  AppRockskyActorDefs: {
    lexicon: 1,
    id: "app.rocksky.actor.defs",
    defs: {
      profileViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the actor.",
          },
          did: {
            type: "string",
            description: "The DID of the actor.",
          },
          handle: {
            type: "string",
            description: "The handle of the actor.",
          },
          displayName: {
            type: "string",
            description: "The display name of the actor.",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
            format: "uri",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the actor was created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "The date and time when the actor was last updated.",
            format: "datetime",
          },
          spotifyUser: {
            type: "ref",
            ref: "lex:app.rocksky.actor.defs#responseSpotifyUserView",
          },
          spotifyConnected: {
            type: "boolean",
          },
        },
      },
      profileViewBasic: {
        type: "object",
        nullable: ["avatar", "displayName"],
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the actor.",
          },
          did: {
            type: "string",
            description: "The DID of the actor.",
          },
          handle: {
            type: "string",
            description: "The handle of the actor.",
          },
          displayName: {
            type: "string",
            description: "The display name of the actor.",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
            format: "uri",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the actor was created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "The date and time when the actor was last updated.",
            format: "datetime",
          },
        },
      },
      neighbourViewBasic: {
        type: "object",
        properties: {
          userId: {
            type: "string",
          },
          did: {
            type: "string",
          },
          handle: {
            type: "string",
          },
          displayName: {
            type: "string",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
          },
          sharedArtistsCount: {
            type: "integer",
            description: "The number of artists shared with the actor.",
          },
          topSharedArtistNames: {
            type: "array",
            description: "The top shared artist names with the actor.",
            items: {
              type: "string",
            },
          },
          topSharedArtistsDetails: {
            type: "array",
            description: "The top shared artist details with the actor.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.artist.defs#artistViewBasic",
            },
          },
        },
      },
      compatibilityViewBasic: {
        type: "object",
        properties: {
          compatibilityLevel: {
            type: "integer",
          },
          sharedArtists: {
            type: "integer",
          },
          topSharedArtistNames: {
            type: "array",
            items: {
              type: "string",
            },
          },
          topSharedDetailedArtists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.actor.defs#artistViewBasic",
            },
          },
          user1ArtistCount: {
            type: "integer",
          },
          user2ArtistCount: {
            type: "integer",
          },
        },
      },
      artistViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
          },
          name: {
            type: "string",
          },
          picture: {
            type: "string",
            format: "uri",
          },
          uri: {
            type: "string",
            format: "at-uri",
          },
          user1Rank: {
            type: "integer",
          },
          user2Rank: {
            type: "integer",
          },
        },
      },
      trackView: {
        type: "object",
        required: ["name", "artist"],
        properties: {
          name: {
            type: "string",
            description: "The name of the track.",
            minLength: 1,
            maxLength: 512,
          },
          artist: {
            type: "string",
            description: "The primary artist name.",
            minLength: 1,
            maxLength: 256,
          },
          album: {
            type: "string",
            description: "The album name.",
            maxLength: 256,
          },
          albumCoverUrl: {
            type: "string",
            description: "URL of the album cover image.",
            format: "uri",
          },
          durationMs: {
            type: "integer",
            description: "Track duration in milliseconds.",
            minimum: 0,
          },
          source: {
            type: "string",
            description:
              "Music service source, e.g. 'spotify' or 'listenbrainz'.",
            maxLength: 64,
          },
          recordingMbId: {
            type: "string",
            description: "MusicBrainz recording ID, if available.",
          },
          trackNumber: {
            type: "integer",
            description:
              "The track's position within its album, if known (>= 1).",
            minimum: 1,
          },
        },
      },
      responseSpotifyUserView: {
        type: "object",
        nullable: ["xataVersion", "userId", "spotifyAppId"],
        properties: {
          createdAt: {
            type: "string",
          },
          updatedAt: {
            type: "string",
          },
          id: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
          userId: {
            type: "string",
          },
          isBetaUser: {
            type: "boolean",
          },
          spotifyAppId: {
            type: "string",
          },
        },
      },
    },
  },
  AppRockskyActorGetActorAlbums: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorAlbums",
    defs: {
      main: {
        type: "query",
        description: "Get albums for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to filter albums from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description: "The end date to filter albums to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              albums: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.album.defs#albumViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorArtists: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorArtists",
    defs: {
      main: {
        type: "query",
        description: "Get artists for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to filter albums from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description: "The end date to filter albums to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              artists: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.artist.defs#artistViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorCompatibility: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorCompatibility",
    defs: {
      main: {
        type: "query",
        description: "Get compatibility for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "DID or handle to get compatibility for",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              compatibility: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#compatibilityViewBasic",
              },
            },
            nullable: ["compatibility"],
          },
        },
      },
    },
  },
  AppRockskyActorGetActorLovedSongs: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorLovedSongs",
    defs: {
      main: {
        type: "query",
        description: "Get loved songs for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorNeighbours: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorNeighbours",
    defs: {
      main: {
        type: "query",
        description: "Get neighbours for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              neighbours: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#neighbourViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorPlaylists: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorPlaylists",
    defs: {
      main: {
        type: "query",
        description: "Get playlists for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of playlists to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression, e.g. `name=="Road trip*";track.artist=="Daft Punk"`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: name, title, description, uri, spotifyLink, tidalLink, appleMusicLink, createdAt, updatedAt. The `track.title`, `track.artist`, `track.album` and `track.albumArtist` selectors match the playlist\'s contents, returning playlists that contain a matching track; several `track.*` terms joined with `;` must all be satisfied by the same track.',
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              playlists: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.playlist.defs#playlistViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorScrobbles: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorScrobbles",
    defs: {
      main: {
        type: "query",
        description: "Get scrobbles for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              scrobbles: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetActorSongs: {
    lexicon: 1,
    id: "app.rocksky.actor.getActorSongs",
    defs: {
      main: {
        type: "query",
        description: "Get songs for an actor",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to filter albums from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description: "The end date to filter albums to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyActorGetProfile: {
    lexicon: 1,
    id: "app.rocksky.actor.getProfile",
    defs: {
      main: {
        type: "query",
        description: "Get the profile of an actor",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.actor.defs#profileViewDetailed",
          },
        },
      },
    },
  },
  AppBskyActorProfile: {
    lexicon: 1,
    id: "app.bsky.actor.profile",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a Bluesky account profile.",
        key: "literal:self",
        record: {
          type: "object",
          properties: {
            displayName: {
              type: "string",
              maxGraphemes: 64,
              maxLength: 640,
            },
            description: {
              type: "string",
              description: "Free-form profile description text.",
              maxGraphemes: 256,
              maxLength: 2560,
            },
            avatar: {
              type: "blob",
              description:
                "Small image to be displayed next to posts from account. AKA, 'profile picture'",
              accept: ["image/png", "image/jpeg"],
              maxSize: 1000000,
            },
            banner: {
              type: "blob",
              description:
                "Larger horizontal image to display behind profile view.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 10000000,
            },
            labels: {
              type: "union",
              description:
                "Self-label values, specific to the Bluesky application, on the overall account.",
              refs: ["lex:com.atproto.label.defs#selfLabels"],
            },
            joinedViaStarterPack: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
            createdAt: {
              type: "string",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyActorProfile: {
    lexicon: 1,
    id: "app.rocksky.actor.profile",
    defs: {
      main: {
        type: "record",
        description: "The actor's public Rocksky profile.",
        key: "literal:self",
        record: {
          type: "object",
          properties: {
            liveRadio: {
              type: "ref",
              ref: "lex:app.rocksky.actor.profile#liveRadio",
            },
            theme: {
              type: "string",
              description: "Selected built-in or custom theme identifier.",
              minLength: 1,
              maxLength: 64,
            },
            djEq: {
              type: "ref",
              ref: "lex:app.rocksky.actor.profile#djEq",
            },
          },
        },
      },
      liveRadio: {
        type: "object",
        description: "A live radio station linked from the actor's profile.",
        required: ["url"],
        properties: {
          title: {
            type: "string",
            maxGraphemes: 80,
            minLength: 1,
            maxLength: 320,
          },
          url: {
            type: "string",
            maxLength: 2048,
            format: "uri",
          },
        },
      },
      djEq: {
        type: "object",
        required: ["a", "b"],
        properties: {
          a: {
            type: "ref",
            ref: "lex:app.rocksky.actor.profile#channelEq",
          },
          b: {
            type: "ref",
            ref: "lex:app.rocksky.actor.profile#channelEq",
          },
        },
      },
      channelEq: {
        type: "object",
        description:
          "High, mid and low bands in order. EQ values are thousandths of normalized knob travel.",
        required: ["eq", "kills"],
        properties: {
          eq: {
            type: "array",
            minLength: 3,
            maxLength: 3,
            items: {
              type: "integer",
              maximum: 1000,
              minimum: -1000,
            },
          },
          kills: {
            type: "array",
            minLength: 3,
            maxLength: 3,
            items: {
              type: "boolean",
            },
          },
        },
      },
    },
  },
  AppRockskyActorStatus: {
    lexicon: 1,
    id: "app.rocksky.actor.status",
    defs: {
      main: {
        type: "record",
        description:
          "The current listening status of the actor. Only one can be active at a time (rkey: self).",
        key: "literal:self",
        record: {
          type: "object",
          required: ["track", "startedAt"],
          properties: {
            track: {
              type: "ref",
              description: "The track currently being played.",
              ref: "lex:app.rocksky.actor.defs#trackView",
            },
            startedAt: {
              type: "string",
              description: "When the track started playing.",
              format: "datetime",
            },
            expiresAt: {
              type: "string",
              description:
                "When the status expires. Defaults to startedAt plus track duration plus idle time.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyAlbum: {
    lexicon: 1,
    id: "app.rocksky.album",
    defs: {
      main: {
        type: "record",
        description: "A declaration of an album.",
        key: "tid",
        record: {
          type: "object",
          required: ["title", "artist", "createdAt"],
          properties: {
            title: {
              type: "string",
              description: "The title of the album.",
              minLength: 1,
              maxLength: 512,
            },
            artist: {
              type: "string",
              description: "The artist of the album.",
              minLength: 1,
              maxLength: 256,
            },
            duration: {
              type: "integer",
              description: "The duration of the album in milliseconds.",
            },
            releaseDate: {
              type: "string",
              description: "The release date of the album.",
              format: "datetime",
            },
            year: {
              type: "integer",
              description: "The year the album was released.",
            },
            genre: {
              type: "string",
              description: "The genre of the album.",
              maxLength: 256,
            },
            albumArt: {
              type: "blob",
              description: "The album art of the album.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            albumArtUrl: {
              type: "string",
              description: "The URL of the album art of the album.",
              format: "uri",
            },
            tags: {
              type: "array",
              description: "The tags of the album.",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
              },
            },
            youtubeLink: {
              type: "string",
              description: "The YouTube link of the album.",
              format: "uri",
            },
            spotifyLink: {
              type: "string",
              description: "The Spotify link of the album.",
              format: "uri",
            },
            tidalLink: {
              type: "string",
              description: "The tidal link of the album.",
              format: "uri",
            },
            appleMusicLink: {
              type: "string",
              description: "The Apple Music link of the album.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description: "The date and time when the album was created.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyAlbumDefs: {
    lexicon: 1,
    id: "app.rocksky.album.defs",
    defs: {
      albumViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the album.",
          },
          uri: {
            type: "string",
            description: "The URI of the album.",
            format: "at-uri",
          },
          title: {
            type: "string",
            description: "The title of the album.",
          },
          artist: {
            type: "string",
            description: "The artist of the album.",
          },
          artistUri: {
            type: "string",
            description: "The URI of the album's artist.",
            format: "at-uri",
          },
          year: {
            type: "integer",
            description: "The year the album was released.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the album art image.",
            format: "uri",
          },
          releaseDate: {
            type: "string",
            description: "The release date of the album.",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the album.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the album has been played.",
            minimum: 0,
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the album.",
            minimum: 0,
          },
          appleMusicLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          discogsReleaseId: {
            type: "string",
          },
          createdAt: {
            type: "string",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            format: "datetime",
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "albumArt",
          "appleMusicLink",
          "artistUri",
          "discogsReleaseId",
          "releaseDate",
          "spotifyLink",
          "tidalLink",
          "uri",
          "xataVersion",
          "year",
          "youtubeLink",
        ],
      },
      albumViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the album.",
          },
          uri: {
            type: "string",
            description: "The URI of the album.",
            format: "at-uri",
          },
          title: {
            type: "string",
            description: "The title of the album.",
          },
          artist: {
            type: "string",
            description: "The artist of the album.",
          },
          artistUri: {
            type: "string",
            description: "The URI of the album's artist.",
            format: "at-uri",
          },
          year: {
            type: "integer",
            description: "The year the album was released.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the album art image.",
            format: "uri",
          },
          releaseDate: {
            type: "string",
            description: "The release date of the album.",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the album.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the album has been played.",
            minimum: 0,
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the album.",
            minimum: 0,
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          tracks: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#songViewBasic",
            },
          },
          discogs: {
            type: "ref",
            ref: "lex:app.rocksky.album.defs#discogsView",
          },
          createdAt: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          discogsReleaseId: {
            type: "string",
          },
          updatedAt: {
            type: "string",
            format: "datetime",
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "albumArt",
          "appleMusicLink",
          "artistUri",
          "discogsReleaseId",
          "releaseDate",
          "spotifyLink",
          "tidalLink",
          "uri",
          "xataVersion",
          "year",
          "youtubeLink",
        ],
      },
      discogsView: {
        type: "object",
        description: "Release metadata matched on Discogs for this album.",
        properties: {
          releaseId: {
            type: "integer",
            description: "The Discogs release ID.",
          },
          masterId: {
            type: "integer",
            description:
              "The Discogs master ID, shared by every edition of the release.",
          },
          title: {
            type: "string",
            description: "The release title as Discogs spells it.",
          },
          artist: {
            type: "string",
            description: "The release artist as Discogs credits it.",
          },
          albumArt: {
            type: "string",
            description: "The primary release image on Discogs.",
            format: "uri",
          },
          year: {
            type: "integer",
            description: "The year this pressing was released.",
          },
          originalYear: {
            type: "integer",
            description:
              "The year the release first came out, from its master.",
          },
          releaseDate: {
            type: "string",
            description: "The release date of this pressing.",
          },
          country: {
            type: "string",
            description: "The country this pressing was released in.",
          },
          label: {
            type: "string",
            description: "The record label.",
          },
          catalogNumber: {
            type: "string",
            description: "The label's catalog number for this pressing.",
          },
          barcode: {
            type: "string",
            description: "The barcode printed on this pressing.",
          },
          formats: {
            type: "array",
            description: "The physical or digital formats of this pressing.",
            items: {
              type: "string",
            },
          },
          genres: {
            type: "array",
            description: "The Discogs genres of the release.",
            items: {
              type: "string",
            },
          },
          styles: {
            type: "array",
            description: "The Discogs styles of the release.",
            items: {
              type: "string",
            },
          },
          url: {
            type: "string",
            description: "The release page on Discogs.",
            format: "uri",
          },
          score: {
            type: "integer",
            description:
              "Confidence of the match that produced this release, from 0 to 100.",
            maximum: 100,
            minimum: 0,
          },
          credits: {
            type: "array",
            description: "Performance and production credits for the release.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.album.defs#discogsCreditView",
            },
          },
          tracklist: {
            type: "array",
            description: "The release tracklist.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.album.defs#discogsTrackView",
            },
          },
          labels: {
            type: "array",
            description: "Every label and company on the release.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.album.defs#discogsLabelView",
            },
          },
          identifiers: {
            type: "array",
            description: "Every identifier printed on the release.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.album.defs#discogsIdentifierView",
            },
          },
          artists: {
            type: "array",
            description: "Every artist credited on the release.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.album.defs#discogsArtistView",
            },
          },
          master: {
            type: "ref",
            ref: "lex:app.rocksky.album.defs#discogsMasterView",
          },
        },
      },
      discogsCreditView: {
        type: "object",
        description: "One performance or production credit from Discogs.",
        properties: {
          artistId: {
            type: "integer",
            description:
              "The Discogs artist ID, when the credit is linked to one.",
          },
          name: {
            type: "string",
            description: "The credited name.",
          },
          role: {
            type: "string",
            description:
              'The role as Discogs words it, such as "Written-By" or "Mixed By, Engineer".',
          },
          tracks: {
            type: "string",
            description:
              "The track positions the credit applies to, absent when it covers the whole release.",
          },
        },
      },
      discogsTrackView: {
        type: "object",
        description: "One entry of the release tracklist, as printed on it.",
        properties: {
          position: {
            type: "string",
            description: "The position Discogs prints, such as 7, 2-04 or C2.",
          },
          type: {
            type: "string",
            description: "The entry kind: track, heading or index.",
          },
          title: {
            type: "string",
            description: "The track title.",
          },
          duration: {
            type: "string",
            description: "The duration as printed, m:ss.",
          },
          durationMs: {
            type: "integer",
            description: "The duration in milliseconds.",
          },
          discNumber: {
            type: "integer",
            description:
              "The disc the track sits on, parsed from the position.",
          },
          trackNumber: {
            type: "integer",
            description: "The track number, side-relative for vinyl.",
          },
        },
      },
      discogsLabelView: {
        type: "object",
        description: "A label or company involved in the release.",
        properties: {
          labelId: {
            type: "integer",
            description: "The Discogs label ID.",
          },
          name: {
            type: "string",
            description: "The label or company name.",
          },
          catalogNumber: {
            type: "string",
            description: "The catalog number this label gave the release.",
          },
          kind: {
            type: "string",
            description: "Either label or company.",
          },
          entityType: {
            type: "string",
            description:
              "The role for a company, such as Pressed By or Distributed By.",
          },
        },
      },
      discogsIdentifierView: {
        type: "object",
        description:
          "An identifier printed on the release: barcode, matrix / runout, label code, rights society.",
        properties: {
          type: {
            type: "string",
            description: "The identifier type as Discogs names it.",
          },
          value: {
            type: "string",
            description: "The identifier itself.",
          },
          description: {
            type: "string",
            description: "What the identifier applies to, when Discogs says.",
          },
        },
      },
      discogsArtistView: {
        type: "object",
        description: "An artist credited on the release itself.",
        properties: {
          artistId: {
            type: "integer",
            description: "The Discogs artist ID.",
          },
          name: {
            type: "string",
            description: "The artist name.",
          },
          anv: {
            type: "string",
            description:
              "The name as credited on this release, when it differs.",
          },
          joinPhrase: {
            type: "string",
            description:
              "What separates this artist from the next in the credit.",
          },
          role: {
            type: "string",
            description: "The role, when the release gives one.",
          },
        },
      },
      discogsMasterView: {
        type: "object",
        description: "The master that groups every edition of the release.",
        properties: {
          masterId: {
            type: "integer",
            description: "The Discogs master ID.",
          },
          title: {
            type: "string",
            description: "The master title.",
          },
          artist: {
            type: "string",
            description: "The master artist credit.",
          },
          year: {
            type: "integer",
            description: "The year the release first came out.",
          },
          mainReleaseId: {
            type: "integer",
            description: "The release Discogs treats as the canonical edition.",
          },
          url: {
            type: "string",
            description: "The master page on Discogs.",
            format: "uri",
          },
          genres: {
            type: "array",
            description: "The Discogs genres of the master.",
            items: {
              type: "string",
            },
          },
          styles: {
            type: "array",
            description: "The Discogs styles of the master.",
            items: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyAlbumGetAlbum: {
    lexicon: 1,
    id: "app.rocksky.album.getAlbum",
    defs: {
      main: {
        type: "query",
        description: "Get detailed album view",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the album to retrieve.",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.album.defs#albumViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyAlbumGetAlbumTracks: {
    lexicon: 1,
    id: "app.rocksky.album.getAlbumTracks",
    defs: {
      main: {
        type: "query",
        description: "Get tracks for an album",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the album to retrieve tracks from",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyAlbumGetAlbums: {
    lexicon: 1,
    id: "app.rocksky.album.getAlbums",
    defs: {
      main: {
        type: "query",
        description: "Get albums",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              description: "The maximum number of albums to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            genre: {
              type: "string",
              description: "The genre to filter artists by",
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression, e.g. `artist=="Daft Punk";year=ge=2000`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: title, artist, year, releaseDate, sha256, uri, artistUri, createdAt',
              maxLength: 2048,
            },
            startDate: {
              type: "string",
              format: "datetime",
              description:
                "The earliest listening timestamp for album rankings (inclusive)",
            },
            endDate: {
              type: "string",
              format: "datetime",
              description:
                "The latest listening timestamp for album rankings (inclusive)",
            },
            sortBy: {
              type: "string",
              enum: ["plays", "listeners"],
              description:
                "Rank albums by total plays or unique listeners. Defaults to plays.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              albums: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.album.defs#albumViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyApikeyCreateApikey: {
    lexicon: 1,
    id: "app.rocksky.apikey.createApikey",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new API key for the authenticated user",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["name"],
            properties: {
              name: {
                type: "string",
                description: "The name of the API key.",
              },
              description: {
                type: "string",
                description: "A description for the API key.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.apikey.defs#apiKeyView",
          },
        },
      },
    },
  },
  AppRockskyApikeyDefs: {
    lexicon: 1,
    id: "app.rocksky.apikey.defs",
    defs: {
      apiKeyView: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the API key.",
          },
          name: {
            type: "string",
            description: "The name of the API key.",
          },
          description: {
            type: "string",
            description: "A description for the API key.",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the API key was created.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyApikeysDefs: {
    lexicon: 1,
    id: "app.rocksky.apikeys.defs",
    defs: {},
  },
  AppRockskyApikeyGetApikeys: {
    lexicon: 1,
    id: "app.rocksky.apikey.getApikeys",
    defs: {
      main: {
        type: "query",
        description: "Get a list of API keys for the authenticated user",
        parameters: {
          type: "params",
          properties: {
            offset: {
              type: "integer",
              description:
                "The number of API keys to skip before starting to collect the result set.",
            },
            limit: {
              type: "integer",
              description: "The number of API keys to return per page.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              apikeys: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.apikey.defs#apiKeyView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyApikeyRemoveApikey: {
    lexicon: 1,
    id: "app.rocksky.apikey.removeApikey",
    defs: {
      main: {
        type: "procedure",
        description: "Remove an API key for the authenticated user",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The ID of the API key to remove.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.apikey.defs#apiKeyView",
          },
        },
      },
    },
  },
  AppRockskyApikeyUpdateApikey: {
    lexicon: 1,
    id: "app.rocksky.apikey.updateApikey",
    defs: {
      main: {
        type: "procedure",
        description: "Update an existing API key for the authenticated user",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id", "name"],
            properties: {
              id: {
                type: "string",
                description: "The ID of the API key to update.",
              },
              name: {
                type: "string",
                description: "The new name of the API key.",
              },
              description: {
                type: "string",
                description: "A new description for the API key.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.apikey.defs#apiKeyView",
          },
        },
      },
    },
  },
  AppRockskyArtist: {
    lexicon: 1,
    id: "app.rocksky.artist",
    defs: {
      main: {
        type: "record",
        description: "A declaration of an artist.",
        key: "tid",
        record: {
          type: "object",
          required: ["name", "createdAt"],
          properties: {
            name: {
              type: "string",
              description: "The name of the artist.",
              minLength: 1,
              maxLength: 512,
            },
            bio: {
              type: "string",
              description: "The biography of the artist.",
              maxLength: 1000,
            },
            picture: {
              type: "blob",
              description: "The picture of the artist.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            pictureUrl: {
              type: "string",
              description: "The URL of the picture of the artist.",
              format: "uri",
            },
            tags: {
              type: "array",
              description: "The tags of the artist.",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
              },
            },
            born: {
              type: "string",
              description: "The birth date of the artist.",
              format: "datetime",
            },
            died: {
              type: "string",
              description: "The death date of the artist.",
              format: "datetime",
            },
            bornIn: {
              type: "string",
              description: "The birth place of the artist.",
              maxLength: 256,
            },
            createdAt: {
              type: "string",
              description: "The date when the artist was created.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyArtistDefs: {
    lexicon: 1,
    id: "app.rocksky.artist.defs",
    defs: {
      artistViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the artist.",
          },
          uri: {
            type: "string",
            description: "The URI of the artist.",
            format: "at-uri",
          },
          name: {
            type: "string",
            description: "The name of the artist.",
          },
          picture: {
            type: "string",
            description: "The picture of the artist.",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the artist.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the artist has been played.",
            minimum: 0,
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the artist.",
            minimum: 0,
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
          },
          updatedAt: {
            type: "string",
          },
          biography: {
            type: "string",
          },
          born: {
            type: "string",
            format: "datetime",
          },
          bornIn: {
            type: "string",
          },
          died: {
            type: "string",
            format: "datetime",
          },
          appleMusicLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "appleMusicLink",
          "biography",
          "born",
          "bornIn",
          "died",
          "genres",
          "picture",
          "spotifyLink",
          "tidalLink",
          "uri",
          "xataVersion",
          "youtubeLink",
        ],
      },
      artistViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the artist.",
          },
          uri: {
            type: "string",
            description: "The URI of the artist.",
            format: "at-uri",
          },
          name: {
            type: "string",
            description: "The name of the artist.",
          },
          picture: {
            type: "string",
            description: "The picture of the artist.",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the artist.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the artist has been played.",
            minimum: 0,
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the artist.",
            minimum: 0,
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
          },
          updatedAt: {
            type: "string",
          },
          biography: {
            type: "string",
          },
          born: {
            type: "string",
            format: "datetime",
          },
          bornIn: {
            type: "string",
          },
          died: {
            type: "string",
            format: "datetime",
          },
          appleMusicLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "appleMusicLink",
          "biography",
          "born",
          "bornIn",
          "died",
          "genres",
          "picture",
          "spotifyLink",
          "tidalLink",
          "uri",
          "xataVersion",
          "youtubeLink",
        ],
      },
      songViewBasic: {
        type: "object",
        properties: {
          uri: {
            type: "string",
            description: "The URI of the song.",
            format: "at-uri",
          },
          title: {
            type: "string",
            description: "The title of the song.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the song has been played.",
            minimum: 0,
          },
        },
      },
      listenerViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the actor.",
          },
          did: {
            type: "string",
            description: "The DID of the listener.",
          },
          handle: {
            type: "string",
            description: "The handle of the listener.",
          },
          displayName: {
            type: "string",
            description: "The display name of the listener.",
          },
          avatar: {
            type: "string",
            description: "The URL of the listener's avatar image.",
            format: "uri",
          },
          mostListenedSong: {
            type: "ref",
            ref: "lex:app.rocksky.artist.defs#songViewBasic",
          },
          totalPlays: {
            type: "integer",
            description: "The total number of plays by the listener.",
            minimum: 0,
          },
          rank: {
            type: "integer",
            description:
              "The rank of the listener among all listeners of the artist.",
            minimum: 1,
          },
        },
      },
      recentListenerView: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the listener.",
          },
          did: {
            type: "string",
            description: "The DID of the listener.",
          },
          handle: {
            type: "string",
            description: "The handle of the listener.",
          },
          displayName: {
            type: "string",
            description: "The display name of the listener.",
          },
          avatar: {
            type: "string",
            description: "The URL of the listener's avatar image.",
            format: "uri",
          },
          timestamp: {
            type: "string",
            description:
              "The timestamp of the listener's most recent scrobble of this artist.",
            format: "datetime",
          },
          scrobbleUri: {
            type: "string",
            description:
              "The URI of the listener's most recent scrobble of this artist.",
            format: "at-uri",
          },
        },
      },
      artistMbid: {
        type: "object",
        properties: {
          mbid: {
            type: "string",
            description: "The MusicBrainz Identifier (MBID) of the artist.",
          },
          name: {
            type: "string",
            description: "The name of the artist.",
            minLength: 1,
            maxLength: 256,
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtist: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtist",
    defs: {
      main: {
        type: "query",
        description: "Get artist details",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve details from",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.artist.defs#artistViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtistAlbums: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtistAlbums",
    defs: {
      main: {
        type: "query",
        description: "Get artist's albums",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve albums from",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              albums: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.album.defs#albumViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtistEvents: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtistEvents",
    defs: {
      main: {
        type: "query",
        description:
          "Get the music events an artist is billed on, soonest first. Only unexpired events (ending today or later) unless `includePast` is set.",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve events for",
              format: "at-uri",
            },
            includePast: {
              type: "boolean",
              description: "Return past events too, most recent first.",
            },
            limit: {
              type: "integer",
              description: "The maximum number of events to return.",
              maximum: 100,
              minimum: 1,
              default: 20,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination.",
              minimum: 0,
              default: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["events"],
            properties: {
              events: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.event.defs#eventView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtistListeners: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtistListeners",
    defs: {
      main: {
        type: "query",
        description: "Get artist listeners",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve listeners from",
              format: "at-uri",
            },
            offset: {
              type: "integer",
              description: "Number of items to skip before returning results",
            },
            limit: {
              type: "integer",
              description: "Maximum number of results to return",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              listeners: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.artist.defs#listenerViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtistRecentListeners: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtistRecentListeners",
    defs: {
      main: {
        type: "query",
        description:
          "Get artist recent listeners ordered by most recent scrobble",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description:
                "The URI of the artist to retrieve recent listeners from",
              format: "at-uri",
            },
            offset: {
              type: "integer",
              description: "Number of items to skip before returning results",
            },
            limit: {
              type: "integer",
              description: "Maximum number of results to return",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              listeners: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.artist.defs#recentListenerView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtistTracks: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtistTracks",
    defs: {
      main: {
        type: "query",
        description: "Get artist's tracks",
        parameters: {
          type: "params",
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve albums from",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of tracks to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyArtistGetArtists: {
    lexicon: 1,
    id: "app.rocksky.artist.getArtists",
    defs: {
      main: {
        type: "query",
        description: "Get artists",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              description: "The maximum number of artists to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            names: {
              type: "string",
              description: "The names of the artists to return",
            },
            genre: {
              type: "string",
              description: "The genre to filter artists by",
            },
            filter: {
              type: "string",
              description:
                "RSQL filter expression, e.g. `name==Daft*;genres=in=(house,electro)`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: name, genres, bornIn, born, died, sha256, uri, createdAt",
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              artists: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.artist.defs#artistViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyChartsDefs: {
    lexicon: 1,
    id: "app.rocksky.charts.defs",
    defs: {
      chartsView: {
        type: "object",
        properties: {
          scrobbles: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.charts.defs#scrobbleViewBasic",
            },
          },
        },
      },
      scrobbleViewBasic: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "The date of the scrobble.",
            format: "datetime",
          },
          count: {
            type: "integer",
            description: "The number of scrobbles on this date.",
          },
        },
      },
      decadeViewBasic: {
        type: "object",
        properties: {
          decade: {
            type: "integer",
            description: "The first year of the decade, e.g. 1990.",
          },
          scrobbles: {
            type: "integer",
            description:
              "The number of scrobbles of music released in this decade.",
          },
          uniqueAlbums: {
            type: "integer",
            description:
              "The number of distinct albums scrobbled from this decade.",
          },
        },
      },
      scrobblerViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the actor.",
          },
          did: {
            type: "string",
            description: "The DID of the actor.",
          },
          handle: {
            type: "string",
            description: "The handle of the actor.",
          },
          displayName: {
            type: "string",
            description: "The display name of the actor.",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
            format: "uri",
          },
          scrobbles: {
            type: "integer",
            description: "The number of scrobbles in the requested window.",
          },
          uniqueArtists: {
            type: "integer",
            description:
              "The number of distinct artists scrobbled in the window.",
          },
          uniqueTracks: {
            type: "integer",
            description:
              "The number of distinct tracks scrobbled in the window.",
          },
        },
      },
    },
  },
  AppRockskyChartsGetDecades: {
    lexicon: 1,
    id: "app.rocksky.charts.getDecades",
    defs: {
      main: {
        type: "query",
        description:
          "Get scrobble counts grouped by the release decade of the music",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "The DID or handle of the actor to scope the chart to",
              format: "at-identifier",
            },
            startDate: {
              type: "string",
              description:
                "The start date to count scrobbles from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description:
                "The end date to count scrobbles to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              decades: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.charts.defs#decadeViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyChartsGetScrobblesChart: {
    lexicon: 1,
    id: "app.rocksky.charts.getScrobblesChart",
    defs: {
      main: {
        type: "query",
        description: "Get the scrobbles chart",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            artisturi: {
              type: "string",
              description: "The URI of the artist to filter by",
              format: "at-uri",
            },
            albumuri: {
              type: "string",
              description: "The URI of the album to filter by",
              format: "at-uri",
            },
            songuri: {
              type: "string",
              description: "The URI of the track to filter by",
              format: "at-uri",
            },
            genre: {
              type: "string",
              description: "The genre to filter by",
            },
            from: {
              type: "string",
              description: "Start date (ISO 8601). Defaults to 6 months ago.",
            },
            to: {
              type: "string",
              description: "End date (ISO 8601). Defaults to today.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.charts.defs#chartsView",
          },
        },
      },
    },
  },
  AppRockskyChartsGetTopArtists: {
    lexicon: 1,
    id: "app.rocksky.charts.getTopArtists",
    defs: {
      main: {
        type: "query",
        description: "Get top artists",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "The DID or handle of the actor to scope the chart to",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of artists to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to filter artists from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description:
                "The end date to filter artists to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              artists: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.artist.defs#artistViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyChartsGetTopScrobblers: {
    lexicon: 1,
    id: "app.rocksky.charts.getTopScrobblers",
    defs: {
      main: {
        type: "query",
        description:
          "Get the listeners who scrobbled the most, all-time or over a date range",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              description: "The maximum number of scrobblers to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to count scrobbles from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description:
                "The end date to count scrobbles to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              scrobblers: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.charts.defs#scrobblerViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyChartsGetTopTracks: {
    lexicon: 1,
    id: "app.rocksky.charts.getTopTracks",
    defs: {
      main: {
        type: "query",
        description: "Get top tracks",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "The DID or handle of the actor to scope the chart to",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              description: "The maximum number of tracks to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            startDate: {
              type: "string",
              description:
                "The start date to filter tracks from (ISO 8601 format)",
              format: "datetime",
            },
            endDate: {
              type: "string",
              description: "The end date to filter tracks to (ISO 8601 format)",
              format: "datetime",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  CommunityLexiconCalendarEvent: {
    lexicon: 1,
    id: "community.lexicon.calendar.event",
    defs: {
      main: {
        type: "record",
        description: "A calendar event.",
        key: "tid",
        record: {
          type: "object",
          required: ["createdAt", "name"],
          properties: {
            name: {
              type: "string",
              description: "The name of the event.",
            },
            description: {
              type: "string",
              description: "The description of the event.",
            },
            createdAt: {
              type: "string",
              format: "datetime",
              description:
                "Client-declared timestamp when the event was created.",
            },
            startsAt: {
              type: "string",
              format: "datetime",
              description: "Client-declared timestamp when the event starts.",
            },
            endsAt: {
              type: "string",
              format: "datetime",
              description: "Client-declared timestamp when the event ends.",
            },
            mode: {
              type: "ref",
              ref: "lex:community.lexicon.calendar.event#mode",
              description: "The attendance mode of the event.",
            },
            status: {
              type: "ref",
              ref: "lex:community.lexicon.calendar.event#status",
              description: "The status of the event.",
            },
            locations: {
              type: "array",
              description: "The locations where the event takes place.",
              items: {
                type: "union",
                refs: [
                  "lex:community.lexicon.calendar.event#uri",
                  "lex:community.lexicon.location.address",
                  "lex:community.lexicon.location.fsq",
                  "lex:community.lexicon.location.geo",
                  "lex:community.lexicon.location.hthree",
                ],
              },
            },
            uris: {
              type: "array",
              description: "URIs associated with the event.",
              items: {
                type: "ref",
                ref: "lex:community.lexicon.calendar.event#uri",
              },
            },
            rsvpExpected: {
              type: "boolean",
              description: "Whether a response is requested from attendees.",
            },
          },
        },
      },
      mode: {
        type: "string",
        description: "The mode of the event.",
        default: "community.lexicon.calendar.event#inperson",
        knownValues: [
          "community.lexicon.calendar.event#hybrid",
          "community.lexicon.calendar.event#inperson",
          "community.lexicon.calendar.event#virtual",
        ],
      },
      virtual: {
        type: "token",
        description: "A virtual event that takes place online.",
      },
      inperson: {
        type: "token",
        description: "An in-person event that takes place offline.",
      },
      hybrid: {
        type: "token",
        description: "A hybrid event that takes place both online and offline.",
      },
      status: {
        type: "string",
        description: "The status of the event.",
        default: "community.lexicon.calendar.event#scheduled",
        knownValues: [
          "community.lexicon.calendar.event#cancelled",
          "community.lexicon.calendar.event#planned",
          "community.lexicon.calendar.event#postponed",
          "community.lexicon.calendar.event#rescheduled",
          "community.lexicon.calendar.event#scheduled",
        ],
      },
      planned: {
        type: "token",
        description: "The event has been created, but not finalized.",
      },
      scheduled: {
        type: "token",
        description: "The event has been created and scheduled.",
      },
      rescheduled: {
        type: "token",
        description: "The event has been rescheduled.",
      },
      cancelled: {
        type: "token",
        description: "The event has been cancelled.",
      },
      postponed: {
        type: "token",
        description:
          "The event has been postponed and a new start date has not been set.",
      },
      uri: {
        type: "object",
        description: "A URI associated with the event.",
        required: ["uri"],
        properties: {
          uri: {
            type: "string",
            format: "uri",
          },
          name: {
            type: "string",
            description: "The display name of the URI.",
          },
        },
      },
    },
  },
  CommunityLexiconCalendarRsvp: {
    lexicon: 1,
    id: "community.lexicon.calendar.rsvp",
    defs: {
      main: {
        type: "record",
        description: "An RSVP for an event.",
        key: "tid",
        record: {
          type: "object",
          required: ["subject", "status"],
          properties: {
            subject: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
            status: {
              type: "string",
              default: "community.lexicon.calendar.rsvp#going",
              knownValues: [
                "community.lexicon.calendar.rsvp#interested",
                "community.lexicon.calendar.rsvp#going",
                "community.lexicon.calendar.rsvp#notgoing",
              ],
            },
          },
        },
      },
      interested: {
        type: "token",
        description: "Interested in the event",
      },
      going: {
        type: "token",
        description: "Going to the event",
      },
      notgoing: {
        type: "token",
        description: "Not going to the event",
      },
    },
  },
  CommunityLexiconLocationAddress: {
    lexicon: 1,
    id: "community.lexicon.location.address",
    defs: {
      main: {
        type: "object",
        description: "A physical location in the form of a street address.",
        required: ["country"],
        properties: {
          country: {
            type: "string",
            description:
              "The ISO 3166 country code. Preferably the 2-letter code.",
            minLength: 2,
            maxLength: 10,
          },
          postalCode: {
            type: "string",
            description: "The postal code of the location.",
          },
          region: {
            type: "string",
            description:
              "The administrative region of the country. For example, a state in the USA.",
          },
          locality: {
            type: "string",
            description:
              "The locality of the region. For example, a city in the USA.",
          },
          street: {
            type: "string",
            description: "The street address.",
          },
          name: {
            type: "string",
            description: "The name of the location.",
          },
        },
      },
    },
  },
  CommunityLexiconLocationFsq: {
    lexicon: 1,
    id: "community.lexicon.location.fsq",
    defs: {
      main: {
        type: "object",
        description:
          "A physical location contained in the Foursquare Open Source Places dataset.",
        required: ["fsq_place_id"],
        properties: {
          fsq_place_id: {
            type: "string",
            description: "The unique identifier of a Foursquare POI.",
          },
          latitude: {
            type: "string",
          },
          longitude: {
            type: "string",
          },
          name: {
            type: "string",
            description: "The name of the location.",
          },
        },
      },
    },
  },
  CommunityLexiconLocationGeo: {
    lexicon: 1,
    id: "community.lexicon.location.geo",
    defs: {
      main: {
        type: "object",
        description: "A physical location in the form of a WGS84 coordinate.",
        required: ["latitude", "longitude"],
        properties: {
          latitude: {
            type: "string",
          },
          longitude: {
            type: "string",
          },
          altitude: {
            type: "string",
          },
          name: {
            type: "string",
            description: "The name of the location.",
          },
        },
      },
    },
  },
  CommunityLexiconLocationHthree: {
    lexicon: 1,
    id: "community.lexicon.location.hthree",
    defs: {
      main: {
        type: "object",
        description:
          "A physical location in the form of a H3 encoded location.",
        required: ["value"],
        properties: {
          value: {
            type: "string",
            description: "The h3 encoded location.",
          },
          name: {
            type: "string",
            description: "The name of the location.",
          },
        },
      },
    },
  },
  AppRockskyEqualizerDefs: {
    lexicon: 1,
    id: "app.rocksky.equalizer.defs",
    defs: {
      presetView: {
        type: "object",
        required: ["uri", "rkey", "name", "bands", "createdAt"],
        properties: {
          uri: {
            type: "string",
            description: "AT URI of the preset record.",
            format: "at-uri",
          },
          rkey: {
            type: "string",
            description:
              "Record key: the preset name slugified (lower case, dashes, no spaces).",
          },
          name: {
            type: "string",
            description: "Display name of the preset.",
          },
          precut: {
            type: "integer",
            description:
              "Pre-amplification cut in tenths of dB applied before EQ bands (e.g. -60 = -6.0 dB)",
            maximum: 0,
            minimum: -240,
          },
          bands: {
            type: "array",
            description: "Up to 10 EQ bands",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.rockbox.defs#equalizerBand",
            },
          },
          createdAt: {
            type: "string",
            description: "When this preset was first created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "When this preset was last updated.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyEqualizerDeletePreset: {
    lexicon: 1,
    id: "app.rocksky.equalizer.deletePreset",
    defs: {
      main: {
        type: "procedure",
        description:
          "Delete one of the authenticated user's equalizer presets.",
        parameters: {
          type: "params",
          required: ["rkey"],
          properties: {
            rkey: {
              type: "string",
              description: "Record key of the preset to delete.",
            },
          },
        },
      },
    },
  },
  AppRockskyEqualizer: {
    lexicon: 1,
    id: "app.rocksky.equalizer",
    defs: {
      main: {
        type: "record",
        description:
          'A saved equalizer preset. The rkey is the preset name slugified: lower case, dashes, no spaces (e.g. "Bass Boost" -> "bass-boost").',
        key: "any",
        record: {
          type: "object",
          required: ["name", "bands", "createdAt"],
          properties: {
            name: {
              type: "string",
              description: "Display name of the preset.",
              minLength: 1,
              maxLength: 64,
            },
            precut: {
              type: "integer",
              description:
                "Pre-amplification cut in tenths of dB applied before EQ bands (e.g. -60 = -6.0 dB)",
              maximum: 0,
              minimum: -240,
            },
            bands: {
              type: "array",
              description: "Up to 10 EQ bands",
              items: {
                type: "ref",
                ref: "lex:app.rocksky.rockbox.defs#equalizerBand",
              },
            },
            createdAt: {
              type: "string",
              description: "When this preset was first created.",
              format: "datetime",
            },
            updatedAt: {
              type: "string",
              description: "When this preset was last updated.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyEqualizerListPresets: {
    lexicon: 1,
    id: "app.rocksky.equalizer.listPresets",
    defs: {
      main: {
        type: "query",
        description:
          "List equalizer presets. If `did` is provided the request is public; otherwise an auth token is required and the caller's own presets are returned.",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "DID or handle of the user whose presets to fetch. Required for unauthenticated requests.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["presets"],
            properties: {
              presets: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.equalizer.defs#presetView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyEqualizerPutPreset: {
    lexicon: 1,
    id: "app.rocksky.equalizer.putPreset",
    defs: {
      main: {
        type: "procedure",
        description:
          "Create or update one of the authenticated user's equalizer presets. The record key is derived from the name (lower case, dashes, no spaces), so saving with an existing name overwrites that preset.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["name", "bands"],
            properties: {
              name: {
                type: "string",
                description: "Display name of the preset.",
                minLength: 1,
                maxLength: 64,
              },
              precut: {
                type: "integer",
                description:
                  "Pre-amplification cut in tenths of dB applied before EQ bands (e.g. -60 = -6.0 dB)",
                maximum: 0,
                minimum: -240,
              },
              bands: {
                type: "array",
                description: "Up to 10 EQ bands",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.rockbox.defs#equalizerBand",
                },
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.equalizer.defs#presetView",
          },
        },
      },
    },
  },
  AppRockskyEventDefs: {
    lexicon: 1,
    id: "app.rocksky.event.defs",
    defs: {
      eventView: {
        type: "object",
        description:
          "A music event: the calendar event merged with its app.rocksky.event.music annotation.",
        required: [
          "id",
          "uri",
          "musicUri",
          "name",
          "artists",
          "locations",
          "uris",
          "rsvpCounts",
          "organizerDid",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the event.",
          },
          uri: {
            type: "string",
            description:
              "AT-URI of the community.lexicon.calendar.event record.",
            format: "at-uri",
          },
          cid: {
            type: "string",
            description:
              "CID of the calendar event record revision that was indexed.",
            format: "cid",
          },
          musicUri: {
            type: "string",
            description: "AT-URI of the app.rocksky.event.music record.",
            format: "at-uri",
          },
          musicCid: {
            type: "string",
            description: "CID of the music record revision that was indexed.",
            format: "cid",
          },
          name: {
            type: "string",
            description: "The name of the event.",
          },
          description: {
            type: "string",
            description: "The description of the event.",
          },
          kind: {
            type: "string",
            description:
              "What sort of music event this is (concert, festival...).",
            knownValues: [
              "concert",
              "festival",
              "club-night",
              "dj-set",
              "livestream",
              "release-party",
              "listening-party",
            ],
          },
          genre: {
            type: "string",
            description: "The main genre of the event.",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          startsAt: {
            type: "string",
            description: "When the event starts.",
            format: "datetime",
          },
          endsAt: {
            type: "string",
            description: "When the event ends.",
            format: "datetime",
          },
          mode: {
            type: "string",
            description:
              "The attendance mode, as a community.lexicon.calendar.event#mode token.",
            knownValues: [
              "community.lexicon.calendar.event#inperson",
              "community.lexicon.calendar.event#virtual",
              "community.lexicon.calendar.event#hybrid",
            ],
          },
          status: {
            type: "string",
            description:
              "The event status, as a community.lexicon.calendar.event#status token.",
            knownValues: [
              "community.lexicon.calendar.event#planned",
              "community.lexicon.calendar.event#scheduled",
              "community.lexicon.calendar.event#rescheduled",
              "community.lexicon.calendar.event#cancelled",
              "community.lexicon.calendar.event#postponed",
            ],
          },
          imageUrl: {
            type: "string",
            description:
              "Poster or banner image of the event: the music record's imageUrl, or the calendar event's thumbnail media when the music record has none.",
            format: "uri",
          },
          media: {
            type: "array",
            description:
              "Images attached to the calendar event record (poster, header), as blobs in the publisher's repo.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.event.defs#mediaView",
            },
          },
          ticketsUrl: {
            type: "string",
            description: "Where tickets can be bought.",
            format: "uri",
          },
          locations: {
            type: "array",
            description: "Where the event takes place.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.event.defs#locationView",
            },
          },
          uris: {
            type: "array",
            description: "Links associated with the event.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.event.defs#uriView",
            },
          },
          artists: {
            type: "array",
            description: "The lineup, in billing order.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.event.defs#artistView",
            },
          },
          externalIds: {
            type: "ref",
            ref: "lex:app.rocksky.event.music#externalIds",
          },
          organizerDid: {
            type: "string",
            description: "The DID of the repo that published the event.",
            format: "did",
          },
          organizerHandle: {
            type: "string",
            description: "The handle of the publisher.",
          },
          organizerName: {
            type: "string",
            description: "The display name of the publisher.",
          },
          organizerAvatarUrl: {
            type: "string",
            description: "The avatar of the publisher.",
            format: "uri",
          },
          rsvpCounts: {
            type: "ref",
            ref: "lex:app.rocksky.event.defs#rsvpCounts",
          },
          viewerRsvp: {
            type: "string",
            description:
              "The authenticated viewer's RSVP, as a community.lexicon.calendar.rsvp status token. Absent when not authenticated or when the viewer has not responded.",
            knownValues: [
              "community.lexicon.calendar.rsvp#going",
              "community.lexicon.calendar.rsvp#interested",
              "community.lexicon.calendar.rsvp#notgoing",
            ],
          },
          createdAt: {
            type: "string",
            description: "When the event record was created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "When the event was last indexed.",
            format: "datetime",
          },
        },
      },
      artistView: {
        type: "object",
        description:
          "An artist on an event lineup, linked to the Rocksky artist when one was resolved.",
        required: ["name"],
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the linked Rocksky artist.",
          },
          uri: {
            type: "string",
            description: "AT-URI of the linked artist.",
            format: "at-uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the linked artist.",
          },
          name: {
            type: "string",
            description: "The artist name as billed on the event.",
          },
          picture: {
            type: "string",
            description: "The picture of the linked artist.",
          },
          mbid: {
            type: "string",
            description: "MusicBrainz artist id.",
          },
          role: {
            type: "string",
            description: "The artist's billing on this event.",
            knownValues: [
              "headliner",
              "support",
              "opener",
              "dj",
              "special-guest",
              "performer",
            ],
          },
          stage: {
            type: "string",
            description: "The stage the artist plays on.",
          },
          startsAt: {
            type: "string",
            description: "When this artist's set starts.",
            format: "datetime",
          },
        },
      },
      locationView: {
        type: "object",
        description:
          "One entry of the calendar event's locations, flattened: `type` says which community.lexicon.location shape it came from, and only the fields of that shape are set.",
        required: ["type"],
        properties: {
          type: {
            type: "string",
            knownValues: [
              "community.lexicon.location.address",
              "community.lexicon.location.geo",
              "community.lexicon.location.fsq",
              "community.lexicon.location.hthree",
              "community.lexicon.calendar.event#uri",
            ],
          },
          name: {
            type: "string",
            description: "The name of the location (venue name).",
          },
          country: {
            type: "string",
            description: "ISO 3166 country code.",
          },
          postalCode: {
            type: "string",
          },
          region: {
            type: "string",
          },
          locality: {
            type: "string",
            description: "City or town.",
          },
          street: {
            type: "string",
          },
          latitude: {
            type: "string",
          },
          longitude: {
            type: "string",
          },
          altitude: {
            type: "string",
          },
          fsqPlaceId: {
            type: "string",
            description: "Foursquare Open Source Places id.",
          },
          h3: {
            type: "string",
            description: "H3 encoded location.",
          },
          uri: {
            type: "string",
            description: "A URL standing in for the location (online events).",
            format: "uri",
          },
        },
      },
      mediaView: {
        type: "object",
        description:
          "One entry of the calendar event's media array, with a URL the blob can be fetched from.",
        required: ["role", "url", "cid", "mimeType"],
        properties: {
          role: {
            type: "string",
            description: "What the image is for.",
            knownValues: ["thumbnail", "header"],
          },
          url: {
            type: "string",
            description: "Where to load the image from.",
            format: "uri",
          },
          cid: {
            type: "string",
            description: "CID of the blob in the publisher's repo.",
            format: "cid",
          },
          mimeType: {
            type: "string",
          },
          size: {
            type: "integer",
            description: "Blob size in bytes.",
            minimum: 0,
          },
          width: {
            type: "integer",
            minimum: 1,
          },
          height: {
            type: "integer",
            minimum: 1,
          },
          alt: {
            type: "string",
          },
        },
      },
      uriView: {
        type: "object",
        required: ["uri"],
        properties: {
          uri: {
            type: "string",
            format: "uri",
          },
          name: {
            type: "string",
            description: "The display name of the URI.",
          },
        },
      },
      rsvpCounts: {
        type: "object",
        required: ["going", "interested", "notGoing"],
        properties: {
          going: {
            type: "integer",
            minimum: 0,
          },
          interested: {
            type: "integer",
            minimum: 0,
          },
          notGoing: {
            type: "integer",
            minimum: 0,
          },
        },
      },
      rsvpView: {
        type: "object",
        description:
          "A community.lexicon.calendar.rsvp on an event, with its author.",
        required: [
          "uri",
          "status",
          "did",
          "handle",
          "displayName",
          "createdAt",
        ],
        properties: {
          uri: {
            type: "string",
            description: "AT-URI of the rsvp record.",
            format: "at-uri",
          },
          cid: {
            type: "string",
            format: "cid",
          },
          status: {
            type: "string",
            knownValues: [
              "community.lexicon.calendar.rsvp#going",
              "community.lexicon.calendar.rsvp#interested",
              "community.lexicon.calendar.rsvp#notgoing",
            ],
          },
          did: {
            type: "string",
            format: "did",
          },
          handle: {
            type: "string",
          },
          displayName: {
            type: "string",
          },
          avatar: {
            type: "string",
            format: "uri",
          },
          createdAt: {
            type: "string",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyEventGetEvent: {
    lexicon: 1,
    id: "app.rocksky.event.getEvent",
    defs: {
      main: {
        type: "query",
        description:
          "Get a music event by the AT-URI of either its calendar event record or its app.rocksky.event.music record.",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description:
                "AT-URI of the community.lexicon.calendar.event or app.rocksky.event.music record.",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.event.defs#eventView",
          },
        },
      },
    },
  },
  AppRockskyEventGetEventRsvps: {
    lexicon: 1,
    id: "app.rocksky.event.getEventRsvps",
    defs: {
      main: {
        type: "query",
        description: "List who responded to an event, most recent first.",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description:
                "AT-URI of the community.lexicon.calendar.event or app.rocksky.event.music record.",
              format: "at-uri",
            },
            status: {
              type: "string",
              description: "Only responses with this status.",
              knownValues: [
                "community.lexicon.calendar.rsvp#going",
                "community.lexicon.calendar.rsvp#interested",
                "community.lexicon.calendar.rsvp#notgoing",
              ],
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
              default: 50,
            },
            offset: {
              type: "integer",
              minimum: 0,
              default: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["rsvps"],
            properties: {
              rsvps: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.event.defs#rsvpView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyEventGetEvents: {
    lexicon: 1,
    id: "app.rocksky.event.getEvents",
    defs: {
      main: {
        type: "query",
        description:
          "List indexed music events, soonest first. Without a time window only unexpired events are returned: those ending (or, with no end, starting) today or later, plus undated ones.",
        parameters: {
          type: "params",
          properties: {
            artist: {
              type: "string",
              description:
                "Only events this artist plays: the artist's AT-URI, id or sha256.",
            },
            did: {
              type: "string",
              description: "Only events published by this repo.",
              format: "did",
            },
            personalized: {
              type: "boolean",
              description: "Only show artists the viewer has listened to when at least five upcoming events match. Otherwise show all events.",
            },
            rsvpBy: {
              type: "string",
              description:
                "Only events this DID has RSVP'd to (going or interested).",
              format: "did",
            },
            kind: {
              type: "string",
              description: "Only events of this kind (concert, festival...).",
            },
            genre: {
              type: "string",
              description:
                "Only events whose genre matches (case-insensitive).",
            },
            from: {
              type: "string",
              description:
                "Only events that end at or after this time. Defaults to the start of today (UTC) when neither `to` nor `includePast` is given.",
              format: "datetime",
            },
            to: {
              type: "string",
              description: "Only events that start at or before this time.",
              format: "datetime",
            },
            includePast: {
              type: "boolean",
              description:
                "Return past events too, most recent first, instead of upcoming ones.",
            },
            limit: {
              type: "integer",
              description: "The maximum number of events to return.",
              maximum: 100,
              minimum: 1,
              default: 20,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination.",
              minimum: 0,
              default: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["events"],
            properties: {
              events: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.event.defs#eventView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyEventMusic: {
    lexicon: 1,
    id: "app.rocksky.event.music",
    defs: {
      main: {
        type: "record",
        description:
          "Marks a community.lexicon.calendar.event as a music event (concert, festival, club night...) and links it to the artists performing. The calendar event carries the name, dates and venue; this record carries what is specific to music. Rocksky only indexes calendar events that have one of these attached.",
        key: "tid",
        record: {
          type: "object",
          required: ["subject", "artists", "createdAt"],
          properties: {
            subject: {
              type: "ref",
              description:
                "Strong reference (AT-URI + CID) to the community.lexicon.calendar.event record this annotates.",
              ref: "lex:com.atproto.repo.strongRef",
            },
            kind: {
              type: "string",
              description: "What sort of music event this is.",
              maxLength: 64,
              knownValues: [
                "concert",
                "festival",
                "club-night",
                "dj-set",
                "livestream",
                "release-party",
                "listening-party",
              ],
            },
            artists: {
              type: "array",
              description: "The lineup, in billing order.",
              items: {
                type: "ref",
                ref: "lex:app.rocksky.event.music#artist",
              },
            },
            genre: {
              type: "string",
              description: "The main genre of the event.",
              maxLength: 128,
            },
            tags: {
              type: "array",
              description: "Free-form tags (sub-genres, scene, tour name...).",
              items: {
                type: "string",
                maxLength: 128,
              },
            },
            externalIds: {
              type: "ref",
              description:
                "Identifiers of the same event on ticketing and event-listing services.",
              ref: "lex:app.rocksky.event.music#externalIds",
            },
            ticketsUrl: {
              type: "string",
              description: "Where tickets can be bought.",
              format: "uri",
            },
            imageUrl: {
              type: "string",
              description: "Poster or banner image of the event.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description:
                "Client-declared timestamp when this record was created.",
              format: "datetime",
            },
          },
        },
      },
      artist: {
        type: "object",
        description: "An artist on the lineup.",
        required: ["name"],
        properties: {
          name: {
            type: "string",
            description: "The artist name as billed.",
            minLength: 1,
            maxLength: 256,
          },
          uri: {
            type: "string",
            description:
              "AT-URI of the app.rocksky.artist record, when the artist is known to Rocksky.",
            format: "at-uri",
          },
          mbid: {
            type: "string",
            description: "MusicBrainz artist id.",
          },
          role: {
            type: "string",
            description: "The artist's billing on this event.",
            maxLength: 64,
            knownValues: [
              "headliner",
              "support",
              "opener",
              "dj",
              "special-guest",
              "performer",
            ],
          },
          stage: {
            type: "string",
            description:
              "The stage the artist plays on, for multi-stage events such as festivals.",
            maxLength: 256,
          },
          startsAt: {
            type: "string",
            description: "When this artist's set starts.",
            format: "datetime",
          },
        },
      },
      externalIds: {
        type: "object",
        description: "Identifiers of the event on other services.",
        properties: {
          ticketmaster: {
            type: "string",
          },
          songkick: {
            type: "string",
          },
          musicbrainz: {
            type: "string",
          },
          bandsintown: {
            type: "string",
          },
          residentAdvisor: {
            type: "string",
          },
          setlistfm: {
            type: "string",
          },
          dice: {
            type: "string",
          },
          eventbrite: {
            type: "string",
          },
        },
      },
    },
  },
  AppRockskyEventCreateEvent: {
    "lexicon": 1,
    "id": "app.rocksky.event.createEvent",
    "defs": {
      "main": {
        "type": "procedure",
        "description": "Publish a calendar event and its music lineup together as the authenticated organizer.",
        "input": {
          "encoding": "application/json",
          "schema": {
            "type": "object",
            "required": [
              "name",
              "kind",
              "mode",
              "status",
              "startsAt",
              "artists"
            ],
            "properties": {
              "name": {
                "type": "string",
                "maxLength": 256
              },
              "description": {
                "type": "string",
                "maxLength": 5000
              },
              "kind": {
                "type": "string",
                "maxLength": 64
              },
              "mode": {
                "type": "string",
                "maxLength": 16
              },
              "status": {
                "type": "string",
                "maxLength": 32
              },
              "genre": {
                "type": "string",
                "maxLength": 128
              },
              "startsAt": {
                "type": "string",
                "format": "datetime"
              },
              "endsAt": {
                "type": "string",
                "format": "datetime"
              },
              "venue": {
                "type": "string",
                "maxLength": 256
              },
              "street": {
                "type": "string",
                "maxLength": 256
              },
              "locality": {
                "type": "string",
                "maxLength": 128
              },
              "region": {
                "type": "string",
                "maxLength": 128
              },
              "country": {
                "type": "string",
                "maxLength": 2
              },
              "postalCode": {
                "type": "string",
                "maxLength": 32
              },
              "latitude": {
                "type": "string",
                "maxLength": 24
              },
              "longitude": {
                "type": "string",
                "maxLength": 24
              },
              "streamUrl": {
                "type": "string",
                "maxLength": 2048
              },
              "website": {
                "type": "string",
                "maxLength": 2048
              },
              "ticketsUrl": {
                "type": "string",
                "maxLength": 2048
              },
              "imageUrl": {
                "type": "string",
                "maxLength": 2048
              },
              "poster": {
                "type": "string",
                "maxLength": 76000,
                "description": "Base64 JPEG for the calendar poster. Mutually exclusive with imageUrl."
              },
              "posterAlt": {
                "type": "string",
                "maxLength": 256
              },
              "ticketmaster": {
                "type": "string",
                "maxLength": 128
              },
              "artists": {
                "type": "array",
                "minLength": 1,
                "maxLength": 50,
                "items": {
                  "type": "ref",
                  "ref": "app.rocksky.event.music#artist"
                }
              }
            }
          }
        },
        "output": {
          "encoding": "application/json",
          "schema": {
            "type": "object",
            "required": [
              "uri",
              "musicUri"
            ],
            "properties": {
              "uri": {
                "type": "string",
                "format": "at-uri"
              },
              "musicUri": {
                "type": "string",
                "format": "at-uri"
              }
            }
          }
        }
      }
    }
  },
  AppRockskyEventDeleteEvent: {
    "lexicon": 1,
    "id": "app.rocksky.event.deleteEvent",
    "defs": {
      "main": {
        "type": "procedure",
        "description": "Remove the authenticated organizer's calendar event and music lineup from their repository and Rocksky.",
        "input": {
          "encoding": "application/json",
          "schema": {
            "type": "object",
            "required": [
              "uri"
            ],
            "properties": {
              "uri": {
                "type": "string",
                "format": "at-uri"
              }
            }
          }
        },
        "output": {
          "encoding": "application/json",
          "schema": {
            "type": "object",
            "required": [
              "uri"
            ],
            "properties": {
              "uri": {
                "type": "string",
                "format": "at-uri"
              }
            }
          }
        }
      }
    }
  },
  AppRockskyEventPutRsvp: {
    lexicon: 1,
    id: "app.rocksky.event.putRsvp",
    defs: {
      main: {
        type: "procedure",
        description:
          "Set the authenticated user's RSVP on an event. Reuses their existing RSVP record.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["uri", "status"],
            properties: {
              uri: {
                type: "string",
                format: "at-uri",
                description: "The calendar or music event URI.",
              },
              status: {
                type: "string",
                knownValues: [
                  "community.lexicon.calendar.rsvp#going",
                  "community.lexicon.calendar.rsvp#interested",
                  "community.lexicon.calendar.rsvp#notgoing",
                ],
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["uri", "status"],
            properties: {
              uri: {
                type: "string",
                format: "at-uri",
                description: "The RSVP record URI.",
              },
              status: {
                type: "string",
                knownValues: [
                  "community.lexicon.calendar.rsvp#going",
                  "community.lexicon.calendar.rsvp#interested",
                  "community.lexicon.calendar.rsvp#notgoing",
                ],
              },
            },
          },
        },
      },
    },
  },
  AppRockskyFeedDefs: {
    lexicon: 1,
    id: "app.rocksky.feed.defs",
    defs: {
      searchResultsView: {
        type: "object",
        properties: {
          hits: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#searchHit",
            },
          },
          processingTimeMs: {
            type: "integer",
          },
          limit: {
            type: "integer",
          },
          offset: {
            type: "integer",
          },
          estimatedTotalHits: {
            type: "integer",
          },
        },
      },
      storyView: {
        type: "object",
        properties: {
          album: {
            type: "string",
          },
          albumArt: {
            type: "string",
            format: "uri",
          },
          albumArtist: {
            type: "string",
          },
          albumUri: {
            type: "string",
            format: "at-uri",
          },
          artist: {
            type: "string",
          },
          artistUri: {
            type: "string",
            format: "at-uri",
          },
          avatar: {
            type: "string",
            format: "uri",
          },
          createdAt: {
            type: "string",
          },
          did: {
            type: "string",
            format: "at-identifier",
          },
          handle: {
            type: "string",
          },
          id: {
            type: "string",
          },
          title: {
            type: "string",
          },
          trackId: {
            type: "string",
          },
          trackUri: {
            type: "string",
            format: "at-uri",
          },
          uri: {
            type: "string",
            format: "at-uri",
          },
          liked: {
            type: "boolean",
          },
          likesCount: {
            type: "integer",
          },
        },
      },
      storiesView: {
        type: "object",
        properties: {
          stories: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#storyView",
            },
          },
        },
      },
      feedGeneratorsView: {
        type: "object",
        properties: {
          feeds: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#feedGeneratorView",
            },
          },
        },
      },
      feedGeneratorView: {
        type: "object",
        properties: {
          id: {
            type: "string",
          },
          name: {
            type: "string",
          },
          description: {
            type: "string",
          },
          uri: {
            type: "string",
            format: "at-uri",
          },
          avatar: {
            type: "string",
            format: "uri",
          },
          creator: {
            type: "ref",
            ref: "lex:app.rocksky.actor.defs#profileViewBasic",
          },
          did: {
            type: "string",
          },
        },
        nullable: ["avatar", "description"],
      },
      feedUriView: {
        type: "object",
        properties: {
          uri: {
            type: "string",
            description: "The feed URI.",
            format: "at-uri",
          },
        },
      },
      feedItemView: {
        type: "object",
        properties: {
          scrobble: {
            type: "ref",
            ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
          },
        },
      },
      feedView: {
        type: "object",
        properties: {
          feed: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#feedItemView",
            },
          },
          cursor: {
            type: "string",
            description: "The pagination cursor for the next set of results.",
          },
          scrobbles: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
            },
            description:
              "Legacy empty-array error fallback; successful responses use feed.",
          },
        },
      },
      recommendationView: {
        type: "object",
        properties: {
          title: {
            type: "string",
          },
          artist: {
            type: "string",
          },
          album: {
            type: "string",
          },
          albumArt: {
            type: "string",
            format: "uri",
          },
          trackUri: {
            type: "string",
            format: "at-uri",
          },
          artistUri: {
            type: "string",
            format: "at-uri",
          },
          albumUri: {
            type: "string",
            format: "at-uri",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          source: {
            type: "string",
            description: "neighbour | social | serendipity",
          },
          likesCount: {
            type: "integer",
          },
        },
      },
      recommendationsView: {
        type: "object",
        properties: {
          recommendations: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#recommendationView",
            },
          },
          cursor: {
            type: "string",
          },
        },
      },
      recommendedArtistView: {
        type: "object",
        properties: {
          id: {
            type: "string",
          },
          uri: {
            type: "string",
            format: "at-uri",
          },
          name: {
            type: "string",
          },
          picture: {
            type: "string",
            format: "uri",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          source: {
            type: "string",
            description: "neighbour | social | serendipity",
          },
        },
      },
      recommendedArtistsView: {
        type: "object",
        properties: {
          artists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#recommendedArtistView",
            },
          },
          cursor: {
            type: "string",
          },
        },
      },
      recommendedAlbumView: {
        type: "object",
        properties: {
          id: {
            type: "string",
          },
          uri: {
            type: "string",
            format: "at-uri",
          },
          title: {
            type: "string",
          },
          artist: {
            type: "string",
          },
          artistUri: {
            type: "string",
            format: "at-uri",
          },
          year: {
            type: "integer",
          },
          albumArt: {
            type: "string",
            format: "uri",
          },
          source: {
            type: "string",
            description: "known-artist | new-artist | serendipity",
          },
        },
      },
      recommendedAlbumsView: {
        type: "object",
        properties: {
          albums: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.feed.defs#recommendedAlbumView",
            },
          },
          cursor: {
            type: "string",
          },
        },
      },
      searchFederation: {
        type: "object",
        properties: {
          indexUid: {
            type: "string",
          },
        },
      },
      searchHit: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the song.",
          },
          title: {
            type: "string",
            description: "The title of the song.",
          },
          artist: {
            type: "string",
            description: "The artist of the song.",
          },
          albumArtist: {
            type: "string",
            description: "The artist of the album the song belongs to.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the album art image.",
            format: "uri",
          },
          uri: {
            type: "string",
            description: "The URI of the song.",
            format: "at-uri",
          },
          album: {
            type: "string",
            description: "The album of the song.",
          },
          duration: {
            type: "integer",
            description: "The duration of the song in milliseconds.",
          },
          trackNumber: {
            type: "integer",
            description: "The track number of the song in the album.",
          },
          discNumber: {
            type: "integer",
            description: "The disc number of the song in the album.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the song has been played.",
            minimum: 0,
          },
          likesCount: {
            type: "integer",
            description: "The number of users who have loved this song.",
            minimum: 0,
          },
          liked: {
            type: "boolean",
            description:
              "Whether the authenticated user has loved this song. False when unauthenticated.",
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the song.",
            minimum: 0,
          },
          albumUri: {
            type: "string",
            description: "The URI of the album the song belongs to.",
            format: "at-uri",
          },
          artistUri: {
            type: "string",
            description: "The URI of the artist of the song.",
            format: "at-uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the song.",
          },
          mbid: {
            type: "string",
            description: "The MusicBrainz ID of the song.",
          },
          isrc: {
            type: "string",
            description:
              "The International Standard Recording Code (ISRC) of the song.",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
            description: "The timestamp when the song was created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
          },
          mbId: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          lyrics: {
            type: "string",
          },
          composer: {
            type: "string",
          },
          genre: {
            type: "string",
          },
          label: {
            type: "string",
          },
          copyrightMessage: {
            type: "string",
          },
          key: {
            type: "string",
          },
          acoustidFingerprint: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
          year: {
            type: "integer",
            description: "The year the album was released.",
          },
          releaseDate: {
            type: "string",
            description: "The release date of the album.",
          },
          discogsReleaseId: {
            type: "string",
          },
          name: {
            type: "string",
            description: "The name of the artist.",
          },
          picture: {
            type: "string",
            description: "The picture of the artist.",
          },
          biography: {
            type: "string",
          },
          born: {
            type: "string",
            format: "datetime",
          },
          bornIn: {
            type: "string",
          },
          died: {
            type: "string",
            format: "datetime",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          curatorDid: {
            type: "string",
            description: "The DID of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorHandle: {
            type: "string",
            description: "The handle of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorName: {
            type: "string",
            description: "The name of the curator of the playlist.",
          },
          curatorAvatarUrl: {
            type: "string",
            description: "The URL of the avatar image of the curator.",
            format: "uri",
          },
          description: {
            type: "string",
            description: "A description of the playlist.",
          },
          coverImageUrl: {
            type: "string",
            description: "The URL of the cover image for the playlist.",
            format: "uri",
          },
          trackCount: {
            type: "integer",
            description: "The number of tracks in the playlist.",
            minimum: 0,
          },
          trackArts: {
            type: "array",
            description:
              "Album-art URLs of up to four of the playlist's tracks, for rendering a cover mosaic when the playlist has no picture of its own.",
            items: {
              type: "string",
              format: "uri",
            },
          },
          curatorDId: {
            type: "string",
          },
          did: {
            type: "string",
            description: "The DID of the actor.",
          },
          handle: {
            type: "string",
            description: "The handle of the actor.",
          },
          displayName: {
            type: "string",
            description: "The display name of the actor.",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
            format: "uri",
          },
          _federation: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#searchFederation",
          },
        },
        nullable: [
          "acoustidFingerprint",
          "albumArt",
          "albumUri",
          "appleMusicLink",
          "artistUri",
          "avatar",
          "biography",
          "born",
          "bornIn",
          "composer",
          "copyrightMessage",
          "coverImageUrl",
          "died",
          "discNumber",
          "discogsReleaseId",
          "displayName",
          "genre",
          "genres",
          "isrc",
          "key",
          "label",
          "lyrics",
          "mbId",
          "picture",
          "releaseDate",
          "spotifyLink",
          "tidalLink",
          "trackNumber",
          "uri",
          "xataVersion",
          "year",
          "youtubeLink",
        ],
      },
    },
  },
  AppRockskyFeedDescribeFeedGenerator: {
    lexicon: 1,
    id: "app.rocksky.feed.describeFeedGenerator",
    defs: {
      main: {
        type: "query",
        description: "Get information about a feed generator",
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              did: {
                type: "string",
                description: "The DID of the feed generator.",
                format: "at-identifier",
              },
              feeds: {
                type: "array",
                description:
                  "List of feed URIs generated by this feed generator.",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.feed.defs#feedUriView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyFeedGenerator: {
    lexicon: 1,
    id: "app.rocksky.feed.generator",
    defs: {
      main: {
        type: "record",
        description:
          "Record declaring of the existence of a feed generator, and containing metadata about it. The record can exist in any repository.",
        key: "tid",
        record: {
          type: "object",
          required: ["did", "displayName", "createdAt"],
          properties: {
            did: {
              type: "string",
              format: "did",
            },
            avatar: {
              type: "blob",
              accept: ["image/png", "image/jpeg"],
              maxSize: 1000000,
            },
            displayName: {
              type: "string",
              maxGraphemes: 24,
              maxLength: 240,
            },
            description: {
              type: "string",
              maxGraphemes: 300,
              maxLength: 3000,
            },
            createdAt: {
              type: "string",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyFeedGetAlbumRecommendations: {
    lexicon: 1,
    id: "app.rocksky.feed.getAlbumRecommendations",
    defs: {
      main: {
        type: "query",
        description: "Get personalised album recommendations for a user",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "DID or handle of the user to recommend for.",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#recommendedAlbumsView",
          },
        },
      },
    },
  },
  AppRockskyFeedGetArtistRecommendations: {
    lexicon: 1,
    id: "app.rocksky.feed.getArtistRecommendations",
    defs: {
      main: {
        type: "query",
        description: "Get personalised artist recommendations for a user",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "DID or handle of the user to recommend for.",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#recommendedArtistsView",
          },
        },
      },
    },
  },
  AppRockskyFeedGetFeed: {
    lexicon: 1,
    id: "app.rocksky.feed.getFeed",
    defs: {
      main: {
        type: "query",
        description: "Get the feed by uri",
        parameters: {
          type: "params",
          required: ["feed"],
          properties: {
            feed: {
              type: "string",
              description: "The feed URI.",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of scrobbles to return",
              minimum: 1,
            },
            cursor: {
              type: "string",
              description: "The cursor for pagination",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#feedView",
          },
        },
      },
    },
  },
  AppRockskyFeedGetFeedGenerator: {
    lexicon: 1,
    id: "app.rocksky.feed.getFeedGenerator",
    defs: {
      main: {
        type: "query",
        description: "Get information about a feed generator",
        parameters: {
          type: "params",
          required: ["feed"],
          properties: {
            feed: {
              type: "string",
              description: "AT-URI of the feed generator record.",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              view: {
                type: "ref",
                ref: "lex:app.rocksky.feed.defs#feedGeneratorView",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyFeedGetFeedGenerators: {
    lexicon: 1,
    id: "app.rocksky.feed.getFeedGenerators",
    defs: {
      main: {
        type: "query",
        description: "Get all feed generators",
        parameters: {
          type: "params",
          properties: {
            size: {
              type: "integer",
              description: "The maximum number of feed generators to return.",
              minimum: 1,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#feedGeneratorsView",
          },
        },
      },
    },
  },
  AppRockskyFeedGetFeedSkeleton: {
    lexicon: 1,
    id: "app.rocksky.feed.getFeedSkeleton",
    defs: {
      main: {
        type: "query",
        description: "Get the feed by uri",
        parameters: {
          type: "params",
          required: ["feed"],
          properties: {
            feed: {
              type: "string",
              description: "The feed URI.",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of scrobbles to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            cursor: {
              type: "string",
              description: "The pagination cursor.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              scrobbles: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "The pagination cursor for the next set of results.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyFeedGetRecommendations: {
    lexicon: 1,
    id: "app.rocksky.feed.getRecommendations",
    defs: {
      main: {
        type: "query",
        description: "Get personalised track recommendations for a user",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "DID or handle of the user to recommend for.",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#recommendationsView",
          },
        },
      },
    },
  },
  AppRockskyFeedGetStories: {
    lexicon: 1,
    id: "app.rocksky.feed.getStories",
    defs: {
      main: {
        type: "query",
        description: "Get all currently playing tracks by users",
        parameters: {
          type: "params",
          properties: {
            size: {
              type: "integer",
              description: "The maximum number of stories to return.",
              minimum: 1,
            },
            feed: {
              type: "string",
              description: "The feed URI to filter stories by.",
              format: "at-uri",
            },
            following: {
              type: "boolean",
              description:
                "If true, only return stories from users the viewer follows. Requires authentication.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#storiesView",
          },
        },
      },
    },
  },
  AppRockskyFeedSearch: {
    lexicon: 1,
    id: "app.rocksky.feed.search",
    defs: {
      main: {
        type: "query",
        description: "Search for content in the feed",
        parameters: {
          type: "params",
          required: ["query"],
          properties: {
            query: {
              type: "string",
              description: "The search query string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.feed.defs#searchResultsView",
          },
        },
      },
    },
  },
  AppRockskyGraphDefs: {
    lexicon: 1,
    id: "app.rocksky.graph.defs",
    defs: {
      notFoundActor: {
        type: "object",
        description: "indicates that a handle or DID could not be resolved",
        required: ["actor", "notFound"],
        properties: {
          actor: {
            type: "string",
            format: "at-identifier",
          },
          notFound: {
            type: "boolean",
          },
        },
      },
      relationship: {
        type: "object",
        required: ["did"],
        properties: {
          did: {
            type: "string",
            format: "did",
          },
          following: {
            type: "string",
            description:
              "if the actor follows this DID, this is the AT-URI of the follow record",
            format: "at-uri",
          },
          followedBy: {
            type: "string",
            description:
              "if the actor is followed by this DID, contains the AT-URI of the follow record",
            format: "at-uri",
          },
        },
      },
    },
  },
  AppRockskyGraphFollow: {
    lexicon: 1,
    id: "app.rocksky.graph.follow",
    defs: {
      main: {
        type: "record",
        description:
          "Record declaring a social 'follow' relationship of another account.",
        key: "tid",
        record: {
          type: "object",
          required: ["createdAt", "subject"],
          properties: {
            createdAt: {
              type: "string",
              format: "datetime",
            },
            subject: {
              type: "string",
              format: "did",
            },
            via: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
          },
        },
      },
    },
  },
  AppRockskyGraphFollowAccount: {
    lexicon: 1,
    id: "app.rocksky.graph.followAccount",
    defs: {
      main: {
        type: "procedure",
        description:
          "Creates a 'follow' relationship from the authenticated account to a specified account.",
        parameters: {
          type: "params",
          required: ["account"],
          properties: {
            account: {
              type: "string",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["subject", "followers"],
            properties: {
              subject: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#profileViewBasic",
              },
              followers: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#profileViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyGraphGetFollowers: {
    lexicon: 1,
    id: "app.rocksky.graph.getFollowers",
    defs: {
      main: {
        type: "query",
        description:
          "Enumerates accounts which follow a specified account (actor).",
        parameters: {
          type: "params",
          required: ["actor"],
          properties: {
            actor: {
              type: "string",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
              default: 50,
            },
            dids: {
              type: "array",
              description:
                "If provided, filters the followers to only include those with DIDs in this list.",
              items: {
                type: "string",
                format: "did",
              },
            },
            cursor: {
              type: "string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["subject", "followers"],
            properties: {
              subject: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#profileViewBasic",
              },
              followers: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#profileViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
              count: {
                type: "integer",
                description: "The total number of followers.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyGraphGetFollows: {
    lexicon: 1,
    id: "app.rocksky.graph.getFollows",
    defs: {
      main: {
        type: "query",
        description:
          "Enumerates accounts which a specified account (actor) follows.",
        parameters: {
          type: "params",
          required: ["actor"],
          properties: {
            actor: {
              type: "string",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
              default: 50,
            },
            dids: {
              type: "array",
              description:
                "If provided, filters the follows to only include those with DIDs in this list.",
              items: {
                type: "string",
                format: "did",
              },
            },
            cursor: {
              type: "string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["subject", "follows"],
            properties: {
              subject: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#profileViewBasic",
              },
              follows: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#profileViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
              count: {
                type: "integer",
                description: "The total number of follows.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyGraphGetKnownFollowers: {
    lexicon: 1,
    id: "app.rocksky.graph.getKnownFollowers",
    defs: {
      main: {
        type: "query",
        description:
          "Enumerates accounts which follow a specified account (actor) and are followed by the viewer.",
        parameters: {
          type: "params",
          required: ["actor"],
          properties: {
            actor: {
              type: "string",
              format: "at-identifier",
            },
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
              default: 50,
            },
            cursor: {
              type: "string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["subject", "followers"],
            properties: {
              subject: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#profileViewBasic",
              },
              followers: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#profileViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyGraphUnfollowAccount: {
    lexicon: 1,
    id: "app.rocksky.graph.unfollowAccount",
    defs: {
      main: {
        type: "procedure",
        description:
          "Removes a 'follow' relationship from the authenticated account to a specified account.",
        parameters: {
          type: "params",
          required: ["account"],
          properties: {
            account: {
              type: "string",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["subject", "followers"],
            properties: {
              subject: {
                type: "ref",
                ref: "lex:app.rocksky.actor.defs#profileViewBasic",
              },
              followers: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.actor.defs#profileViewBasic",
                },
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryCreatePlaylist: {
    lexicon: 1,
    id: "app.rocksky.library.createPlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new playlist.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["name"],
            properties: {
              name: {
                type: "string",
                description: "The playlist name.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              playlist: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic playlist payload from Navidrome. Its provider-defined fields are preserved.",
              },
              atprotoError: {
                type: "string",
                description:
                  "Non-fatal AT Protocol playlist mirror error, when available.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryDeleteAlbum: {
    lexicon: 1,
    id: "app.rocksky.library.deleteAlbum",
    defs: {
      main: {
        type: "procedure",
        description:
          "Delete an uploaded album owned by the authenticated user. Removes every upload the user owns for the album (storage objects + library entries); shared album/track metadata and scrobble history are preserved.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description:
                  "The album id (album xata_id, as exposed by the library API).",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["status", "deleted"],
            properties: {
              status: {
                type: "string",
                description: 'Always "ok" on success.',
              },
              deleted: {
                type: "integer",
                description: "Number of uploads deleted for the album.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryDeletePlaylist: {
    lexicon: 1,
    id: "app.rocksky.library.deletePlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Delete a playlist.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description: "The playlist id to delete.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              atprotoError: {
                type: "string",
                description:
                  "Non-fatal AT Protocol playlist mirror error, when available.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryDeleteSong: {
    lexicon: 1,
    id: "app.rocksky.library.deleteSong",
    defs: {
      main: {
        type: "procedure",
        description:
          "Delete an uploaded song owned by the authenticated user. Removes the user's upload (storage object + library entry); the shared track metadata and scrobble history are preserved.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description:
                  "The song id (track xata_id, as exposed by the library API).",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["status", "deleted"],
            properties: {
              status: {
                type: "string",
                description: 'Always "ok" on success.',
              },
              deleted: {
                type: "integer",
                description: "Number of uploads deleted (0 or 1).",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetAlbum: {
    lexicon: 1,
    id: "app.rocksky.library.getAlbum",
    defs: {
      main: {
        type: "query",
        description: "Get details for an album, including a list of songs.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The album id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              album: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic album payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetAlbumInfo: {
    lexicon: 1,
    id: "app.rocksky.library.getAlbumInfo",
    defs: {
      main: {
        type: "query",
        description: "Get album notes, images and similar info.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The album id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              albumInfo: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic albumInfo payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetAlbumList: {
    lexicon: 1,
    id: "app.rocksky.library.getAlbumList",
    defs: {
      main: {
        type: "query",
        description: "Get a list of albums by various criteria.",
        parameters: {
          type: "params",
          required: ["type"],
          properties: {
            type: {
              type: "string",
              description:
                "List type: newest, alphabeticalByName, alphabeticalByArtist, random, recent, byYear, byGenre, starred.",
            },
            size: {
              type: "integer",
              description: "Number of albums to return (max 500).",
            },
            offset: {
              type: "integer",
              description: "Offset for pagination.",
              minimum: 0,
            },
            fromYear: {
              type: "integer",
              description: "First year in a byYear range.",
            },
            toYear: {
              type: "integer",
              description: "Last year in a byYear range.",
            },
            genre: {
              type: "string",
              description: "Genre name when type is byGenre.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              albumList2: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic albumList2 payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetArtist: {
    lexicon: 1,
    id: "app.rocksky.library.getArtist",
    defs: {
      main: {
        type: "query",
        description: "Get details for an artist, including a list of albums.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The artist id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              artist: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic artist payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetArtistInfo: {
    lexicon: 1,
    id: "app.rocksky.library.getArtistInfo",
    defs: {
      main: {
        type: "query",
        description: "Get artist biography, images and similar artists.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The artist id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              artistInfo2: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic artistInfo2 payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetArtists: {
    lexicon: 1,
    id: "app.rocksky.library.getArtists",
    defs: {
      main: {
        type: "query",
        description: "Get all artists in the library, indexed alphabetically.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              artists: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic artists payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetCoverArtUrl: {
    lexicon: 1,
    id: "app.rocksky.library.getCoverArtUrl",
    defs: {
      main: {
        type: "query",
        description: "Get a cover-art URL for an album, artist or song.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The cover-art id (album, artist or song).",
            },
            size: {
              type: "integer",
              description: "Requested square size in pixels.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["url"],
            properties: {
              url: {
                type: "string",
                description: "The resolved media or cover-art URL.",
                format: "uri",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetDownloadUrl: {
    lexicon: 1,
    id: "app.rocksky.library.getDownloadUrl",
    defs: {
      main: {
        type: "query",
        description: "Get a download URL for a song.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The song id.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["url"],
            properties: {
              url: {
                type: "string",
                description: "The resolved media or cover-art URL.",
                format: "uri",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetGenres: {
    lexicon: 1,
    id: "app.rocksky.library.getGenres",
    defs: {
      main: {
        type: "query",
        description: "Get all genres in the library.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              genres: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic genres payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetIndexes: {
    lexicon: 1,
    id: "app.rocksky.library.getIndexes",
    defs: {
      main: {
        type: "query",
        description: "Get an indexed list of all artists.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              indexes: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic indexes payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetInternetRadioStations: {
    lexicon: 1,
    id: "app.rocksky.library.getInternetRadioStations",
    defs: {
      main: {
        type: "query",
        description: "Get all internet radio stations.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              internetRadioStations: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic internetRadioStations payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetLicense: {
    lexicon: 1,
    id: "app.rocksky.library.getLicense",
    defs: {
      main: {
        type: "query",
        description: "Get details about the software license.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              license: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic license payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetLyrics: {
    lexicon: 1,
    id: "app.rocksky.library.getLyrics",
    defs: {
      main: {
        type: "query",
        description: "Get lyrics for a song.",
        parameters: {
          type: "params",
          properties: {
            artist: {
              type: "string",
              description: "The artist name.",
            },
            title: {
              type: "string",
              description: "The song title.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              lyrics: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic lyrics payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetMusicDirectory: {
    lexicon: 1,
    id: "app.rocksky.library.getMusicDirectory",
    defs: {
      main: {
        type: "query",
        description: "Browse a music directory (artist, album or root).",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The directory id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              directory: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic directory payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetMusicFolders: {
    lexicon: 1,
    id: "app.rocksky.library.getMusicFolders",
    defs: {
      main: {
        type: "query",
        description: "Get all configured top-level music folders.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              musicFolders: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic musicFolders payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetNowPlaying: {
    lexicon: 1,
    id: "app.rocksky.library.getNowPlaying",
    defs: {
      main: {
        type: "query",
        description: "Get what the user is currently playing.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              nowPlaying: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic nowPlaying payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetPlayQueue: {
    lexicon: 1,
    id: "app.rocksky.library.getPlayQueue",
    defs: {
      main: {
        type: "query",
        description: "Get the saved play queue for the user.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              playQueue: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic playQueue payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetPlaylist: {
    lexicon: 1,
    id: "app.rocksky.library.getPlaylist",
    defs: {
      main: {
        type: "query",
        description: "Get a playlist and its entries.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The playlist id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              playlist: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic playlist payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetPlaylists: {
    lexicon: 1,
    id: "app.rocksky.library.getPlaylists",
    defs: {
      main: {
        type: "query",
        description: "Get all playlists owned by the user.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              playlists: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic playlists payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetRandomSongs: {
    lexicon: 1,
    id: "app.rocksky.library.getRandomSongs",
    defs: {
      main: {
        type: "query",
        description: "Get a list of random songs.",
        parameters: {
          type: "params",
          properties: {
            size: {
              type: "integer",
              description: "Number of songs to return (max 500).",
            },
            genre: {
              type: "string",
              description: "Only return songs in this genre.",
            },
            fromYear: {
              type: "integer",
              description: "Only return songs published after or in this year.",
            },
            toYear: {
              type: "integer",
              description:
                "Only return songs published before or in this year.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              randomSongs: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic randomSongs payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetScanStatus: {
    lexicon: 1,
    id: "app.rocksky.library.getScanStatus",
    defs: {
      main: {
        type: "query",
        description: "Get the current status of the media library scan.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              scanStatus: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic scanStatus payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetSimilarSongs: {
    lexicon: 1,
    id: "app.rocksky.library.getSimilarSongs",
    defs: {
      main: {
        type: "query",
        description: "Get songs similar to the given artist.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The artist, album or song id",
            },
            count: {
              type: "integer",
              description: "Number of songs to return.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              similarSongs2: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic similarSongs2 payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetSong: {
    lexicon: 1,
    id: "app.rocksky.library.getSong",
    defs: {
      main: {
        type: "query",
        description: "Get details for a single song.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The song id",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              song: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic song payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetSongsByGenre: {
    lexicon: 1,
    id: "app.rocksky.library.getSongsByGenre",
    defs: {
      main: {
        type: "query",
        description: "Get songs in a given genre.",
        parameters: {
          type: "params",
          required: ["genre"],
          properties: {
            genre: {
              type: "string",
              description: "The genre name.",
            },
            count: {
              type: "integer",
              description: "Number of songs to return (max 500).",
            },
            offset: {
              type: "integer",
              description: "Offset for pagination.",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              songsByGenre: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic songsByGenre payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetStarred: {
    lexicon: 1,
    id: "app.rocksky.library.getStarred",
    defs: {
      main: {
        type: "query",
        description: "Get starred songs, albums and artists.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              starred2: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic starred2 payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetStreamUrl: {
    lexicon: 1,
    id: "app.rocksky.library.getStreamUrl",
    defs: {
      main: {
        type: "query",
        description: "Get a playable stream URL for a song.",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The song id.",
            },
            maxBitRate: {
              type: "integer",
              description: "Maximum bitrate (kbps); 0 means no limit.",
            },
            format: {
              type: "string",
              description: "Preferred transcode format.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["url"],
            properties: {
              url: {
                type: "string",
                description: "The resolved media or cover-art URL.",
                format: "uri",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetTopSongs: {
    lexicon: 1,
    id: "app.rocksky.library.getTopSongs",
    defs: {
      main: {
        type: "query",
        description: "Get the top songs for an artist.",
        parameters: {
          type: "params",
          required: ["artist"],
          properties: {
            artist: {
              type: "string",
              description: "The artist name.",
            },
            count: {
              type: "integer",
              description: "Number of songs to return.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              topSongs: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic topSongs payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryGetUser: {
    lexicon: 1,
    id: "app.rocksky.library.getUser",
    defs: {
      main: {
        type: "query",
        description: "Get details about the authenticated user.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              user: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic user payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryPing: {
    lexicon: 1,
    id: "app.rocksky.library.ping",
    defs: {
      main: {
        type: "query",
        description: "Test connectivity with the server.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibrarySavePlayQueue: {
    lexicon: 1,
    id: "app.rocksky.library.savePlayQueue",
    defs: {
      main: {
        type: "procedure",
        description: "Save the play queue for the user.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              id: {
                type: "string",
                description: "Comma-separated song ids in the queue.",
              },
              current: {
                type: "string",
                description: "The id of the currently playing song.",
              },
              position: {
                type: "integer",
                description:
                  "Position within the current song, in milliseconds.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryScrobble: {
    lexicon: 1,
    id: "app.rocksky.library.scrobble",
    defs: {
      main: {
        type: "procedure",
        description: "Register a play (scrobble) for a song.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description: "The song id.",
              },
              time: {
                type: "integer",
                description: "Play time as a Unix timestamp in milliseconds.",
              },
              submission: {
                type: "boolean",
                description:
                  "True for a final submission, false for a now-playing update.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibrarySearch: {
    lexicon: 1,
    id: "app.rocksky.library.search",
    defs: {
      main: {
        type: "query",
        description: "Search for artists, albums and songs.",
        parameters: {
          type: "params",
          required: ["query"],
          properties: {
            query: {
              type: "string",
              description: "The search query.",
            },
            artistCount: {
              type: "integer",
              description: "Maximum number of artists to return.",
            },
            artistOffset: {
              type: "integer",
              description: "Artist result offset.",
              minimum: 0,
            },
            albumCount: {
              type: "integer",
              description: "Maximum number of albums to return.",
            },
            albumOffset: {
              type: "integer",
              description: "Album result offset.",
              minimum: 0,
            },
            songCount: {
              type: "integer",
              description: "Maximum number of songs to return.",
            },
            songOffset: {
              type: "integer",
              description: "Song result offset.",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              searchResult3: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic searchResult3 payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryStar: {
    lexicon: 1,
    id: "app.rocksky.library.star",
    defs: {
      main: {
        type: "procedure",
        description: "Star a song, album or artist.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description: "The song id to star.",
              },
              albumId: {
                type: "string",
                description: "An album id to star.",
              },
              artistId: {
                type: "string",
                description: "An artist id to star.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryStartScan: {
    lexicon: 1,
    id: "app.rocksky.library.startScan",
    defs: {
      main: {
        type: "query",
        description: "Initiate a rescan of the media library.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              scanStatus: {
                type: "unknown",
                description:
                  "Unmodified OpenSubsonic scanStatus payload from Navidrome. Its provider-defined fields are preserved.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryUnstar: {
    lexicon: 1,
    id: "app.rocksky.library.unstar",
    defs: {
      main: {
        type: "procedure",
        description: "Remove a star from a song, album or artist.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description: "The song id to unstar.",
              },
              albumId: {
                type: "string",
                description: "An album id to unstar.",
              },
              artistId: {
                type: "string",
                description: "An artist id to unstar.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryUpdateNowPlaying: {
    lexicon: 1,
    id: "app.rocksky.library.updateNowPlaying",
    defs: {
      main: {
        type: "procedure",
        description: "Update the now-playing song for the user.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["id"],
            properties: {
              id: {
                type: "string",
                description: "The song id.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLibraryUpdatePlaylist: {
    lexicon: 1,
    id: "app.rocksky.library.updatePlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Update an existing playlist.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["playlistId"],
            properties: {
              playlistId: {
                type: "string",
                description: "The playlist id to update.",
              },
              name: {
                type: "string",
                description: "New playlist name.",
              },
              comment: {
                type: "string",
                description: "New playlist comment.",
              },
              songIdToAdd: {
                type: "string",
                description: "A song id to add to the playlist.",
              },
              songIndexToRemove: {
                type: "integer",
                description: "A track index to remove from the playlist.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              status: {
                type: "string",
              },
              version: {
                type: "string",
              },
              type: {
                type: "string",
              },
              serverVersion: {
                type: "string",
              },
              openSubsonic: {
                type: "boolean",
              },
              atprotoError: {
                type: "string",
                description:
                  "Non-fatal AT Protocol playlist mirror error, when available.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyLikeDislikeShout: {
    lexicon: 1,
    id: "app.rocksky.like.dislikeShout",
    defs: {
      main: {
        type: "procedure",
        description: "Dislike a shout",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              uri: {
                type: "string",
                description: "The unique identifier of the shout to dislike",
                format: "at-uri",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyLikeDislikeSong: {
    lexicon: 1,
    id: "app.rocksky.like.dislikeSong",
    defs: {
      main: {
        type: "procedure",
        description: "Dislike a song",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              uri: {
                type: "string",
                description: "The unique identifier of the song to dislike",
                format: "at-uri",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.song.defs#songViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyLike: {
    lexicon: 1,
    id: "app.rocksky.like",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a like.",
        key: "tid",
        record: {
          type: "object",
          required: ["createdAt", "subject"],
          properties: {
            createdAt: {
              type: "string",
              description: "The date when the like was created.",
              format: "datetime",
            },
            subject: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
          },
        },
      },
    },
  },
  AppRockskyLikeLikeShout: {
    lexicon: 1,
    id: "app.rocksky.like.likeShout",
    defs: {
      main: {
        type: "procedure",
        description: "Like a shout",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              uri: {
                type: "string",
                description: "The unique identifier of the shout to like",
                format: "at-uri",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyLikeLikeSong: {
    lexicon: 1,
    id: "app.rocksky.like.likeSong",
    defs: {
      main: {
        type: "procedure",
        description: "Like a song",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              uri: {
                type: "string",
                description: "The unique identifier of the song to like",
                format: "at-uri",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.song.defs#songViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyMirrorDefs: {
    lexicon: 1,
    id: "app.rocksky.mirror.defs",
    defs: {
      mirrorSourceView: {
        type: "object",
        required: ["provider", "enabled", "hasCredentials"],
        properties: {
          provider: {
            type: "string",
            description: "One of: lastfm, listenbrainz, tealfm",
          },
          enabled: {
            type: "boolean",
            description:
              "Whether scrobbles from this source are being mirrored into Rocksky.",
          },
          pushEnabled: {
            type: "boolean",
            description:
              "Whether Rocksky scrobbles are mirrored out to this source. Enabled unless the user turned it off. teal.fm only.",
          },
          externalUsername: {
            type: "string",
            description:
              "Username on the external service (Last.fm / ListenBrainz). Null for Teal.fm.",
          },
          hasCredentials: {
            type: "boolean",
            description:
              "True when an API key is stored. Last.fm/ListenBrainz only; always false for Teal.fm.",
          },
          lastPolledAt: {
            type: "string",
            description:
              "The last time the mirror process successfully polled this source.",
            format: "datetime",
          },
          lastScrobbleSeenAt: {
            type: "string",
            description:
              "Watermark — scrobbles from the external service older than this are skipped.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyMirrorGetMirrorSources: {
    lexicon: 1,
    id: "app.rocksky.mirror.getMirrorSources",
    defs: {
      main: {
        type: "query",
        description:
          "Get the authenticated user's scrobble mirror sources (Last.fm, ListenBrainz, Teal.fm).",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["sources"],
            properties: {
              sources: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.mirror.defs#mirrorSourceView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyMirrorPutMirrorSource: {
    lexicon: 1,
    id: "app.rocksky.mirror.putMirrorSource",
    defs: {
      main: {
        type: "procedure",
        description:
          "Upsert a mirror source for the authenticated user. Toggling `enabled` notifies the mirror process over NATS so it can start/stop the per-user task without a restart.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["provider"],
            properties: {
              provider: {
                type: "string",
                description: "One of: lastfm, listenbrainz, tealfm",
              },
              enabled: {
                type: "boolean",
                description: "Enable or disable mirroring for this provider.",
              },
              pushEnabled: {
                type: "boolean",
                description:
                  "Enable or disable mirroring Rocksky scrobbles out to this provider. teal.fm only.",
              },
              externalUsername: {
                type: "string",
                description:
                  "External username (Last.fm / ListenBrainz). Required when enabling those providers. Ignored for Teal.fm.",
              },
              apiKey: {
                type: "string",
                description:
                  "API key / token to be encrypted at rest. Omit to leave the existing key unchanged. Pass an empty string to clear it.",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.mirror.defs#mirrorSourceView",
          },
        },
      },
    },
  },
  AppRockskyNotificationDefs: {
    lexicon: 1,
    id: "app.rocksky.notification.defs",
    defs: {
      notificationActor: {
        type: "object",
        description: "The user who triggered a notification.",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the actor.",
          },
          did: {
            type: "string",
            description: "The decentralized identifier of the actor.",
            format: "did",
          },
          handle: {
            type: "string",
            description: "The handle of the actor.",
            format: "at-identifier",
          },
          displayName: {
            type: "string",
            description: "The display name of the actor.",
          },
          avatar: {
            type: "string",
            description: "The URL of the actor's avatar image.",
            format: "uri",
          },
        },
      },
      notificationView: {
        type: "object",
        required: ["id", "type", "read", "createdAt"],
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the notification.",
          },
          type: {
            type: "string",
            description:
              "The notification type: like_scrobble, follow, comment_scrobble, comment_profile, reply, or react_comment.",
            knownValues: [
              "like_scrobble",
              "follow",
              "comment_scrobble",
              "comment_profile",
              "reply",
              "react_comment",
            ],
          },
          read: {
            type: "boolean",
            description: "Whether the notification has been viewed.",
          },
          createdAt: {
            type: "string",
            description: "When the notification was created.",
            format: "datetime",
          },
          subjectUri: {
            type: "string",
            description:
              "The at-uri of the subject the notification relates to.",
          },
          shoutId: {
            type: "string",
            description: "The id of the related shout, if any.",
          },
          shoutContent: {
            type: "string",
            description: "The content of the related shout, if any.",
          },
          actor: {
            type: "ref",
            ref: "lex:app.rocksky.notification.defs#notificationActor",
          },
          subject: {
            type: "ref",
            ref: "lex:app.rocksky.notification.defs#subjectView",
          },
        },
      },
      subjectView: {
        type: "object",
        description:
          "The song, album, or scrobble a notification relates to, for rich display.",
        required: ["uri"],
        properties: {
          uri: {
            type: "string",
            description: "The at-uri of the subject.",
          },
          title: {
            type: "string",
            description: "The title of the track or album.",
          },
          artist: {
            type: "string",
            description: "The artist of the track or album.",
          },
          albumArt: {
            type: "string",
            description: "The album art image URL.",
            format: "uri",
          },
        },
      },
    },
  },
  AppRockskyNotificationGetUnreadCount: {
    lexicon: 1,
    id: "app.rocksky.notification.getUnreadCount",
    defs: {
      main: {
        type: "query",
        description:
          "Get the number of unread notifications for the authenticated user.",
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["count"],
            properties: {
              count: {
                type: "integer",
                description: "The number of unread notifications.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyNotificationListNotifications: {
    lexicon: 1,
    id: "app.rocksky.notification.listNotifications",
    defs: {
      main: {
        type: "query",
        description:
          "List notifications for the authenticated user, most recent first.",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              maximum: 100,
              minimum: 1,
              default: 30,
            },
            cursor: {
              type: "string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["notifications", "unreadCount"],
            properties: {
              notifications: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.notification.defs#notificationView",
                },
              },
              unreadCount: {
                type: "integer",
                description: "The number of unread notifications.",
              },
              cursor: {
                type: "string",
                description:
                  "A cursor value to pass to subsequent calls to get the next page of results.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyNotificationUpdateSeen: {
    lexicon: 1,
    id: "app.rocksky.notification.updateSeen",
    defs: {
      main: {
        type: "procedure",
        description:
          "Mark notifications as viewed. When no ids are provided, marks all of the authenticated user's notifications as viewed.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              ids: {
                type: "array",
                description:
                  "The ids of the notifications to mark as viewed. Omit to mark all.",
                items: {
                  type: "string",
                },
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["unreadCount"],
            properties: {
              unreadCount: {
                type: "integer",
                description: "The number of unread notifications remaining.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerAddDirectoryToQueue: {
    lexicon: 1,
    id: "app.rocksky.player.addDirectoryToQueue",
    defs: {
      main: {
        type: "procedure",
        description: "Add directory to the player's queue",
        parameters: {
          type: "params",
          required: ["directory"],
          properties: {
            playerId: {
              type: "string",
            },
            directory: {
              type: "string",
              description: "The directory to add to the queue",
            },
            position: {
              type: "integer",
              description:
                "Position in the queue to insert the directory at, defaults to the end if not specified",
            },
            shuffle: {
              type: "boolean",
              description:
                "Whether to shuffle the added directory in the queue",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerAddItemsToQueue: {
    lexicon: 1,
    id: "app.rocksky.player.addItemsToQueue",
    defs: {
      main: {
        type: "procedure",
        description: "Add items to the player's queue",
        parameters: {
          type: "params",
          required: ["items"],
          properties: {
            playerId: {
              type: "string",
            },
            items: {
              type: "array",
              items: {
                type: "string",
                description: "List of file identifiers to add to the queue",
              },
            },
            position: {
              type: "integer",
              description:
                "Position in the queue to insert the items at, defaults to the end if not specified",
            },
            shuffle: {
              type: "boolean",
              description: "Whether to shuffle the added items in the queue",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerDefs: {
    lexicon: 1,
    id: "app.rocksky.player.defs",
    defs: {
      currentlyPlayingViewDetailed: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "The title of the currently playing track",
          },
          device: {
            type: "unknown",
          },
          shuffle_state: {
            type: "boolean",
          },
          repeat_state: {
            type: "string",
          },
          timestamp: {
            type: "integer",
          },
          context: {
            type: "unknown",
          },
          progress_ms: {
            type: "integer",
          },
          item: {
            type: "unknown",
          },
          currently_playing_type: {
            type: "string",
          },
          actions: {
            type: "unknown",
          },
          is_playing: {
            type: "boolean",
          },
          uri: {
            type: "string",
          },
          albumUri: {
            type: "string",
          },
          artistUri: {
            type: "string",
          },
          liked: {
            type: "boolean",
          },
        },
        nullable: [
          "albumUri",
          "artistUri",
          "context",
          "item",
          "progress_ms",
          "uri",
        ],
      },
      playbackQueueViewDetailed: {
        type: "object",
        properties: {
          tracks: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#songViewBasic",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerGetCurrentlyPlaying: {
    lexicon: 1,
    id: "app.rocksky.player.getCurrentlyPlaying",
    defs: {
      main: {
        type: "query",
        description: "Get the currently playing track",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
            actor: {
              type: "string",
              description:
                "Handle or DID of the actor to retrieve the currently playing track for. If not provided, defaults to the current user.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.player.defs#currentlyPlayingViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyPlayerGetPlaybackQueue: {
    lexicon: 1,
    id: "app.rocksky.player.getPlaybackQueue",
    defs: {
      main: {
        type: "query",
        description: "Retrieve the current playback queue",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.player.defs#playbackQueueViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyPlayerNext: {
    lexicon: 1,
    id: "app.rocksky.player.next",
    defs: {
      main: {
        type: "procedure",
        description: "Play the next track in the queue",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerPause: {
    lexicon: 1,
    id: "app.rocksky.player.pause",
    defs: {
      main: {
        type: "procedure",
        description: "Pause the currently playing track",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerPlay: {
    lexicon: 1,
    id: "app.rocksky.player.play",
    defs: {
      main: {
        type: "procedure",
        description: "Resume playback of the currently paused track",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerPlayDirectory: {
    lexicon: 1,
    id: "app.rocksky.player.playDirectory",
    defs: {
      main: {
        type: "procedure",
        description: "Play all tracks in a directory",
        parameters: {
          type: "params",
          required: ["directoryId"],
          properties: {
            playerId: {
              type: "string",
            },
            directoryId: {
              type: "string",
            },
            shuffle: {
              type: "boolean",
            },
            recurse: {
              type: "boolean",
            },
            position: {
              type: "integer",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerPlayFile: {
    lexicon: 1,
    id: "app.rocksky.player.playFile",
    defs: {
      main: {
        type: "procedure",
        description: "Play a specific audio file",
        parameters: {
          type: "params",
          required: ["fileId"],
          properties: {
            playerId: {
              type: "string",
            },
            fileId: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerPrevious: {
    lexicon: 1,
    id: "app.rocksky.player.previous",
    defs: {
      main: {
        type: "procedure",
        description: "Play the previous track in the queue",
        parameters: {
          type: "params",
          properties: {
            playerId: {
              type: "string",
            },
          },
        },
      },
    },
  },
  AppRockskyPlayerSeek: {
    lexicon: 1,
    id: "app.rocksky.player.seek",
    defs: {
      main: {
        type: "procedure",
        description:
          "Seek to a specific position in the currently playing track",
        parameters: {
          type: "params",
          required: ["position"],
          properties: {
            playerId: {
              type: "string",
            },
            position: {
              type: "integer",
              description: "The position in seconds to seek to",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistAddSongs: {
    lexicon: 1,
    id: "app.rocksky.playlist.addSongs",
    defs: {
      main: {
        type: "procedure",
        description:
          "Add songs to a playlist. Publishes one app.rocksky.playlist.song record per song to the caller's repo; only the playlist owner may do so.",
        parameters: {
          type: "params",
          required: ["uri", "songs"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to add the songs to",
              format: "at-uri",
            },
            songs: {
              type: "array",
              description: "AT-URIs of the app.rocksky.song records to add",
              items: {
                type: "string",
                format: "at-uri",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["uris"],
            properties: {
              uris: {
                type: "array",
                description:
                  "AT-URIs of the created app.rocksky.playlist.song records",
                items: {
                  type: "string",
                  format: "at-uri",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistCreatePlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist.createPlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new playlist",
        parameters: {
          type: "params",
          required: ["name"],
          properties: {
            name: {
              type: "string",
              description: "The name of the playlist",
            },
            description: {
              type: "string",
              description: "A brief description of the playlist",
            },
            pictureUrl: {
              type: "string",
              description: "The URL of the cover image for the playlist",
              format: "uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["uri", "cid"],
            properties: {
              uri: {
                type: "string",
                description:
                  "The AT-URI of the created app.rocksky.playlist record.",
                format: "at-uri",
              },
              cid: {
                type: "string",
                description:
                  "The CID of the created app.rocksky.playlist record.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistDefs: {
    lexicon: 1,
    id: "app.rocksky.playlist.defs",
    defs: {
      playlistViewDetailed: {
        type: "object",
        description:
          "Detailed view of a playlist, including its tracks and metadata",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the playlist.",
          },
          title: {
            type: "string",
            description: "The title of the playlist.",
          },
          uri: {
            type: "string",
            description: "The URI of the playlist.",
            format: "at-uri",
          },
          curatorDid: {
            type: "string",
            description: "The DID of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorHandle: {
            type: "string",
            description: "The handle of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorName: {
            type: "string",
            description: "The name of the curator of the playlist.",
          },
          curatorAvatarUrl: {
            type: "string",
            description: "The URL of the avatar image of the curator.",
            format: "uri",
          },
          description: {
            type: "string",
            description: "A description of the playlist.",
          },
          coverImageUrl: {
            type: "string",
            description: "The URL of the cover image for the playlist.",
            format: "uri",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the playlist was created.",
            format: "datetime",
          },
          tracks: {
            type: "array",
            description: "A list of tracks in the playlist.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#songViewBasic",
            },
          },
          curatorDId: {
            type: "string",
          },
          updatedAt: {
            type: "string",
          },
          trackCount: {
            type: "integer",
          },
        },
        nullable: ["coverImageUrl"],
      },
      playlistViewBasic: {
        type: "object",
        description: "Basic view of a playlist, including its metadata",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the playlist.",
          },
          title: {
            type: "string",
            description: "The title of the playlist.",
          },
          uri: {
            type: "string",
            description: "The URI of the playlist.",
            format: "at-uri",
          },
          curatorDid: {
            type: "string",
            description: "The DID of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorHandle: {
            type: "string",
            description: "The handle of the curator of the playlist.",
            format: "at-identifier",
          },
          curatorName: {
            type: "string",
            description: "The name of the curator of the playlist.",
          },
          curatorAvatarUrl: {
            type: "string",
            description: "The URL of the avatar image of the curator.",
            format: "uri",
          },
          description: {
            type: "string",
            description: "A description of the playlist.",
          },
          coverImageUrl: {
            type: "string",
            description: "The URL of the cover image for the playlist.",
            format: "uri",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the playlist was created.",
            format: "datetime",
          },
          trackCount: {
            type: "integer",
            description: "The number of tracks in the playlist.",
            minimum: 0,
          },
          trackArts: {
            type: "array",
            description:
              "Album-art URLs of up to four of the playlist's tracks, for rendering a cover mosaic when the playlist has no picture of its own.",
            items: {
              type: "string",
              format: "uri",
            },
          },
          updatedAt: {
            type: "string",
          },
          curatorDId: {
            type: "string",
          },
        },
        nullable: ["coverImageUrl"],
      },
    },
  },
  AppRockskyPlaylistGetPlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist.getPlaylist",
    defs: {
      main: {
        type: "query",
        description: "Retrieve a playlist by its ID",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to retrieve.",
              format: "at-uri",
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression applied to the playlist\'s tracks, e.g. `artist=="Daft Punk";duration=gt=200000`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: title, artist, album, albumArtist, genre, composer, label, duration, trackNumber, discNumber, mbId, isrc, sha256, uri, albumUri, artistUri, addedAt',
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.playlist.defs#playlistViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyPlaylistGetPlaylists: {
    lexicon: 1,
    id: "app.rocksky.playlist.getPlaylists",
    defs: {
      main: {
        type: "query",
        description: "Retrieve a list of playlists",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              description: "The maximum number of playlists to return.",
            },
            offset: {
              type: "integer",
              description:
                "The offset for pagination, used to skip a number of playlists.",
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression, e.g. `name=="Road trip*";track.artist=="Daft Punk"`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: name, title, description, uri, spotifyLink, tidalLink, appleMusicLink, createdAt, updatedAt, curatorDid, curatorHandle, curatorName. The `track.title`, `track.artist`, `track.album` and `track.albumArtist` selectors match the playlist\'s contents, returning playlists that contain a matching track; several `track.*` terms joined with `;` must all be satisfied by the same track.',
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              playlists: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.playlist.defs#playlistViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistInsertDirectory: {
    lexicon: 1,
    id: "app.rocksky.playlist.insertDirectory",
    defs: {
      main: {
        type: "procedure",
        description: "Insert a directory into a playlist",
        parameters: {
          type: "params",
          required: ["uri", "directory"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to start",
              format: "at-uri",
            },
            directory: {
              type: "string",
              description: "The directory (id) to insert into the playlist",
            },
            position: {
              type: "integer",
              description:
                "The position in the playlist to insert the directory at, if not specified, the directory will be appended",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistInsertFiles: {
    lexicon: 1,
    id: "app.rocksky.playlist.insertFiles",
    defs: {
      main: {
        type: "procedure",
        description: "Insert files into a playlist",
        parameters: {
          type: "params",
          required: ["uri", "files"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to start",
              format: "at-uri",
            },
            files: {
              type: "array",
              items: {
                type: "string",
                description: "List of file (id) to insert into the playlist",
              },
            },
            position: {
              type: "integer",
              description:
                "The position in the playlist to insert the files at, if not specified, files will be appended",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a playlist.",
        key: "tid",
        record: {
          type: "object",
          required: ["name", "createdAt"],
          properties: {
            name: {
              type: "string",
              description: "The name of the playlist.",
              minLength: 1,
              maxLength: 512,
            },
            description: {
              type: "string",
              description: "The playlist description.",
              minLength: 1,
              maxLength: 256,
            },
            picture: {
              type: "blob",
              description: "The picture of the playlist.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            pictureUrl: {
              type: "string",
              description: "The URL of the picture of the artist.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description: "The date the playlist was created.",
              format: "datetime",
            },
            spotifyLink: {
              type: "string",
              description: "The Spotify link of the playlist.",
            },
            tidalLink: {
              type: "string",
              description: "The Tidal link of the playlist.",
            },
            youtubeLink: {
              type: "string",
              description: "The YouTube link of the playlist.",
            },
            appleMusicLink: {
              type: "string",
              description: "The Apple Music link of the playlist.",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistRemovePlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist.removePlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Remove a playlist",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to remove",
              format: "at-uri",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistRemoveTrack: {
    lexicon: 1,
    id: "app.rocksky.playlist.removeTrack",
    defs: {
      main: {
        type: "procedure",
        description:
          "Remove one track from a playlist. Deletes the app.rocksky.playlist.song record that put it there, which only the repo that added it can do. Prefer `index`: a song can sit in a playlist more than once, and `songUri` alone cannot say which copy to drop.",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to remove the track from",
              format: "at-uri",
            },
            songUri: {
              type: "string",
              description:
                "The URI of the app.rocksky.song record to remove. Removes every copy of it; pass `index` instead to remove one.",
              format: "at-uri",
            },
            index: {
              type: "integer",
              description:
                "0-based position of the entry to remove, in the order getPlaylist returns.",
              minimum: 0,
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistSong: {
    lexicon: 1,
    id: "app.rocksky.playlist.song",
    defs: {
      main: {
        type: "record",
        description:
          "A song entry in a playlist. Holds a strong reference to the playlist it belongs to, a strong reference to the song record itself, and a denormalized copy of the song metadata so the entry can be rendered without dereferencing the song.",
        key: "tid",
        record: {
          type: "object",
          required: [
            "playlist",
            "song",
            "title",
            "artist",
            "album",
            "albumArtist",
            "duration",
            "addedAt",
          ],
          properties: {
            playlist: {
              type: "ref",
              description:
                "Strong reference (AT-URI + CID) to the parent app.rocksky.playlist record.",
              ref: "lex:com.atproto.repo.strongRef",
            },
            song: {
              type: "ref",
              description:
                "Strong reference (AT-URI + CID) to the app.rocksky.song record this entry points at.",
              ref: "lex:com.atproto.repo.strongRef",
            },
            title: {
              type: "string",
              description: "The title of the song.",
              minLength: 1,
              maxLength: 512,
            },
            artist: {
              type: "string",
              description: "The artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            album: {
              type: "string",
              description: "The album the song belongs to.",
              minLength: 1,
              maxLength: 256,
            },
            albumArtist: {
              type: "string",
              description: "The album artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            duration: {
              type: "integer",
              description: "The duration of the song in milliseconds.",
              minimum: 1,
            },
            albumArtUrl: {
              type: "string",
              description: "The URL of the album art of the song.",
              format: "uri",
            },
            addedAt: {
              type: "string",
              description:
                "The date and time the song was added to the playlist.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistStartPlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist.startPlaylist",
    defs: {
      main: {
        type: "procedure",
        description: "Start a playlist",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to start",
              format: "at-uri",
            },
            shuffle: {
              type: "boolean",
              description: "Whether to shuffle the playlist when starting it",
            },
            position: {
              type: "integer",
              description:
                "The position in the playlist to start from, if not specified, starts from the beginning",
            },
          },
        },
      },
    },
  },
  AppRockskyPlaylistUpdatePlaylist: {
    lexicon: 1,
    id: "app.rocksky.playlist.updatePlaylist",
    defs: {
      main: {
        type: "procedure",
        description:
          "Update a playlist's metadata. Rewrites the app.rocksky.playlist record in place; only the owner may do so.",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the playlist to update",
              format: "at-uri",
            },
            name: {
              type: "string",
              description: "The new name of the playlist",
              minLength: 1,
              maxLength: 512,
            },
            description: {
              type: "string",
              description: "The new description of the playlist",
              maxLength: 256,
            },
            pictureUrl: {
              type: "string",
              description: "The new cover image URL for the playlist",
              format: "uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["uri", "cid"],
            properties: {
              uri: {
                type: "string",
                description:
                  "The AT-URI of the updated app.rocksky.playlist record.",
                format: "at-uri",
              },
              cid: {
                type: "string",
                description:
                  "The CID of the updated app.rocksky.playlist record.",
              },
            },
          },
        },
      },
    },
  },
  AppRockskyRadioDefs: {
    lexicon: 1,
    id: "app.rocksky.radio.defs",
    defs: {
      radioViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the radio.",
          },
          name: {
            type: "string",
            description: "The name of the radio.",
          },
          description: {
            type: "string",
            description: "A brief description of the radio.",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the radio was created.",
            format: "datetime",
          },
        },
      },
      radioViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the radio.",
          },
          name: {
            type: "string",
            description: "The name of the radio.",
          },
          description: {
            type: "string",
            description: "A brief description of the radio.",
          },
          website: {
            type: "string",
            description: "The website of the radio.",
            format: "uri",
          },
          url: {
            type: "string",
            description: "The streaming URL of the radio.",
            format: "uri",
          },
          genre: {
            type: "string",
            description: "The genre of the radio.",
          },
          logo: {
            type: "string",
            description: "The logo of the radio station.",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the radio was created.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyRadio: {
    lexicon: 1,
    id: "app.rocksky.radio",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a radio station.",
        key: "tid",
        record: {
          type: "object",
          required: ["name", "url", "createdAt"],
          properties: {
            name: {
              type: "string",
              description: "The name of the radio station.",
              minLength: 1,
              maxLength: 512,
            },
            url: {
              type: "string",
              description: "The URL of the radio station.",
              format: "uri",
            },
            description: {
              type: "string",
              description: "A description of the radio station.",
              minLength: 1,
              maxLength: 1000,
            },
            genre: {
              type: "string",
              description: "The genre of the radio station.",
              minLength: 1,
              maxLength: 256,
            },
            logo: {
              type: "blob",
              description: "The logo of the radio station.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            website: {
              type: "string",
              description: "The website of the radio station.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description: "The date when the radio station was created.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyRockboxAudioSettings: {
    lexicon: 1,
    id: "app.rocksky.rockbox.audio.settings",
    defs: {
      main: {
        type: "record",
        description:
          "A user's Rockbox audio settings. One record per user (rkey: self).",
        key: "literal:self",
        record: {
          type: "object",
          required: ["createdAt"],
          properties: {
            crossfade: {
              type: "ref",
              description: "Crossfade settings",
              ref: "lex:app.rocksky.rockbox.defs#crossfadeSettings",
            },
            equalizer: {
              type: "ref",
              description: "Equalizer settings",
              ref: "lex:app.rocksky.rockbox.defs#equalizerSettings",
            },
            replayGain: {
              type: "ref",
              description: "Replay gain settings",
              ref: "lex:app.rocksky.rockbox.defs#replayGainSettings",
            },
            tone: {
              type: "ref",
              description:
                "Tone control settings (bass, treble, balance, channels)",
              ref: "lex:app.rocksky.rockbox.defs#toneSettings",
            },
            createdAt: {
              type: "string",
              description: "When this settings record was first created.",
              format: "datetime",
            },
            updatedAt: {
              type: "string",
              description: "When this settings record was last updated.",
              format: "datetime",
            },
          },
        },
      },
    },
  },
  AppRockskyRockboxDefs: {
    lexicon: 1,
    id: "app.rocksky.rockbox.defs",
    defs: {
      crossfadeSettings: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            description:
              "Crossfade mode: disabled | enabled | shuffle | albumChange | trackChange",
          },
          fadeInDelay: {
            type: "integer",
            description: "Fade-in delay in ms",
            maximum: 7000,
            minimum: 0,
          },
          fadeInDuration: {
            type: "integer",
            description: "Fade-in duration in ms",
            maximum: 15000,
            minimum: 0,
          },
          fadeOutDelay: {
            type: "integer",
            description: "Fade-out delay in ms",
            maximum: 7000,
            minimum: 0,
          },
          fadeOutDuration: {
            type: "integer",
            description: "Fade-out duration in ms",
            maximum: 15000,
            minimum: 0,
          },
          fadeOutMixMode: {
            type: "string",
            description: "Fade-out mix mode: crossfade | mix",
          },
        },
      },
      equalizerBand: {
        type: "object",
        required: ["frequency", "gain", "q"],
        properties: {
          frequency: {
            type: "integer",
            description: "Center frequency in Hz",
            maximum: 22000,
            minimum: 20,
          },
          gain: {
            type: "integer",
            description: "Band gain in tenths of dB (e.g. 30 = +3.0 dB)",
            maximum: 240,
            minimum: -240,
          },
          q: {
            type: "integer",
            description: "Q factor × 10 (e.g. 7 = Q 0.7)",
            maximum: 640,
            minimum: 5,
          },
        },
      },
      equalizerSettings: {
        type: "object",
        properties: {
          enabled: {
            type: "boolean",
            description: "Whether the equalizer is enabled",
          },
          precut: {
            type: "integer",
            description:
              "Pre-amplification cut in tenths of dB applied before EQ bands (e.g. -60 = -6.0 dB)",
            maximum: 0,
            minimum: -240,
          },
          bands: {
            type: "array",
            description: "Up to 10 EQ bands",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.rockbox.defs#equalizerBand",
            },
          },
        },
      },
      replayGainSettings: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            description:
              "Replay gain mode: disabled | track | album | trackIfShuffling",
          },
          preamp: {
            type: "integer",
            description:
              "Pre-amplification in tenths of dB (e.g. 15 = +1.5 dB)",
            maximum: 120,
            minimum: -120,
          },
          preventClipping: {
            type: "boolean",
            description: "Whether to prevent clipping by reducing volume",
          },
        },
      },
      toneSettings: {
        type: "object",
        properties: {
          bass: {
            type: "integer",
            description: "Bass level in dB",
            maximum: 24,
            minimum: -24,
          },
          treble: {
            type: "integer",
            description: "Treble level in dB",
            maximum: 24,
            minimum: -24,
          },
          balance: {
            type: "integer",
            description:
              "Left/right balance. Negative = left, positive = right",
            maximum: 100,
            minimum: -100,
          },
          channels: {
            type: "string",
            description:
              "Channel configuration: stereo | mono | monoLeft | monoRight | karaoke | wide",
          },
        },
      },
      settingsView: {
        type: "object",
        required: ["createdAt"],
        properties: {
          crossfade: {
            type: "ref",
            description: "Crossfade settings",
            ref: "lex:app.rocksky.rockbox.defs#crossfadeSettings",
          },
          equalizer: {
            type: "ref",
            description: "Equalizer settings",
            ref: "lex:app.rocksky.rockbox.defs#equalizerSettings",
          },
          replayGain: {
            type: "ref",
            description: "Replay gain settings",
            ref: "lex:app.rocksky.rockbox.defs#replayGainSettings",
          },
          tone: {
            type: "ref",
            description:
              "Tone control settings (bass, treble, balance, channels)",
            ref: "lex:app.rocksky.rockbox.defs#toneSettings",
          },
          createdAt: {
            type: "string",
            description: "When this settings record was first created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "When this settings record was last updated.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyRockboxGetAudioSettings: {
    lexicon: 1,
    id: "app.rocksky.rockbox.getAudioSettings",
    defs: {
      main: {
        type: "query",
        description:
          "Get Rockbox audio settings. If `did` is provided the request is public; otherwise an auth token is required and the caller's own settings are returned.",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "DID or handle of the user whose settings to fetch. Required for unauthenticated requests.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.rockbox.defs#settingsView",
          },
        },
      },
    },
  },
  AppRockskyRockboxPutAudioSettings: {
    lexicon: 1,
    id: "app.rocksky.rockbox.putAudioSettings",
    defs: {
      main: {
        type: "procedure",
        description:
          "Upsert the authenticated user's Rockbox audio settings. Only provided sections are merged; omitted sections are left unchanged.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              crossfade: {
                type: "ref",
                description: "Crossfade settings to apply.",
                ref: "lex:app.rocksky.rockbox.defs#crossfadeSettings",
              },
              equalizer: {
                type: "ref",
                description: "Equalizer settings to apply.",
                ref: "lex:app.rocksky.rockbox.defs#equalizerSettings",
              },
              replayGain: {
                type: "ref",
                description: "Replay gain settings to apply.",
                ref: "lex:app.rocksky.rockbox.defs#replayGainSettings",
              },
              tone: {
                type: "ref",
                description: "Tone control settings to apply.",
                ref: "lex:app.rocksky.rockbox.defs#toneSettings",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.rockbox.defs#settingsView",
          },
        },
      },
    },
  },
  AppRockskyScrobbleCreateScrobble: {
    lexicon: 1,
    id: "app.rocksky.scrobble.createScrobble",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new scrobble",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["title", "artist"],
            properties: {
              title: {
                type: "string",
                description: "The title of the track being scrobbled",
              },
              artist: {
                type: "string",
                description: "The artist of the track being scrobbled",
              },
              album: {
                type: "string",
                description: "The album of the track being scrobbled",
              },
              duration: {
                type: "integer",
                description:
                  "The duration of the track in milliseconds (e.g., 240000 for 4 minutes)",
              },
              mbId: {
                type: "string",
                description: "The MusicBrainz ID of the track, if available",
              },
              isrc: {
                type: "string",
                description:
                  "The International Standard Recording Code (ISRC) of the track, if available",
              },
              albumArt: {
                type: "string",
                description: "The URL of the album art for the track",
                format: "uri",
              },
              trackNumber: {
                type: "integer",
                description: "The track number of the track in the album",
              },
              releaseDate: {
                type: "string",
                description:
                  "The release date of the track, formatted as YYYY-MM-DD",
              },
              year: {
                type: "integer",
                description: "The year the track was released",
              },
              discNumber: {
                type: "integer",
                description:
                  "The disc number of the track in the album, if applicable",
              },
              lyrics: {
                type: "string",
                description: "The lyrics of the track, if available",
              },
              composer: {
                type: "string",
                description: "The composer of the track, if available",
              },
              copyrightMessage: {
                type: "string",
                description:
                  "The copyright message for the track, if available",
              },
              label: {
                type: "string",
                description: "The record label of the track, if available",
              },
              artistPicture: {
                type: "string",
                description: "The URL of the artist's picture, if available",
                format: "uri",
              },
              spotifyLink: {
                type: "string",
                description: "The Spotify link for the track, if available",
                format: "uri",
              },
              lastfmLink: {
                type: "string",
                description: "The Last.fm link for the track, if available",
                format: "uri",
              },
              tidalLink: {
                type: "string",
                description: "The Tidal link for the track, if available",
                format: "uri",
              },
              appleMusicLink: {
                type: "string",
                description: "The Apple Music link for the track, if available",
                format: "uri",
              },
              youtubeLink: {
                type: "string",
                description: "The Youtube link for the track, if available",
                format: "uri",
              },
              deezerLink: {
                type: "string",
                description: "The Deezer link for the track, if available",
                format: "uri",
              },
              timestamp: {
                type: "integer",
                description:
                  "The timestamp of the scrobble in seconds since epoch (Unix timestamp)",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
          },
        },
      },
    },
  },
  AppRockskyScrobbleDefs: {
    lexicon: 1,
    id: "app.rocksky.scrobble.defs",
    defs: {
      scrobbleViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the scrobble.",
          },
          trackId: {
            type: "string",
            description:
              "The unique identifier of the track this scrobble is of.",
          },
          title: {
            type: "string",
            description: "The title of the scrobble.",
          },
          artist: {
            type: "string",
            description: "The artist of the song.",
          },
          artistUri: {
            type: "string",
            description: "The URI of the artist.",
            format: "at-uri",
          },
          albumArtist: {
            type: "string",
            description: "The album artist of the song.",
          },
          album: {
            type: "string",
            description: "The album of the song.",
          },
          albumUri: {
            type: "string",
            description: "The URI of the album.",
            format: "at-uri",
          },
          albumArt: {
            type: "string",
            description: "The album art URL of the song.",
            format: "uri",
          },
          trackUri: {
            type: "string",
            description: "The URI of the track (song) this scrobble is of.",
            format: "at-uri",
          },
          handle: {
            type: "string",
            description: "The handle of the user who created the scrobble.",
          },
          did: {
            type: "string",
            description: "The DID of the user who created the scrobble.",
            format: "at-identifier",
          },
          avatar: {
            type: "string",
            description: "The avatar URL of the user who created the scrobble.",
            format: "uri",
          },
          createdAt: {
            type: "string",
            description: "The timestamp when the scrobble was created.",
            format: "datetime",
          },
          uri: {
            type: "string",
            description: "The URI of the scrobble.",
            format: "uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the scrobble data.",
          },
          liked: {
            type: "boolean",
          },
          likesCount: {
            type: "integer",
          },
          cover: {
            type: "string",
          },
          date: {
            type: "string",
          },
          user: {
            type: "string",
          },
          userDisplayName: {
            type: "string",
          },
          userAvatar: {
            type: "string",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          mbId: {
            type: "string",
          },
          mbid: {
            type: "string",
          },
          isrc: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          composer: {
            type: "string",
          },
          trackNumber: {
            type: "integer",
          },
          duration: {
            type: "integer",
          },
          youtubeLink: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          discNumber: {
            type: "integer",
          },
          genre: {
            type: "string",
          },
          label: {
            type: "string",
          },
          copyrightMessage: {
            type: "string",
          },
          key: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "albumArt",
          "albumArtist",
          "albumUri",
          "appleMusicLink",
          "artistUri",
          "composer",
          "copyrightMessage",
          "cover",
          "genre",
          "isrc",
          "key",
          "label",
          "mbId",
          "mbid",
          "spotifyLink",
          "tags",
          "tidalLink",
          "trackId",
          "trackNumber",
          "trackUri",
          "uri",
          "youtubeLink",
        ],
      },
      scrobbleViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the scrobble.",
          },
          user: {
            type: "string",
            description: "The handle of the user who created the scrobble.",
          },
          title: {
            type: "string",
            description: "The title of the scrobble.",
          },
          artist: {
            type: "string",
            description: "The artist of the song.",
          },
          artistUri: {
            type: "string",
            description: "The URI of the artist.",
            format: "at-uri",
          },
          album: {
            type: "string",
            description: "The album of the song.",
          },
          albumUri: {
            type: "string",
            description: "The URI of the album.",
            format: "at-uri",
          },
          cover: {
            type: "string",
            description: "The album art URL of the song.",
            format: "uri",
          },
          date: {
            type: "string",
            description: "The timestamp when the scrobble was created.",
            format: "datetime",
          },
          uri: {
            type: "string",
            description: "The URI of the scrobble.",
            format: "uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the scrobble data.",
          },
          liked: {
            type: "boolean",
          },
          trackUri: {
            type: "string",
            description: "The URI of the track (song) this scrobble is of.",
          },
          likesCount: {
            type: "integer",
          },
          listeners: {
            type: "integer",
            description: "The number of listeners",
          },
          scrobbles: {
            type: "integer",
            description: "The number of scrobbles for this song",
          },
          artists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.artist.defs#artistViewBasic",
            },
          },
          firstScrobble: {
            type: "ref",
            description: "The first scrobble of this song on Rocksky.",
            ref: "lex:app.rocksky.scrobble.defs#firstScrobbleView",
          },
          mbId: {
            type: "string",
            description:
              "The MusicBrainz recording ID of the track, when available.",
          },
          isrc: {
            type: "string",
            description:
              "The International Standard Recording Code (ISRC) of the track, when available.",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
          },
          updatedAt: {
            type: "string",
          },
          albumArtist: {
            type: "string",
          },
          trackNumber: {
            type: "integer",
          },
          duration: {
            type: "integer",
          },
          youtubeLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          discNumber: {
            type: "integer",
          },
          lyrics: {
            type: "string",
          },
          composer: {
            type: "string",
          },
          genre: {
            type: "string",
          },
          label: {
            type: "string",
          },
          copyrightMessage: {
            type: "string",
          },
          key: {
            type: "string",
          },
          acoustidFingerprint: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
          mbid: {
            type: "string",
          },
        },
        nullable: [
          "acoustidFingerprint",
          "albumArtist",
          "appleMusicLink",
          "artistUri",
          "composer",
          "copyrightMessage",
          "discNumber",
          "genre",
          "isrc",
          "key",
          "label",
          "lyrics",
          "mbId",
          "mbid",
          "spotifyLink",
          "tidalLink",
          "trackNumber",
          "uri",
          "xataVersion",
          "youtubeLink",
        ],
      },
      firstScrobbleView: {
        type: "object",
        properties: {
          handle: {
            type: "string",
            description:
              "The handle of the user who first scrobbled this song.",
          },
          avatar: {
            type: "string",
            description:
              "The avatar URL of the user who first scrobbled this song.",
            format: "uri",
          },
          timestamp: {
            type: "string",
            description: "The timestamp of the first scrobble.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyScrobbleGetScrobble: {
    lexicon: 1,
    id: "app.rocksky.scrobble.getScrobble",
    defs: {
      main: {
        type: "query",
        description: "Get a scrobble by its unique identifier",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The unique identifier of the scrobble",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.scrobble.defs#scrobbleViewDetailed",
          },
        },
      },
    },
  },
  AppRockskyScrobbleGetScrobbles: {
    lexicon: 1,
    id: "app.rocksky.scrobble.getScrobbles",
    defs: {
      main: {
        type: "query",
        description: "Get scrobbles all scrobbles",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            following: {
              type: "boolean",
              description:
                "If true, only return scrobbles from actors the viewer is following.",
            },
            limit: {
              type: "integer",
              description: "The maximum number of scrobbles to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression, e.g. `track.artist=="Daft Punk";date=ge=2025-01-01`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: uri, date, timestamp, title, artist, album, track.title, track.artist, track.album, track.albumArtist, track.genre, track.duration, track.isrc, track.mbId, user.did, user.handle, user.displayName, artist.name, artist.genres',
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              scrobbles: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.scrobble.defs#scrobbleViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyScrobble: {
    lexicon: 1,
    id: "app.rocksky.scrobble",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a scrobble.",
        key: "tid",
        record: {
          type: "object",
          required: [
            "title",
            "artist",
            "album",
            "albumArtist",
            "duration",
            "createdAt",
          ],
          properties: {
            title: {
              type: "string",
              description: "The title of the song.",
              minLength: 1,
              maxLength: 512,
            },
            artist: {
              type: "string",
              description: "The artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            artists: {
              type: "array",
              description: "The artists of the song with MusicBrainz IDs.",
              items: {
                type: "ref",
                ref: "lex:app.rocksky.artist.defs#artistMbid",
              },
            },
            albumArtist: {
              type: "string",
              description: "The album artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            album: {
              type: "string",
              description: "The album of the song.",
              minLength: 1,
              maxLength: 256,
            },
            duration: {
              type: "integer",
              description: "The duration of the song in milliseconds.",
              minimum: 1,
            },
            trackNumber: {
              type: "integer",
              description: "The track number of the song in the album.",
              minimum: 1,
            },
            discNumber: {
              type: "integer",
              description: "The disc number of the song in the album.",
              minimum: 1,
            },
            releaseDate: {
              type: "string",
              description: "The release date of the song.",
              format: "datetime",
            },
            year: {
              type: "integer",
              description: "The year the song was released.",
            },
            genre: {
              type: "string",
              description: "The genre of the song.",
              maxLength: 256,
            },
            tags: {
              type: "array",
              description: "The tags of the song.",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
              },
            },
            composer: {
              type: "string",
              description: "The composer of the song.",
              maxLength: 256,
            },
            lyrics: {
              type: "string",
              description: "The lyrics of the song.",
              maxLength: 10000,
            },
            copyrightMessage: {
              type: "string",
              description: "The copyright message of the song.",
              maxLength: 256,
            },
            wiki: {
              type: "string",
              description: "Informations about the song",
              maxLength: 10000,
            },
            albumArt: {
              type: "blob",
              description: "The album art of the song.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            albumArtUrl: {
              type: "string",
              description: "The URL of the album art of the song.",
              format: "uri",
            },
            youtubeLink: {
              type: "string",
              description: "The YouTube link of the song.",
              format: "uri",
            },
            spotifyLink: {
              type: "string",
              description: "The Spotify link of the song.",
              format: "uri",
            },
            tidalLink: {
              type: "string",
              description: "The Tidal link of the song.",
              format: "uri",
            },
            appleMusicLink: {
              type: "string",
              description: "The Apple Music link of the song.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description: "The date when the song was created.",
              format: "datetime",
            },
            mbid: {
              type: "string",
              description: "The MusicBrainz ID of the song.",
            },
            label: {
              type: "string",
              description: "The label of the song.",
              maxLength: 256,
            },
            isrc: {
              type: "string",
              description:
                "The International Standard Recording Code (ISRC) of the song.",
              maxLength: 32,
            },
          },
        },
      },
    },
  },
  AppRockskyShoutCreateShout: {
    lexicon: 1,
    id: "app.rocksky.shout.createShout",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new shout",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              message: {
                type: "string",
                description: "The content of the shout",
                minLength: 1,
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyShoutDefs: {
    lexicon: 1,
    id: "app.rocksky.shout.defs",
    defs: {
      author: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the author.",
          },
          did: {
            type: "string",
            description: "The decentralized identifier (DID) of the author.",
            format: "at-identifier",
          },
          handle: {
            type: "string",
            description: "The handle of the author.",
            format: "at-identifier",
          },
          displayName: {
            type: "string",
            description: "The display name of the author.",
          },
          avatar: {
            type: "string",
            description: "The URL of the author's avatar image.",
            format: "uri",
          },
        },
        nullable: ["avatar", "displayName"],
      },
      shoutView: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the shout.",
          },
          message: {
            type: "string",
            description: "The content of the shout.",
          },
          parent: {
            type: "string",
            description:
              "The ID of the parent shout if this is a reply, otherwise null.",
          },
          createdAt: {
            type: "string",
            description: "The date and time when the shout was created.",
            format: "datetime",
          },
          author: {
            type: "ref",
            description: "The author of the shout.",
            ref: "lex:app.rocksky.shout.defs#author",
          },
          gif: {
            type: "ref",
            description: "An attached GIF, sticker, or clip.",
            ref: "lex:app.rocksky.shout.defs#gif",
          },
          facets: {
            type: "array",
            description:
              "Mentions of other actors within the message, anchored to UTF-8 byte ranges.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.shout.defs#mention",
            },
          },
          content: {
            type: "string",
          },
          uri: {
            type: "string",
          },
          likes: {
            type: "integer",
          },
          liked: {
            type: "boolean",
          },
        },
        nullable: ["parent"],
      },
      mention: {
        type: "object",
        description:
          "A mention of another actor within the shout message, anchored to a UTF-8 byte range in the message.",
        required: ["did", "byteStart", "byteEnd"],
        properties: {
          did: {
            type: "string",
            description: "The DID of the mentioned actor.",
            format: "did",
          },
          byteStart: {
            type: "integer",
            description: "Inclusive UTF-8 byte offset of the mention start.",
            minimum: 0,
          },
          byteEnd: {
            type: "integer",
            description: "Exclusive UTF-8 byte offset of the mention end.",
            minimum: 0,
          },
        },
      },
      gif: {
        type: "object",
        description:
          "A GIF, sticker, or clip embedded in a shout. `url` may point at an image (GIF/WebP) or a video (MP4); the client decides how to render it from the file extension.",
        required: ["url"],
        properties: {
          url: {
            type: "string",
            description: "Direct URL of the animated GIF/MP4.",
            format: "uri",
          },
          previewUrl: {
            type: "string",
            description: "Smaller still/preview image URL.",
            format: "uri",
          },
          alt: {
            type: "string",
            description: "Alternative text describing the media.",
            maxLength: 512,
          },
          width: {
            type: "integer",
            description: "The intrinsic width of the media in pixels.",
            minimum: 0,
          },
          height: {
            type: "integer",
            description: "The intrinsic height of the media in pixels.",
            minimum: 0,
          },
        },
      },
    },
  },
  AppRockskyShoutGetAlbumShouts: {
    lexicon: 1,
    id: "app.rocksky.shout.getAlbumShouts",
    defs: {
      main: {
        type: "query",
        description: "Get shouts for an album",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description:
                "The unique identifier of the album to retrieve shouts for",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of shouts to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description:
                "The number of shouts to skip before starting to collect the result set",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              shouts: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.shout.defs#shoutView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyShoutGetArtistShouts: {
    lexicon: 1,
    id: "app.rocksky.shout.getArtistShouts",
    defs: {
      main: {
        type: "query",
        description: "Get shouts for an artist",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the artist to retrieve shouts for",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of shouts to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description:
                "The number of shouts to skip before starting to collect the result set",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              shouts: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.shout.defs#shoutView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyShoutGetProfileShouts: {
    lexicon: 1,
    id: "app.rocksky.shout.getProfileShouts",
    defs: {
      main: {
        type: "query",
        description: "Get the shouts of an actor's profile",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the actor",
              format: "at-identifier",
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            limit: {
              type: "integer",
              description: "The maximum number of shouts to return",
              minimum: 1,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              shouts: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.shout.defs#shoutView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyShoutGetShoutReplies: {
    lexicon: 1,
    id: "app.rocksky.shout.getShoutReplies",
    defs: {
      main: {
        type: "query",
        description: "Get replies to a shout",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the shout to retrieve replies for",
              format: "at-uri",
            },
            limit: {
              type: "integer",
              description: "The maximum number of shouts to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description:
                "The number of shouts to skip before starting to collect the result set",
              minimum: 0,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              shouts: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.shout.defs#shoutView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyShoutGetTrackShouts: {
    lexicon: 1,
    id: "app.rocksky.shout.getTrackShouts",
    defs: {
      main: {
        type: "query",
        description: "Get all shouts for a specific track",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description: "The URI of the track to retrieve shouts for",
              format: "at-uri",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              shouts: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.shout.defs#shoutView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskyShoutRemoveShout: {
    lexicon: 1,
    id: "app.rocksky.shout.removeShout",
    defs: {
      main: {
        type: "procedure",
        description: "Remove a shout by its ID",
        parameters: {
          type: "params",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              description: "The ID of the shout to be removed",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyShoutReplyShout: {
    lexicon: 1,
    id: "app.rocksky.shout.replyShout",
    defs: {
      main: {
        type: "procedure",
        description: "Reply to a shout",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["shoutId", "message"],
            properties: {
              shoutId: {
                type: "string",
                description: "The unique identifier of the shout to reply to",
              },
              message: {
                type: "string",
                description: "The content of the reply",
                minLength: 1,
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyShoutReportShout: {
    lexicon: 1,
    id: "app.rocksky.shout.reportShout",
    defs: {
      main: {
        type: "procedure",
        description: "Report a shout for moderation",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["shoutId"],
            properties: {
              shoutId: {
                type: "string",
                description: "The unique identifier of the shout to report",
              },
              reason: {
                type: "string",
                description: "The reason for reporting the shout",
                minLength: 1,
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.shout.defs#shoutView",
          },
        },
      },
    },
  },
  AppRockskyShout: {
    lexicon: 1,
    id: "app.rocksky.shout",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a shout.",
        key: "tid",
        record: {
          type: "object",
          required: ["createdAt", "subject"],
          properties: {
            message: {
              type: "string",
              description:
                "The message of the shout. Optional when a gif/sticker/clip is attached.",
              maxLength: 1000,
            },
            createdAt: {
              type: "string",
              description: "The date when the shout was created.",
              format: "datetime",
            },
            parent: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
            subject: {
              type: "ref",
              ref: "lex:com.atproto.repo.strongRef",
            },
            gif: {
              type: "ref",
              description:
                "An attached GIF, sticker, or clip (e.g. from KLIPY).",
              ref: "lex:app.rocksky.shout.defs#gif",
            },
            facets: {
              type: "array",
              description:
                "Mentions of other actors within the message, anchored to UTF-8 byte ranges.",
              items: {
                type: "ref",
                ref: "lex:app.rocksky.shout.defs#mention",
              },
            },
          },
        },
      },
    },
  },
  AppRockskySongCreateSong: {
    lexicon: 1,
    id: "app.rocksky.song.createSong",
    defs: {
      main: {
        type: "procedure",
        description: "Create a new song",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["title", "artist", "album", "albumArtist"],
            properties: {
              title: {
                type: "string",
                description: "The title of the song",
              },
              artist: {
                type: "string",
                description: "The artist of the song",
              },
              albumArtist: {
                type: "string",
                description:
                  "The album artist of the song, if different from the main artist",
              },
              album: {
                type: "string",
                description: "The album of the song, if applicable",
              },
              duration: {
                type: "integer",
                description: "The duration of the song in milliseconds",
              },
              mbId: {
                type: "string",
                description: "The MusicBrainz ID of the song, if available",
              },
              isrc: {
                type: "string",
                description:
                  "The International Standard Recording Code (ISRC) of the song, if available",
              },
              albumArt: {
                type: "string",
                description: "The URL of the album art for the song",
                format: "uri",
              },
              trackNumber: {
                type: "integer",
                description:
                  "The track number of the song in the album, if applicable",
              },
              releaseDate: {
                type: "string",
                description:
                  "The release date of the song, formatted as YYYY-MM-DD",
              },
              year: {
                type: "integer",
                description: "The year the song was released",
              },
              discNumber: {
                type: "integer",
                description:
                  "The disc number of the song in the album, if applicable",
              },
              lyrics: {
                type: "string",
                description: "The lyrics of the song, if available",
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.song.defs#songViewDetailed",
          },
        },
      },
    },
  },
  AppRockskySongDefs: {
    lexicon: 1,
    id: "app.rocksky.song.defs",
    defs: {
      songViewBasic: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the song.",
          },
          title: {
            type: "string",
            description: "The title of the song.",
          },
          artist: {
            type: "string",
            description: "The artist of the song.",
          },
          albumArtist: {
            type: "string",
            description: "The artist of the album the song belongs to.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the album art image.",
            format: "uri",
          },
          uri: {
            type: "string",
            description: "The URI of the song.",
            format: "at-uri",
          },
          album: {
            type: "string",
            description: "The album of the song.",
          },
          duration: {
            type: "integer",
            description: "The duration of the song in milliseconds.",
          },
          trackNumber: {
            type: "integer",
            description: "The track number of the song in the album.",
          },
          discNumber: {
            type: "integer",
            description: "The disc number of the song in the album.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the song has been played.",
            minimum: 0,
          },
          likesCount: {
            type: "integer",
            description: "The number of users who have loved this song.",
            minimum: 0,
          },
          liked: {
            type: "boolean",
            description:
              "Whether the authenticated user has loved this song. False when unauthenticated.",
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the song.",
            minimum: 0,
          },
          albumUri: {
            type: "string",
            description: "The URI of the album the song belongs to.",
            format: "at-uri",
          },
          artistUri: {
            type: "string",
            description: "The URI of the artist of the song.",
            format: "at-uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the song.",
          },
          mbid: {
            type: "string",
            description: "The MusicBrainz ID of the song.",
          },
          isrc: {
            type: "string",
            description:
              "The International Standard Recording Code (ISRC) of the song.",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
            description: "The timestamp when the song was created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
          },
          mbId: {
            type: "string",
          },
          youtubeLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          lyrics: {
            type: "string",
          },
          composer: {
            type: "string",
          },
          genre: {
            type: "string",
          },
          label: {
            type: "string",
          },
          copyrightMessage: {
            type: "string",
          },
          key: {
            type: "string",
          },
          acoustidFingerprint: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "acoustidFingerprint",
          "albumArt",
          "albumUri",
          "appleMusicLink",
          "artistUri",
          "composer",
          "copyrightMessage",
          "discNumber",
          "genre",
          "isrc",
          "key",
          "label",
          "lyrics",
          "mbId",
          "spotifyLink",
          "tidalLink",
          "trackNumber",
          "uri",
          "xataVersion",
          "youtubeLink",
        ],
      },
      songViewDetailed: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the song.",
          },
          title: {
            type: "string",
            description: "The title of the song.",
          },
          artist: {
            type: "string",
            description: "The artist of the song.",
          },
          albumArtist: {
            type: "string",
            description: "The artist of the album the song belongs to.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the album art image.",
            format: "uri",
          },
          uri: {
            type: "string",
            description: "The URI of the song.",
            format: "at-uri",
          },
          album: {
            type: "string",
            description: "The album of the song.",
          },
          duration: {
            type: "integer",
            description: "The duration of the song in milliseconds.",
          },
          trackNumber: {
            type: "integer",
            description: "The track number of the song in the album.",
          },
          discNumber: {
            type: "integer",
            description: "The disc number of the song in the album.",
          },
          playCount: {
            type: "integer",
            description: "The number of times the song has been played.",
            minimum: 0,
          },
          likesCount: {
            type: "integer",
            description: "The number of users who have loved this song.",
            minimum: 0,
          },
          liked: {
            type: "boolean",
            description:
              "Whether the authenticated user has loved this song. False when unauthenticated.",
          },
          uniqueListeners: {
            type: "integer",
            description:
              "The number of unique listeners who have played the song.",
            minimum: 0,
          },
          albumUri: {
            type: "string",
            description: "The URI of the album the song belongs to.",
            format: "at-uri",
          },
          artistUri: {
            type: "string",
            description: "The URI of the artist of the song.",
            format: "at-uri",
          },
          sha256: {
            type: "string",
            description: "The SHA256 hash of the song.",
          },
          mbid: {
            type: "string",
            description: "The MusicBrainz ID of the song.",
          },
          isrc: {
            type: "string",
            description:
              "The International Standard Recording Code (ISRC) of the song.",
          },
          tags: {
            type: "array",
            items: {
              type: "string",
            },
          },
          createdAt: {
            type: "string",
            description: "The timestamp when the song was created.",
            format: "datetime",
          },
          artists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.artist.defs#artistViewBasic",
            },
          },
          firstScrobble: {
            type: "ref",
            description: "The first scrobble of this song on Rocksky.",
            ref: "lex:app.rocksky.song.defs#firstScrobbleView",
          },
          matches: {
            type: "array",
            description:
              "Ranked list of candidate matches from external metadata providers (e.g. Deezer). Additive field returned by matchSong; may be empty.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#songMatchView",
            },
          },
          mbId: {
            type: "string",
            description:
              "The MusicBrainz recording ID of the track, when available.",
          },
          updatedAt: {
            type: "string",
          },
          releaseDate: {
            type: "string",
          },
          year: {
            type: "integer",
          },
          artistPicture: {
            type: "string",
          },
          genres: {
            type: "array",
            items: {
              type: "string",
            },
          },
          mbArtists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#responseMbArtistsItemView",
            },
          },
          youtubeLink: {
            type: "string",
          },
          spotifyLink: {
            type: "string",
          },
          appleMusicLink: {
            type: "string",
          },
          tidalLink: {
            type: "string",
          },
          lyrics: {
            type: "string",
          },
          composer: {
            type: "string",
          },
          genre: {
            type: "string",
          },
          label: {
            type: "string",
          },
          copyrightMessage: {
            type: "string",
          },
          key: {
            type: "string",
          },
          acoustidFingerprint: {
            type: "string",
          },
          xataVersion: {
            type: "integer",
          },
        },
        nullable: [
          "acoustidFingerprint",
          "albumArt",
          "albumUri",
          "appleMusicLink",
          "artistPicture",
          "artistUri",
          "composer",
          "copyrightMessage",
          "discNumber",
          "genre",
          "genres",
          "isrc",
          "key",
          "label",
          "lyrics",
          "mbArtists",
          "mbId",
          "releaseDate",
          "spotifyLink",
          "tidalLink",
          "trackNumber",
          "uri",
          "xataVersion",
          "year",
          "youtubeLink",
        ],
      },
      songMatchView: {
        type: "object",
        description:
          "A ranked candidate match for a song from an external metadata provider.",
        properties: {
          id: {
            type: "integer",
            description:
              "The provider's numeric identifier for the matched track.",
          },
          title: {
            type: "string",
            description: "The title of the matched track.",
          },
          artist: {
            type: "string",
            description: "The artist of the matched track.",
          },
          album: {
            type: "string",
            description: "The album of the matched track.",
          },
          albumArt: {
            type: "string",
            description: "The URL of the matched track's album art image.",
            format: "uri",
          },
          isrc: {
            type: "string",
            description:
              "The International Standard Recording Code (ISRC) of the matched track.",
          },
          durationMs: {
            type: "integer",
            description: "The duration of the matched track in milliseconds.",
            minimum: 0,
          },
          trackNumber: {
            type: "integer",
            description: "The track number of the matched track in its album.",
          },
          discNumber: {
            type: "integer",
            description: "The disc number of the matched track in its album.",
          },
          link: {
            type: "string",
            description: "A URL to the matched track on the provider.",
            format: "uri",
          },
          preview: {
            type: "string",
            description: "A URL to a short audio preview of the matched track.",
            format: "uri",
          },
          rank: {
            type: "integer",
            description:
              "The provider's popularity rank for the matched track.",
          },
          explicit: {
            type: "boolean",
            description: "Whether the matched track has explicit lyrics.",
          },
          score: {
            type: "integer",
            description:
              "Match confidence score in the range 0-100 (higher is better).",
            maximum: 100,
            minimum: 0,
          },
          source: {
            type: "string",
            description: "The metadata provider for this candidate.",
          },
          providerId: {
            type: "string",
            description:
              "The provider identifier, including non-numeric identifiers.",
          },
          mbId: {
            type: "string",
            description:
              "The MusicBrainz recording identifier of this candidate.",
          },
          mbReleaseId: {
            type: "string",
            description:
              "The MusicBrainz release identifier of this candidate.",
          },
          mbArtists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.song.defs#responseMbArtistsItemView",
            },
          },
        },
      },
      recentListenerView: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the listener.",
          },
          did: {
            type: "string",
            description: "The DID of the listener.",
          },
          handle: {
            type: "string",
            description: "The handle of the listener.",
          },
          displayName: {
            type: "string",
            description: "The display name of the listener.",
          },
          avatar: {
            type: "string",
            description: "The URL of the listener's avatar image.",
            format: "uri",
          },
          timestamp: {
            type: "string",
            description:
              "The timestamp of the listener's most recent scrobble of this song.",
            format: "datetime",
          },
          scrobbleUri: {
            type: "string",
            description:
              "The URI of the listener's most recent scrobble of this song.",
            format: "at-uri",
          },
        },
      },
      firstScrobbleView: {
        type: "object",
        properties: {
          handle: {
            type: "string",
            description:
              "The handle of the user who first scrobbled this song.",
          },
          avatar: {
            type: "string",
            description:
              "The avatar URL of the user who first scrobbled this song.",
            format: "uri",
          },
          timestamp: {
            type: "string",
            description: "The timestamp of the first scrobble.",
            format: "datetime",
          },
        },
      },
      responseMbArtistsItemView: {
        type: "object",
        properties: {
          mbid: {
            type: "string",
          },
          name: {
            type: "string",
          },
        },
      },
    },
  },
  AppRockskySongGetSong: {
    lexicon: 1,
    id: "app.rocksky.song.getSong",
    defs: {
      main: {
        type: "query",
        description: "Get a song by its uri, MusicBrainz ID, or ISRC",
        parameters: {
          type: "params",
          properties: {
            uri: {
              type: "string",
              description: "The AT-URI of the song to retrieve",
              format: "at-uri",
            },
            mbid: {
              type: "string",
              description: "The MusicBrainz ID of the song to retrieve",
            },
            isrc: {
              type: "string",
              description:
                "The International Standard Recording Code (ISRC) of the song to retrieve",
            },
            spotifyId: {
              type: "string",
              description:
                "The Spotify track ID of the song to retrieve (resolved internally to the Spotify track URL)",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.song.defs#songViewDetailed",
          },
        },
      },
    },
  },
  AppRockskySongGetSongRecentListeners: {
    lexicon: 1,
    id: "app.rocksky.song.getSongRecentListeners",
    defs: {
      main: {
        type: "query",
        description:
          "Get song recent listeners ordered by most recent scrobble",
        parameters: {
          type: "params",
          required: ["uri"],
          properties: {
            uri: {
              type: "string",
              description:
                "The URI of the song to retrieve recent listeners from",
              format: "at-uri",
            },
            offset: {
              type: "integer",
              description: "Number of items to skip before returning results",
            },
            limit: {
              type: "integer",
              description: "Maximum number of results to return",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              listeners: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#recentListenerView",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskySongGetSongs: {
    lexicon: 1,
    id: "app.rocksky.song.getSongs",
    defs: {
      main: {
        type: "query",
        description: "Get songs",
        parameters: {
          type: "params",
          properties: {
            limit: {
              type: "integer",
              description: "The maximum number of songs to return",
              minimum: 1,
            },
            offset: {
              type: "integer",
              description: "The offset for pagination",
              minimum: 0,
            },
            genre: {
              type: "string",
              description: "The genre to filter artists by",
            },
            mbid: {
              type: "string",
              description: "Filter songs by MusicBrainz ID",
            },
            isrc: {
              type: "string",
              description:
                "Filter songs by International Standard Recording Code (ISRC)",
            },
            spotifyId: {
              type: "string",
              description:
                "Filter songs by Spotify track ID (resolved internally to the Spotify track URL)",
            },
            filter: {
              type: "string",
              description:
                'RSQL filter expression, e.g. `artist=="Daft Punk";duration=gt=200000`. Supports ==, !=, <, <=, >, >=, =in=, =out=, and `;`/`and`, `,`/`or` combinators, `*` wildcards in string values. Filterable fields: title, artist, album, albumArtist, genre, composer, label, duration, trackNumber, discNumber, mbId, isrc, sha256, uri, albumUri, artistUri, createdAt',
              maxLength: 2048,
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              tracks: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.song.defs#songViewBasic",
                },
              },
            },
          },
        },
      },
    },
  },
  AppRockskySongMatchSong: {
    lexicon: 1,
    id: "app.rocksky.song.matchSong",
    defs: {
      main: {
        type: "query",
        description:
          "Matches a song against Rocksky’s music database and external metadata providers to resolve the best canonical track, artist, and album. Completed lookups return HTTP 200 in the existing songViewDetailed format. When multiple recordings remain, the highest-ranked accepted candidate supplies the song fields; external alternatives remain in matches. When no candidate is accepted, returns an empty matches array without song fields. Supply a known isrc or mbId to anchor a recording.",
        parameters: {
          type: "params",
          required: ["title", "artist"],
          properties: {
            title: {
              type: "string",
              description: "The title of the song to retrieve",
            },
            artist: {
              type: "string",
              description: "The artist of the song to retrieve",
            },
            album: {
              type: "string",
              description:
                "Optional album title — only candidates matching this album after normalization are accepted, including when an explicit identifier is supplied",
            },
            mbId: {
              type: "string",
              description:
                "Optional MusicBrainz recording ID to anchor the match",
            },
            isrc: {
              type: "string",
              description:
                "Optional International Standard Recording Code (ISRC) to anchor the match",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.song.defs#songViewDetailed",
          },
        },
      },
    },
  },
  AppRockskySong: {
    lexicon: 1,
    id: "app.rocksky.song",
    defs: {
      main: {
        type: "record",
        description: "A declaration of a song.",
        key: "tid",
        record: {
          type: "object",
          required: [
            "title",
            "artist",
            "album",
            "albumArtist",
            "duration",
            "createdAt",
          ],
          properties: {
            title: {
              type: "string",
              description: "The title of the song.",
              minLength: 1,
              maxLength: 512,
            },
            artist: {
              type: "string",
              description: "The artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            artists: {
              type: "array",
              description: "The artists of the song with MusicBrainz IDs.",
              items: {
                type: "ref",
                ref: "lex:app.rocksky.artist.defs#artistMbid",
              },
            },
            albumArtist: {
              type: "string",
              description: "The album artist of the song.",
              minLength: 1,
              maxLength: 256,
            },
            album: {
              type: "string",
              description: "The album of the song.",
              minLength: 1,
              maxLength: 256,
            },
            duration: {
              type: "integer",
              description: "The duration of the song in milliseconds.",
              minimum: 1,
            },
            trackNumber: {
              type: "integer",
              description: "The track number of the song in the album.",
              minimum: 1,
            },
            discNumber: {
              type: "integer",
              description: "The disc number of the song in the album.",
              minimum: 1,
            },
            releaseDate: {
              type: "string",
              description: "The release date of the song.",
              format: "datetime",
            },
            year: {
              type: "integer",
              description: "The year the song was released.",
            },
            genre: {
              type: "string",
              description: "The genre of the song.",
              minLength: 1,
              maxLength: 256,
            },
            tags: {
              type: "array",
              description: "The tags of the song.",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
              },
            },
            composer: {
              type: "string",
              description: "The composer of the song.",
              maxLength: 256,
            },
            lyrics: {
              type: "string",
              description: "The lyrics of the song.",
              maxLength: 10000,
            },
            copyrightMessage: {
              type: "string",
              description: "The copyright message of the song.",
              maxLength: 256,
            },
            wiki: {
              type: "string",
              description: "Informations about the song",
              maxLength: 10000,
            },
            albumArt: {
              type: "blob",
              description: "The album art of the song.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 2000000,
            },
            albumArtUrl: {
              type: "string",
              description: "The URL of the album art of the song.",
              format: "uri",
            },
            youtubeLink: {
              type: "string",
              description: "The YouTube link of the song.",
              format: "uri",
            },
            spotifyLink: {
              type: "string",
              description: "The Spotify link of the song.",
              format: "uri",
            },
            tidalLink: {
              type: "string",
              description: "The Tidal link of the song.",
              format: "uri",
            },
            appleMusicLink: {
              type: "string",
              description: "The Apple Music link of the song.",
              format: "uri",
            },
            createdAt: {
              type: "string",
              description: "The date when the song was created.",
              format: "datetime",
            },
            mbid: {
              type: "string",
              description: "The MusicBrainz ID of the song.",
            },
            label: {
              type: "string",
              description: "The label of the song.",
              maxLength: 256,
            },
            isrc: {
              type: "string",
              description:
                "The International Standard Recording Code (ISRC) of the song.",
              maxLength: 32,
            },
          },
        },
      },
    },
  },
  AppRockskySpotifyDefs: {
    lexicon: 1,
    id: "app.rocksky.spotify.defs",
    defs: {
      spotifyTrackView: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the Spotify track.",
          },
          name: {
            type: "string",
            description: "The name of the track.",
          },
          artist: {
            type: "string",
            description: "The name of the artist.",
          },
          album: {
            type: "string",
            description: "The name of the album.",
          },
          duration: {
            type: "integer",
            description: "The duration of the track in milliseconds.",
          },
          previewUrl: {
            type: "string",
            description: "A URL to a preview of the track.",
          },
        },
      },
    },
  },
  AppRockskySpotifyGetCurrentlyPlaying: {
    lexicon: 1,
    id: "app.rocksky.spotify.getCurrentlyPlaying",
    defs: {
      main: {
        type: "query",
        description: "Get the currently playing track",
        parameters: {
          type: "params",
          properties: {
            actor: {
              type: "string",
              description:
                "Handle or DID of the actor to retrieve the currently playing track for. If not provided, defaults to the current user.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.player.defs#currentlyPlayingViewDetailed",
          },
        },
      },
    },
  },
  AppRockskySpotifyNext: {
    lexicon: 1,
    id: "app.rocksky.spotify.next",
    defs: {
      main: {
        type: "procedure",
        description: "Play the next track in the queue",
      },
    },
  },
  AppRockskySpotifyPause: {
    lexicon: 1,
    id: "app.rocksky.spotify.pause",
    defs: {
      main: {
        type: "procedure",
        description: "Pause the currently playing track",
      },
    },
  },
  AppRockskySpotifyPlay: {
    lexicon: 1,
    id: "app.rocksky.spotify.play",
    defs: {
      main: {
        type: "procedure",
        description: "Resume playback of the currently paused track",
      },
    },
  },
  AppRockskySpotifyPrevious: {
    lexicon: 1,
    id: "app.rocksky.spotify.previous",
    defs: {
      main: {
        type: "procedure",
        description: "Play the previous track in the queue",
      },
    },
  },
  AppRockskySpotifySeek: {
    lexicon: 1,
    id: "app.rocksky.spotify.seek",
    defs: {
      main: {
        type: "procedure",
        description:
          "Seek to a specific position in the currently playing track",
        parameters: {
          type: "params",
          required: ["position"],
          properties: {
            position: {
              type: "integer",
              description: "The position in seconds to seek to",
            },
          },
        },
      },
    },
  },
  AppRockskyStatsDefs: {
    lexicon: 1,
    id: "app.rocksky.stats.defs",
    defs: {
      statsView: {
        type: "object",
        properties: {
          scrobbles: {
            type: "integer",
            description: "The total number of scrobbles.",
          },
          artists: {
            type: "integer",
            description: "The total number of unique artists scrobbled.",
          },
          lovedTracks: {
            type: "integer",
            description: "The total number of tracks marked as loved.",
          },
          albums: {
            type: "integer",
            description: "The total number of unique albums scrobbled.",
          },
          tracks: {
            type: "integer",
            description: "The total number of unique tracks scrobbled.",
          },
        },
      },
      globalStatsView: {
        type: "object",
        properties: {
          scrobbles: {
            type: "integer",
            description: "Total scrobbles across all users on Rocksky.",
          },
          users: {
            type: "integer",
            description: "Total number of users on Rocksky.",
          },
          artists: {
            type: "integer",
            description: "Total number of artists known to Rocksky.",
          },
          albums: {
            type: "integer",
            description: "Total number of albums known to Rocksky.",
          },
          tracks: {
            type: "integer",
            description: "Total number of tracks known to Rocksky.",
          },
        },
      },
      wrappedArtist: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the artist.",
          },
          name: {
            type: "string",
            description: "The name of the artist.",
          },
          picture: {
            type: "string",
            description: "The picture URL of the artist.",
          },
          uri: {
            type: "string",
            description: "The AT-URI of the artist.",
            format: "at-uri",
          },
          playCount: {
            type: "integer",
            description: "Number of plays in the wrapped period.",
            minimum: 0,
          },
        },
      },
      wrappedTrack: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the track.",
          },
          title: {
            type: "string",
            description: "The title of the track.",
          },
          artist: {
            type: "string",
            description: "The artist of the track.",
          },
          albumArt: {
            type: "string",
            description: "The album art URL.",
          },
          uri: {
            type: "string",
            description: "The AT-URI of the track.",
            format: "at-uri",
          },
          artistUri: {
            type: "string",
            description: "The AT-URI of the artist.",
            format: "at-uri",
          },
          albumUri: {
            type: "string",
            description: "The AT-URI of the album.",
            format: "at-uri",
          },
          playCount: {
            type: "integer",
            description: "Number of plays in the wrapped period.",
            minimum: 0,
          },
        },
      },
      wrappedAlbum: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The unique identifier of the album.",
          },
          title: {
            type: "string",
            description: "The title of the album.",
          },
          artist: {
            type: "string",
            description: "The artist of the album.",
          },
          albumArt: {
            type: "string",
            description: "The album art URL.",
          },
          uri: {
            type: "string",
            description: "The AT-URI of the album.",
            format: "at-uri",
          },
          playCount: {
            type: "integer",
            description: "Number of plays in the wrapped period.",
            minimum: 0,
          },
        },
      },
      wrappedGenreCount: {
        type: "object",
        properties: {
          genre: {
            type: "string",
            description: "The genre name.",
          },
          count: {
            type: "integer",
            description: "Number of scrobbles for this genre.",
            minimum: 0,
          },
        },
      },
      wrappedMonthCount: {
        type: "object",
        properties: {
          month: {
            type: "integer",
            description: "Month number (1-12).",
            maximum: 12,
            minimum: 1,
          },
          count: {
            type: "integer",
            description: "Number of scrobbles in this month.",
            minimum: 0,
          },
        },
      },
      wrappedDayCount: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "The date (YYYY-MM-DD).",
          },
          count: {
            type: "integer",
            description: "Number of scrobbles on this day.",
            minimum: 0,
          },
        },
      },
      wrappedMilestone: {
        type: "object",
        properties: {
          trackTitle: {
            type: "string",
            description: "The title of the track.",
          },
          artistName: {
            type: "string",
            description: "The name of the artist.",
          },
          timestamp: {
            type: "string",
            description: "The timestamp of the scrobble.",
            format: "datetime",
          },
          trackUri: {
            type: "string",
            description:
              "AT-URI of the track record, used to build a clickable link to the song page.",
            format: "at-uri",
          },
        },
      },
      wrappedView: {
        type: "object",
        properties: {
          year: {
            type: "integer",
            description: "The year of the wrapped stats.",
          },
          period: {
            type: "string",
            description: "The window the stats cover.",
            knownValues: ["year", "3months", "month", "2weeks", "week"],
          },
          startDate: {
            type: "string",
            description: "Inclusive start of the window.",
            format: "datetime",
          },
          endDate: {
            type: "string",
            description: "Exclusive end of the window.",
            format: "datetime",
          },
          totalScrobbles: {
            type: "integer",
            description: "Total scrobbles in the year.",
            minimum: 0,
          },
          totalListeningTimeMinutes: {
            type: "integer",
            description: "Total listening time in minutes.",
            minimum: 0,
          },
          topArtists: {
            type: "array",
            description: "Top 5 artists by play count.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedArtist",
            },
          },
          topTracks: {
            type: "array",
            description: "Top 5 tracks by play count.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedTrack",
            },
          },
          topAlbums: {
            type: "array",
            description: "Top 6 albums by play count.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedAlbum",
            },
          },
          topGenres: {
            type: "array",
            description: "Top genres by play count.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedGenreCount",
            },
          },
          scrobblesPerMonth: {
            type: "array",
            description: "Scrobble counts per month.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedMonthCount",
            },
          },
          scrobblesPerDay: {
            type: "array",
            description: "Scrobble counts per day (UTC), only days with plays.",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.stats.defs#wrappedDayCount",
            },
          },
          mostActiveDay: {
            type: "ref",
            description: "The most active day of the year.",
            ref: "lex:app.rocksky.stats.defs#wrappedDayCount",
          },
          mostActiveHour: {
            type: "integer",
            description: "The most active hour of the day (0-23).",
            maximum: 23,
            minimum: 0,
          },
          newArtistsCount: {
            type: "integer",
            description:
              "Number of artists heard for the first time this year.",
            minimum: 0,
          },
          longestStreak: {
            type: "integer",
            description: "Longest consecutive days streak.",
            minimum: 0,
          },
          firstScrobble: {
            type: "ref",
            description: "The first scrobble of the year.",
            ref: "lex:app.rocksky.stats.defs#wrappedMilestone",
          },
          lastScrobble: {
            type: "ref",
            description: "The last scrobble of the year.",
            ref: "lex:app.rocksky.stats.defs#wrappedMilestone",
          },
        },
      },
    },
  },
  AppRockskyStatsGetGlobalStats: {
    lexicon: 1,
    id: "app.rocksky.stats.getGlobalStats",
    defs: {
      main: {
        type: "query",
        description: "Get all-time stats across all of Rocksky.",
        parameters: {
          type: "params",
          properties: {},
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.stats.defs#globalStatsView",
          },
        },
      },
    },
  },
  AppRockskyStatsGetStats: {
    lexicon: 1,
    id: "app.rocksky.stats.getStats",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the user to get stats for.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.stats.defs#statsView",
          },
        },
      },
    },
  },
  AppRockskyStatsGetWrapped: {
    lexicon: 1,
    id: "app.rocksky.stats.getWrapped",
    defs: {
      main: {
        type: "query",
        description:
          "Get a user's Wrapped stats for a year or a recent rolling window",
        parameters: {
          type: "params",
          required: ["did"],
          properties: {
            did: {
              type: "string",
              description: "The DID or handle of the user",
              format: "at-identifier",
            },
            year: {
              type: "integer",
              description:
                "The year to get wrapped stats for (defaults to current year)",
              minimum: 2000,
            },
            period: {
              type: "string",
              description:
                "The window to compute stats over: a calendar year (see year), or a rolling window ending now. Defaults to year.",
              knownValues: ["year", "3months", "month", "2weeks", "week"],
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.stats.defs#wrappedView",
          },
        },
      },
    },
  },
  ComAtprotoRepoStrongRef: {
    lexicon: 1,
    id: "com.atproto.repo.strongRef",
    description: "A URI with a content-hash fingerprint.",
    defs: {
      main: {
        type: "object",
        required: ["uri", "cid"],
        properties: {
          uri: {
            type: "string",
            format: "at-uri",
          },
          cid: {
            type: "string",
            format: "cid",
          },
        },
      },
    },
  },
  AppRockskyThemeDefs: {
    lexicon: 1,
    id: "app.rocksky.theme.defs",
    defs: {
      variable: {
        type: "object",
        description: "One CSS custom property of a theme.",
        required: ["name", "value"],
        properties: {
          name: {
            type: "string",
            description:
              "The custom property, including the leading `--` (e.g. `--color-background`).",
            maxLength: 64,
          },
          value: {
            type: "string",
            description: "Any CSS colour or value accepted by the property.",
            maxLength: 512,
          },
        },
      },
      customTheme: {
        type: "object",
        description:
          "A theme the user wrote: a name, whether it is dark or light, and its variables.",
        required: ["id", "name", "base", "variables"],
        properties: {
          id: {
            type: "string",
            description: "Stable identifier, unique within the user's themes.",
            maxLength: 64,
          },
          name: {
            type: "string",
            maxGraphemes: 48,
            maxLength: 64,
          },
          base: {
            type: "string",
            description:
              "Whether the theme is dark or light, derived from its background.",
            knownValues: ["dark", "light"],
          },
          variables: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.theme.defs#variable",
            },
          },
        },
      },
      settingsView: {
        type: "object",
        required: ["themes", "createdAt"],
        properties: {
          currentTheme: {
            type: "string",
            description:
              "Identifier of the theme in use: a built-in preset id or one of `themes`.",
            maxLength: 64,
          },
          themes: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:app.rocksky.theme.defs#customTheme",
            },
          },
          createdAt: {
            type: "string",
            description: "When this settings record was first created.",
            format: "datetime",
          },
          updatedAt: {
            type: "string",
            description: "When this settings record was last updated.",
            format: "datetime",
          },
        },
      },
    },
  },
  AppRockskyThemeGetThemeSettings: {
    lexicon: 1,
    id: "app.rocksky.theme.getThemeSettings",
    defs: {
      main: {
        type: "query",
        description:
          "Get a user's appearance settings: the theme in use and their custom themes. If `did` is provided the request is public; otherwise an auth token is required and the caller's own settings are returned.",
        parameters: {
          type: "params",
          properties: {
            did: {
              type: "string",
              description:
                "DID or handle of the user whose settings to fetch. Required for unauthenticated requests.",
              format: "at-identifier",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.theme.defs#settingsView",
          },
        },
      },
    },
  },
  AppRockskyThemePutThemeSettings: {
    lexicon: 1,
    id: "app.rocksky.theme.putThemeSettings",
    defs: {
      main: {
        type: "procedure",
        description:
          "Upsert the authenticated user's appearance settings. Only provided fields are replaced; omitted fields are left unchanged.",
        input: {
          encoding: "application/json",
          schema: {
            type: "object",
            properties: {
              currentTheme: {
                type: "string",
                description: "Identifier of the theme to use.",
                maxLength: 64,
              },
              themes: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:app.rocksky.theme.defs#customTheme",
                },
              },
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "ref",
            ref: "lex:app.rocksky.theme.defs#settingsView",
          },
        },
      },
    },
  },
  FmTealAlphaActorDefs: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.defs",
    defs: {
      profileView: {
        type: "object",
        properties: {
          did: {
            type: "string",
            description: "The decentralized identifier of the actor",
          },
          displayName: {
            type: "string",
          },
          description: {
            type: "string",
            description: "Free-form profile description text.",
          },
          descriptionFacets: {
            type: "array",
            description:
              "Annotations of text in the profile description (mentions, URLs, hashtags, etc). May be changed to another (backwards compatible) lexicon.",
            items: {
              type: "ref",
              ref: "lex:app.bsky.richtext.facet",
            },
          },
          featuredItem: {
            type: "ref",
            description:
              "The user's most recent item featured on their profile.",
            ref: "lex:fm.teal.alpha.actor.profile#featuredItem",
          },
          avatar: {
            type: "string",
            description: "IPLD of the avatar",
          },
          banner: {
            type: "string",
            description: "IPLD of the banner image",
          },
          status: {
            type: "ref",
            ref: "lex:fm.teal.alpha.actor.defs#statusView",
          },
          createdAt: {
            type: "string",
            format: "datetime",
          },
        },
      },
      miniProfileView: {
        type: "object",
        properties: {
          did: {
            type: "string",
            description: "The decentralized identifier of the actor",
          },
          displayName: {
            type: "string",
          },
          handle: {
            type: "string",
          },
          avatar: {
            type: "string",
            description: "IPLD of the avatar",
          },
        },
      },
      statusView: {
        type: "object",
        description: "A declaration of the status of the actor.",
        properties: {
          time: {
            type: "string",
            format: "datetime",
            description: "The unix timestamp of when the item was recorded",
          },
          expiry: {
            type: "string",
            format: "datetime",
            description:
              "The unix timestamp of the expiry time of the item. If unavailable, default to 10 minutes past the start time.",
          },
          item: {
            type: "ref",
            ref: "lex:fm.teal.alpha.feed.defs#playView",
          },
        },
      },
    },
  },
  FmTealAlphaActorGetProfile: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.getProfile",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Retrieves a play given an author DID and record key.",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["actor"],
          properties: {
            actor: {
              type: "string",
              format: "at-identifier",
              description: "The author's DID",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["actor"],
            properties: {
              actor: {
                type: "ref",
                ref: "lex:fm.teal.alpha.actor.defs#profileView",
              },
            },
          },
        },
      },
    },
  },
  FmTealAlphaActorGetProfiles: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.getProfiles",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Retrieves the associated profile.",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["actors"],
          properties: {
            actors: {
              type: "array",
              items: {
                type: "string",
                format: "at-identifier",
              },
              description: "Array of actor DIDs",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["actors"],
            properties: {
              actors: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:fm.teal.alpha.actor.defs#miniProfileView",
                },
              },
            },
          },
        },
      },
    },
  },
  FmTealAlphaActorProfile: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.profile",
    defs: {
      main: {
        type: "record",
        description:
          "This lexicon is in a not officially released state. It is subject to change. | A declaration of a teal.fm account profile.",
        key: "literal:self",
        record: {
          type: "object",
          properties: {
            displayName: {
              type: "string",
              maxGraphemes: 64,
              maxLength: 640,
            },
            description: {
              type: "string",
              description: "Free-form profile description text.",
              maxGraphemes: 256,
              maxLength: 2560,
            },
            descriptionFacets: {
              type: "array",
              description:
                "Annotations of text in the profile description (mentions, URLs, hashtags, etc).",
              items: {
                type: "ref",
                ref: "lex:app.bsky.richtext.facet",
              },
            },
            featuredItem: {
              type: "ref",
              description:
                "The user's most recent item featured on their profile.",
              ref: "lex:fm.teal.alpha.actor.profile#featuredItem",
            },
            avatar: {
              type: "blob",
              description:
                "Small image to be displayed next to posts from account. AKA, 'profile picture'",
              accept: ["image/png", "image/jpeg"],
              maxSize: 1000000,
            },
            banner: {
              type: "blob",
              description:
                "Larger horizontal image to display behind profile view.",
              accept: ["image/png", "image/jpeg"],
              maxSize: 1000000,
            },
            createdAt: {
              type: "string",
              format: "datetime",
            },
          },
        },
      },
      featuredItem: {
        type: "object",
        required: ["mbid", "type"],
        properties: {
          mbid: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz ID URI of the item, formatted as mbid:<uuid>",
          },
          type: {
            type: "string",
            description:
              "The type of the item. Must be a valid Musicbrainz type, e.g. album, track, recording, etc.",
          },
        },
      },
    },
  },
  FmTealAlphaActorSearchActors: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.searchActors",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Searches for actors based on profile contents.",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["q"],
          properties: {
            q: {
              type: "string",
              description: "The search query",
              maxGraphemes: 128,
              maxLength: 640,
            },
            limit: {
              type: "integer",
              description: "The maximum number of actors to return",
              minimum: 1,
              maximum: 25,
            },
            cursor: {
              type: "string",
              description: "Cursor for pagination",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["actors"],
            properties: {
              actors: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:fm.teal.alpha.actor.defs#miniProfileView",
                },
              },
              cursor: {
                type: "string",
                description: "Cursor for pagination",
              },
            },
          },
        },
      },
    },
  },
  FmTealAlphaActorStatus: {
    lexicon: 1,
    id: "fm.teal.alpha.actor.status",
    defs: {
      main: {
        type: "record",
        description:
          "This lexicon is in a not officially released state. It is subject to change. | A declaration of the status of the actor. Only one can be shown at a time. If there are multiple, the latest record should be picked and earlier records should be deleted or tombstoned.",
        key: "literal:self",
        record: {
          type: "object",
          required: ["time", "item"],
          properties: {
            time: {
              type: "string",
              format: "datetime",
              description:
                "The RFC 3339 formatted time of when the item was recorded",
            },
            expiry: {
              type: "string",
              format: "datetime",
              description:
                "The RFC 3339 formatted time of the expiry time of the item. If unavailable, default to 10 minutes past the start time.",
            },
            item: {
              type: "ref",
              ref: "lex:fm.teal.alpha.feed.defs#playView",
            },
          },
        },
      },
    },
  },
  FmTealAlphaFeedDefs: {
    lexicon: 1,
    id: "fm.teal.alpha.feed.defs",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Misc. items related to feeds.",
    defs: {
      playView: {
        type: "object",
        required: ["trackName", "artists"],
        properties: {
          trackName: {
            type: "string",
            minLength: 1,
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the track",
          },
          trackMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz ID URI of the track, formatted as mbid:<uuid>",
          },
          recordingMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz recording ID URI of the track, formatted as mbid:<uuid>",
          },
          duration: {
            type: "integer",
            description: "The length of the track in seconds",
          },
          artists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:fm.teal.alpha.feed.defs#artist",
            },
            description: "Array of artists in order of original appearance.",
          },
          releaseName: {
            type: "string",
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the release/album",
          },
          releaseMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz release ID URI, formatted as mbid:<uuid>",
          },
          isrc: {
            type: "string",
            description: "The ISRC code associated with the recording",
          },
          originUrl: {
            type: "string",
            description: "The URL associated with this track",
          },
          musicServiceBaseDomain: {
            type: "string",
            description:
              "The base domain of the music service. e.g. music.apple.com, tidal.com, spotify.com. Defaults to 'local' if not provided.",
          },
          submissionClientAgent: {
            type: "string",
            maxLength: 256,
            maxGraphemes: 2560,
            description:
              "A user-agent style string specifying the user agent. e.g. tealtracker/0.0.1b (Linux; Android 13; SM-A715F). Defaults to 'manual/unknown' if not provided.",
          },
          playedTime: {
            type: "string",
            format: "datetime",
            description: "The unix timestamp of when the track was played",
          },
        },
      },
      artist: {
        type: "object",
        required: ["artistName"],
        properties: {
          artistName: {
            type: "string",
            minLength: 1,
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the artist",
          },
          artistMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz artist ID URI, formatted as mbid:<uuid>",
          },
        },
      },
    },
  },
  FmTealAlphaFeedGetActorFeed: {
    lexicon: 1,
    id: "fm.teal.alpha.feed.getActorFeed",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Retrieves multiple plays from the index or via an author's DID.",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["authorDID"],
          properties: {
            authorDID: {
              type: "string",
              format: "at-identifier",
              description: "The author's DID for the play",
            },
            cursor: {
              type: "string",
              description: "The cursor to start the query from",
            },
            limit: {
              type: "integer",
              description:
                "The upper limit of tracks to get per request. Default is 20, max is 50.",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["plays"],
            properties: {
              plays: {
                type: "array",
                items: {
                  type: "ref",
                  ref: "lex:fm.teal.alpha.feed.defs#playView",
                },
              },
            },
          },
        },
      },
    },
  },
  FmTealAlphaFeedGetPlay: {
    lexicon: 1,
    id: "fm.teal.alpha.feed.getPlay",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Retrieves a play given an author DID and record key.",
    defs: {
      main: {
        type: "query",
        parameters: {
          type: "params",
          required: ["authorDID", "rkey"],
          properties: {
            authorDID: {
              type: "string",
              format: "at-identifier",
              description: "The author's DID for the play",
            },
            rkey: {
              type: "string",
              description: "The record key of the play",
            },
          },
        },
        output: {
          encoding: "application/json",
          schema: {
            type: "object",
            required: ["play"],
            properties: {
              play: {
                type: "ref",
                ref: "lex:fm.teal.alpha.feed.defs#playView",
              },
            },
          },
        },
      },
    },
  },
  FmTealAlphaFeedPlay: {
    lexicon: 1,
    id: "fm.teal.alpha.feed.play",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | A declaration of a teal.fm play. Plays are submitted as a result of a user listening to a track. Plays should be marked as tracked when a user has listened to the entire track if it's under 2 minutes long, or half of the track's duration up to 4 minutes, whichever is longest.",
    defs: {
      main: {
        type: "record",
        key: "tid",
        record: {
          type: "object",
          required: ["trackName"],
          properties: {
            trackName: {
              type: "string",
              minLength: 1,
              maxLength: 256,
              maxGraphemes: 2560,
              description: "The name of the track",
            },
            trackMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz ID URI of the track, formatted as mbid:<uuid>",
            },
            recordingMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz recording ID URI of the track, formatted as mbid:<uuid>",
            },
            duration: {
              type: "integer",
              description: "The length of the track in seconds",
            },
            artistNames: {
              type: "array",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
                maxGraphemes: 2560,
              },
              description:
                "DEPRECATED: USE 'artists' INSTEAD. Array of artist names in order of original appearance.",
            },
            artistMbIds: {
              type: "array",
              items: {
                type: "string",
              },
              description:
                "DEPRECATED: USE 'artists' INSTEAD. Array of Musicbrainz artist IDs.",
            },
            artists: {
              type: "array",
              items: {
                type: "ref",
                ref: "lex:fm.teal.alpha.feed.defs#artist",
              },
              description: "Array of artists in order of original appearance.",
            },
            releaseName: {
              type: "string",
              maxLength: 256,
              maxGraphemes: 2560,
              description: "The name of the release/album",
            },
            releaseMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz release ID URI, formatted as mbid:<uuid>",
            },
            isrc: {
              type: "string",
              description: "The ISRC code associated with the recording",
            },
            originUrl: {
              type: "string",
              description: "The URL associated with this track",
            },
            musicServiceBaseDomain: {
              type: "string",
              description:
                "The base domain of the music service. e.g. music.apple.com, tidal.com, spotify.com. Defaults to 'local' if unavailable or not provided.",
            },
            submissionClientAgent: {
              type: "string",
              maxLength: 256,
              maxGraphemes: 2560,
              description:
                "A metadata string specifying the user agent where the format is `<app-identifier>/<version> (<kernel/OS-base>; <platform/OS-version>; <device-model>)`. If string is provided, only `app-identifier` and `version` are required. `app-identifier` is recommended to be in reverse dns format. Defaults to 'manual/unknown' if unavailable or not provided.",
            },
            playedTime: {
              type: "string",
              format: "datetime",
              description: "The unix timestamp of when the track was played",
            },
            trackDiscriminant: {
              type: "string",
              maxLength: 128,
              maxGraphemes: 1280,
              description:
                "Distinguishing information for track variants (e.g. 'Acoustic Version', 'Live at Wembley', 'Radio Edit', 'Demo'). Used to differentiate between different versions of the same base track while maintaining grouping capabilities.",
            },
            releaseDiscriminant: {
              type: "string",
              maxLength: 128,
              maxGraphemes: 1280,
              description:
                "Distinguishing information for release variants (e.g. 'Deluxe Edition', 'Remastered', '2023 Remaster', 'Special Edition'). Used to differentiate between different versions of the same base release while maintaining grouping capabilities.",
            },
          },
        },
      },
    },
  },
  FmTealActorStatus: {
    lexicon: 1,
    id: "fm.teal.actor.status",
    defs: {
      main: {
        type: "record",
        description:
          "This lexicon is in a not officially released state. It is subject to change. | A declaration of the status of the actor. Only one can be shown at a time. If there are multiple, the latest record should be picked and earlier records should be deleted or tombstoned.",
        key: "literal:self",
        record: {
          type: "object",
          required: ["time", "item"],
          properties: {
            time: {
              type: "string",
              format: "datetime",
              description: "The datetime at which the status was recorded.",
            },
            expiry: {
              type: "string",
              format: "datetime",
              description:
                "The datetime after which the status is no longer current. If unavailable, default to 10 minutes after the start time.",
            },
            item: {
              type: "ref",
              ref: "lex:fm.teal.feed.defs#playView",
            },
          },
        },
      },
    },
  },
  FmTealFeedDefs: {
    lexicon: 1,
    id: "fm.teal.feed.defs",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | Misc. items related to feeds.",
    defs: {
      playView: {
        type: "object",
        required: ["trackName", "artists"],
        properties: {
          trackName: {
            type: "string",
            minLength: 1,
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the track",
          },
          trackMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz ID URI of the track, formatted as mbid:<uuid>",
          },
          recordingMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz recording ID URI of the track, formatted as mbid:<uuid>",
          },
          duration: {
            type: "integer",
            description: "The length of the track in seconds",
          },
          artists: {
            type: "array",
            items: {
              type: "ref",
              ref: "lex:fm.teal.feed.defs#artist",
            },
            description: "Array of artists in order of original appearance.",
          },
          releaseName: {
            type: "string",
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the release/album",
          },
          releaseMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz release ID URI, formatted as mbid:<uuid>",
          },
          isrc: {
            type: "string",
            description: "The ISRC code associated with the recording",
          },
          originUri: {
            type: "string",
            format: "uri",
            description: "The exact URI where the listening event originated.",
          },
          musicServiceUri: {
            type: "string",
            format: "uri",
            description:
              "The canonical URI identifying the listening surface or music service.",
          },
          submissionClientAgent: {
            type: "string",
            maxLength: 256,
            maxGraphemes: 2560,
            description:
              "A user-agent style string specifying the user agent. e.g. tealtracker/0.0.1b (Linux; Android 13; SM-A715F). Defaults to 'manual/unknown' if not provided.",
          },
          playedTime: {
            type: "string",
            format: "datetime",
            description: "The datetime at which playback began.",
          },
        },
      },
      artist: {
        type: "object",
        required: ["artistName"],
        properties: {
          artistName: {
            type: "string",
            minLength: 1,
            maxLength: 256,
            maxGraphemes: 2560,
            description: "The name of the artist",
          },
          artistMbId: {
            type: "string",
            format: "uri",
            description:
              "The MusicBrainz artist ID URI, formatted as mbid:<uuid>",
          },
        },
      },
    },
  },
  FmTealFeedPlay: {
    lexicon: 1,
    id: "fm.teal.feed.play",
    description:
      "This lexicon is in a not officially released state. It is subject to change. | A declaration of a teal.fm play. Plays are submitted as a result of a user listening to a track. Plays should be marked as tracked when a user has listened to the entire track if it's under 2 minutes long, or half of the track's duration up to 4 minutes, whichever is longest.",
    defs: {
      main: {
        type: "record",
        key: "tid",
        record: {
          type: "object",
          required: ["trackName"],
          properties: {
            trackName: {
              type: "string",
              minLength: 1,
              maxLength: 256,
              maxGraphemes: 2560,
              description: "The name of the track",
            },
            trackMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz ID URI of the track, formatted as mbid:<uuid>",
            },
            recordingMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz recording ID URI of the track, formatted as mbid:<uuid>",
            },
            duration: {
              type: "integer",
              description: "The length of the track in seconds",
            },
            artistNames: {
              type: "array",
              items: {
                type: "string",
                minLength: 1,
                maxLength: 256,
                maxGraphemes: 2560,
              },
              description:
                "DEPRECATED: USE 'artists' INSTEAD. Array of artist names in order of original appearance.",
            },
            artistMbIds: {
              type: "array",
              items: {
                type: "string",
              },
              description:
                "DEPRECATED: USE 'artists' INSTEAD. Array of Musicbrainz artist IDs.",
            },
            artists: {
              type: "array",
              items: {
                type: "ref",
                ref: "lex:fm.teal.feed.defs#artist",
              },
              description: "Array of artists in order of original appearance.",
            },
            releaseName: {
              type: "string",
              maxLength: 256,
              maxGraphemes: 2560,
              description: "The name of the release/album",
            },
            releaseMbId: {
              type: "string",
              format: "uri",
              description:
                "The MusicBrainz release ID URI, formatted as mbid:<uuid>",
            },
            isrc: {
              type: "string",
              description: "The ISRC code associated with the recording",
            },
            originUri: {
              type: "string",
              format: "uri",
              description:
                "The exact URI where the listening event originated.",
            },
            musicServiceUri: {
              type: "string",
              format: "uri",
              description:
                "The canonical URI identifying the listening surface or music service.",
            },
            submissionClientAgent: {
              type: "string",
              maxLength: 256,
              maxGraphemes: 2560,
              description:
                "A metadata string specifying the user agent where the format is `<app-identifier>/<version> (<kernel/OS-base>; <platform/OS-version>; <device-model>)`. If string is provided, only `app-identifier` and `version` are required. `app-identifier` is recommended to be in reverse dns format. Defaults to 'manual/unknown' if unavailable or not provided.",
            },
            playedTime: {
              type: "string",
              format: "datetime",
              description: "The datetime at which playback began.",
            },
            trackDiscriminant: {
              type: "string",
              maxLength: 128,
              maxGraphemes: 1280,
              description:
                "Distinguishing information for track variants (e.g. 'Acoustic Version', 'Live at Wembley', 'Radio Edit', 'Demo'). Used to differentiate between different versions of the same base track while maintaining grouping capabilities.",
            },
            releaseDiscriminant: {
              type: "string",
              maxLength: 128,
              maxGraphemes: 1280,
              description:
                "Distinguishing information for release variants (e.g. 'Deluxe Edition', 'Remastered', '2023 Remaster', 'Special Edition'). Used to differentiate between different versions of the same base release while maintaining grouping capabilities.",
            },
          },
        },
      },
    },
  },
} as const satisfies Record<string, LexiconDoc>;

export const schemas = Object.values(schemaDict);
export const lexicons: Lexicons = new Lexicons(schemas);
export const ids = {
  AppRockskyActorDefs: "app.rocksky.actor.defs",
  AppRockskyActorGetActorAlbums: "app.rocksky.actor.getActorAlbums",
  AppRockskyActorGetActorArtists: "app.rocksky.actor.getActorArtists",
  AppRockskyActorGetActorCompatibility:
    "app.rocksky.actor.getActorCompatibility",
  AppRockskyActorGetActorLovedSongs: "app.rocksky.actor.getActorLovedSongs",
  AppRockskyActorGetActorNeighbours: "app.rocksky.actor.getActorNeighbours",
  AppRockskyActorGetActorPlaylists: "app.rocksky.actor.getActorPlaylists",
  AppRockskyActorGetActorScrobbles: "app.rocksky.actor.getActorScrobbles",
  AppRockskyActorGetActorSongs: "app.rocksky.actor.getActorSongs",
  AppRockskyActorGetProfile: "app.rocksky.actor.getProfile",
  AppBskyActorProfile: "app.bsky.actor.profile",
  AppRockskyActorProfile: "app.rocksky.actor.profile",
  AppRockskyActorStatus: "app.rocksky.actor.status",
  AppRockskyAlbum: "app.rocksky.album",
  AppRockskyAlbumDefs: "app.rocksky.album.defs",
  AppRockskyAlbumGetAlbum: "app.rocksky.album.getAlbum",
  AppRockskyAlbumGetAlbumTracks: "app.rocksky.album.getAlbumTracks",
  AppRockskyAlbumGetAlbums: "app.rocksky.album.getAlbums",
  AppRockskyApikeyCreateApikey: "app.rocksky.apikey.createApikey",
  AppRockskyApikeyDefs: "app.rocksky.apikey.defs",
  AppRockskyApikeysDefs: "app.rocksky.apikeys.defs",
  AppRockskyApikeyGetApikeys: "app.rocksky.apikey.getApikeys",
  AppRockskyApikeyRemoveApikey: "app.rocksky.apikey.removeApikey",
  AppRockskyApikeyUpdateApikey: "app.rocksky.apikey.updateApikey",
  AppRockskyArtist: "app.rocksky.artist",
  AppRockskyArtistDefs: "app.rocksky.artist.defs",
  AppRockskyArtistGetArtist: "app.rocksky.artist.getArtist",
  AppRockskyArtistGetArtistAlbums: "app.rocksky.artist.getArtistAlbums",
  AppRockskyArtistGetArtistEvents: "app.rocksky.artist.getArtistEvents",
  AppRockskyArtistGetArtistListeners: "app.rocksky.artist.getArtistListeners",
  AppRockskyArtistGetArtistRecentListeners:
    "app.rocksky.artist.getArtistRecentListeners",
  AppRockskyArtistGetArtistTracks: "app.rocksky.artist.getArtistTracks",
  AppRockskyArtistGetArtists: "app.rocksky.artist.getArtists",
  AppRockskyChartsDefs: "app.rocksky.charts.defs",
  AppRockskyChartsGetDecades: "app.rocksky.charts.getDecades",
  AppRockskyChartsGetScrobblesChart: "app.rocksky.charts.getScrobblesChart",
  AppRockskyChartsGetTopArtists: "app.rocksky.charts.getTopArtists",
  AppRockskyChartsGetTopScrobblers: "app.rocksky.charts.getTopScrobblers",
  AppRockskyChartsGetTopTracks: "app.rocksky.charts.getTopTracks",
  CommunityLexiconCalendarEvent: "community.lexicon.calendar.event",
  CommunityLexiconCalendarRsvp: "community.lexicon.calendar.rsvp",
  CommunityLexiconLocationAddress: "community.lexicon.location.address",
  CommunityLexiconLocationFsq: "community.lexicon.location.fsq",
  CommunityLexiconLocationGeo: "community.lexicon.location.geo",
  CommunityLexiconLocationHthree: "community.lexicon.location.hthree",
  AppRockskyEqualizerDefs: "app.rocksky.equalizer.defs",
  AppRockskyEqualizerDeletePreset: "app.rocksky.equalizer.deletePreset",
  AppRockskyEqualizer: "app.rocksky.equalizer",
  AppRockskyEqualizerListPresets: "app.rocksky.equalizer.listPresets",
  AppRockskyEqualizerPutPreset: "app.rocksky.equalizer.putPreset",
  AppRockskyEventDefs: "app.rocksky.event.defs",
  AppRockskyEventGetEvent: "app.rocksky.event.getEvent",
  AppRockskyEventGetEventRsvps: "app.rocksky.event.getEventRsvps",
  AppRockskyEventGetEvents: "app.rocksky.event.getEvents",
  AppRockskyEventMusic: "app.rocksky.event.music",
  AppRockskyEventCreateEvent: "app.rocksky.event.createEvent",
  AppRockskyEventDeleteEvent: "app.rocksky.event.deleteEvent",
  AppRockskyEventPutRsvp: "app.rocksky.event.putRsvp",
  AppRockskyFeedDefs: "app.rocksky.feed.defs",
  AppRockskyFeedDescribeFeedGenerator: "app.rocksky.feed.describeFeedGenerator",
  AppRockskyFeedGenerator: "app.rocksky.feed.generator",
  AppRockskyFeedGetAlbumRecommendations:
    "app.rocksky.feed.getAlbumRecommendations",
  AppRockskyFeedGetArtistRecommendations:
    "app.rocksky.feed.getArtistRecommendations",
  AppRockskyFeedGetFeed: "app.rocksky.feed.getFeed",
  AppRockskyFeedGetFeedGenerator: "app.rocksky.feed.getFeedGenerator",
  AppRockskyFeedGetFeedGenerators: "app.rocksky.feed.getFeedGenerators",
  AppRockskyFeedGetFeedSkeleton: "app.rocksky.feed.getFeedSkeleton",
  AppRockskyFeedGetRecommendations: "app.rocksky.feed.getRecommendations",
  AppRockskyFeedGetStories: "app.rocksky.feed.getStories",
  AppRockskyFeedSearch: "app.rocksky.feed.search",
  AppRockskyGraphDefs: "app.rocksky.graph.defs",
  AppRockskyGraphFollow: "app.rocksky.graph.follow",
  AppRockskyGraphFollowAccount: "app.rocksky.graph.followAccount",
  AppRockskyGraphGetFollowers: "app.rocksky.graph.getFollowers",
  AppRockskyGraphGetFollows: "app.rocksky.graph.getFollows",
  AppRockskyGraphGetKnownFollowers: "app.rocksky.graph.getKnownFollowers",
  AppRockskyGraphUnfollowAccount: "app.rocksky.graph.unfollowAccount",
  AppRockskyLibraryCreatePlaylist: "app.rocksky.library.createPlaylist",
  AppRockskyLibraryDeleteAlbum: "app.rocksky.library.deleteAlbum",
  AppRockskyLibraryDeletePlaylist: "app.rocksky.library.deletePlaylist",
  AppRockskyLibraryDeleteSong: "app.rocksky.library.deleteSong",
  AppRockskyLibraryGetAlbum: "app.rocksky.library.getAlbum",
  AppRockskyLibraryGetAlbumInfo: "app.rocksky.library.getAlbumInfo",
  AppRockskyLibraryGetAlbumList: "app.rocksky.library.getAlbumList",
  AppRockskyLibraryGetArtist: "app.rocksky.library.getArtist",
  AppRockskyLibraryGetArtistInfo: "app.rocksky.library.getArtistInfo",
  AppRockskyLibraryGetArtists: "app.rocksky.library.getArtists",
  AppRockskyLibraryGetCoverArtUrl: "app.rocksky.library.getCoverArtUrl",
  AppRockskyLibraryGetDownloadUrl: "app.rocksky.library.getDownloadUrl",
  AppRockskyLibraryGetGenres: "app.rocksky.library.getGenres",
  AppRockskyLibraryGetIndexes: "app.rocksky.library.getIndexes",
  AppRockskyLibraryGetInternetRadioStations:
    "app.rocksky.library.getInternetRadioStations",
  AppRockskyLibraryGetLicense: "app.rocksky.library.getLicense",
  AppRockskyLibraryGetLyrics: "app.rocksky.library.getLyrics",
  AppRockskyLibraryGetMusicDirectory: "app.rocksky.library.getMusicDirectory",
  AppRockskyLibraryGetMusicFolders: "app.rocksky.library.getMusicFolders",
  AppRockskyLibraryGetNowPlaying: "app.rocksky.library.getNowPlaying",
  AppRockskyLibraryGetPlayQueue: "app.rocksky.library.getPlayQueue",
  AppRockskyLibraryGetPlaylist: "app.rocksky.library.getPlaylist",
  AppRockskyLibraryGetPlaylists: "app.rocksky.library.getPlaylists",
  AppRockskyLibraryGetRandomSongs: "app.rocksky.library.getRandomSongs",
  AppRockskyLibraryGetScanStatus: "app.rocksky.library.getScanStatus",
  AppRockskyLibraryGetSimilarSongs: "app.rocksky.library.getSimilarSongs",
  AppRockskyLibraryGetSong: "app.rocksky.library.getSong",
  AppRockskyLibraryGetSongsByGenre: "app.rocksky.library.getSongsByGenre",
  AppRockskyLibraryGetStarred: "app.rocksky.library.getStarred",
  AppRockskyLibraryGetStreamUrl: "app.rocksky.library.getStreamUrl",
  AppRockskyLibraryGetTopSongs: "app.rocksky.library.getTopSongs",
  AppRockskyLibraryGetUser: "app.rocksky.library.getUser",
  AppRockskyLibraryPing: "app.rocksky.library.ping",
  AppRockskyLibrarySavePlayQueue: "app.rocksky.library.savePlayQueue",
  AppRockskyLibraryScrobble: "app.rocksky.library.scrobble",
  AppRockskyLibrarySearch: "app.rocksky.library.search",
  AppRockskyLibraryStar: "app.rocksky.library.star",
  AppRockskyLibraryStartScan: "app.rocksky.library.startScan",
  AppRockskyLibraryUnstar: "app.rocksky.library.unstar",
  AppRockskyLibraryUpdateNowPlaying: "app.rocksky.library.updateNowPlaying",
  AppRockskyLibraryUpdatePlaylist: "app.rocksky.library.updatePlaylist",
  AppRockskyLikeDislikeShout: "app.rocksky.like.dislikeShout",
  AppRockskyLikeDislikeSong: "app.rocksky.like.dislikeSong",
  AppRockskyLike: "app.rocksky.like",
  AppRockskyLikeLikeShout: "app.rocksky.like.likeShout",
  AppRockskyLikeLikeSong: "app.rocksky.like.likeSong",
  AppRockskyMirrorDefs: "app.rocksky.mirror.defs",
  AppRockskyMirrorGetMirrorSources: "app.rocksky.mirror.getMirrorSources",
  AppRockskyMirrorPutMirrorSource: "app.rocksky.mirror.putMirrorSource",
  AppRockskyNotificationDefs: "app.rocksky.notification.defs",
  AppRockskyNotificationGetUnreadCount:
    "app.rocksky.notification.getUnreadCount",
  AppRockskyNotificationListNotifications:
    "app.rocksky.notification.listNotifications",
  AppRockskyNotificationUpdateSeen: "app.rocksky.notification.updateSeen",
  AppRockskyPlayerAddDirectoryToQueue: "app.rocksky.player.addDirectoryToQueue",
  AppRockskyPlayerAddItemsToQueue: "app.rocksky.player.addItemsToQueue",
  AppRockskyPlayerDefs: "app.rocksky.player.defs",
  AppRockskyPlayerGetCurrentlyPlaying: "app.rocksky.player.getCurrentlyPlaying",
  AppRockskyPlayerGetPlaybackQueue: "app.rocksky.player.getPlaybackQueue",
  AppRockskyPlayerNext: "app.rocksky.player.next",
  AppRockskyPlayerPause: "app.rocksky.player.pause",
  AppRockskyPlayerPlay: "app.rocksky.player.play",
  AppRockskyPlayerPlayDirectory: "app.rocksky.player.playDirectory",
  AppRockskyPlayerPlayFile: "app.rocksky.player.playFile",
  AppRockskyPlayerPrevious: "app.rocksky.player.previous",
  AppRockskyPlayerSeek: "app.rocksky.player.seek",
  AppRockskyPlaylistAddSongs: "app.rocksky.playlist.addSongs",
  AppRockskyPlaylistCreatePlaylist: "app.rocksky.playlist.createPlaylist",
  AppRockskyPlaylistDefs: "app.rocksky.playlist.defs",
  AppRockskyPlaylistGetPlaylist: "app.rocksky.playlist.getPlaylist",
  AppRockskyPlaylistGetPlaylists: "app.rocksky.playlist.getPlaylists",
  AppRockskyPlaylistInsertDirectory: "app.rocksky.playlist.insertDirectory",
  AppRockskyPlaylistInsertFiles: "app.rocksky.playlist.insertFiles",
  AppRockskyPlaylist: "app.rocksky.playlist",
  AppRockskyPlaylistRemovePlaylist: "app.rocksky.playlist.removePlaylist",
  AppRockskyPlaylistRemoveTrack: "app.rocksky.playlist.removeTrack",
  AppRockskyPlaylistSong: "app.rocksky.playlist.song",
  AppRockskyPlaylistStartPlaylist: "app.rocksky.playlist.startPlaylist",
  AppRockskyPlaylistUpdatePlaylist: "app.rocksky.playlist.updatePlaylist",
  AppRockskyRadioDefs: "app.rocksky.radio.defs",
  AppRockskyRadio: "app.rocksky.radio",
  AppRockskyRockboxAudioSettings: "app.rocksky.rockbox.audio.settings",
  AppRockskyRockboxDefs: "app.rocksky.rockbox.defs",
  AppRockskyRockboxGetAudioSettings: "app.rocksky.rockbox.getAudioSettings",
  AppRockskyRockboxPutAudioSettings: "app.rocksky.rockbox.putAudioSettings",
  AppRockskyScrobbleCreateScrobble: "app.rocksky.scrobble.createScrobble",
  AppRockskyScrobbleDefs: "app.rocksky.scrobble.defs",
  AppRockskyScrobbleGetScrobble: "app.rocksky.scrobble.getScrobble",
  AppRockskyScrobbleGetScrobbles: "app.rocksky.scrobble.getScrobbles",
  AppRockskyScrobble: "app.rocksky.scrobble",
  AppRockskyShoutCreateShout: "app.rocksky.shout.createShout",
  AppRockskyShoutDefs: "app.rocksky.shout.defs",
  AppRockskyShoutGetAlbumShouts: "app.rocksky.shout.getAlbumShouts",
  AppRockskyShoutGetArtistShouts: "app.rocksky.shout.getArtistShouts",
  AppRockskyShoutGetProfileShouts: "app.rocksky.shout.getProfileShouts",
  AppRockskyShoutGetShoutReplies: "app.rocksky.shout.getShoutReplies",
  AppRockskyShoutGetTrackShouts: "app.rocksky.shout.getTrackShouts",
  AppRockskyShoutRemoveShout: "app.rocksky.shout.removeShout",
  AppRockskyShoutReplyShout: "app.rocksky.shout.replyShout",
  AppRockskyShoutReportShout: "app.rocksky.shout.reportShout",
  AppRockskyShout: "app.rocksky.shout",
  AppRockskySongCreateSong: "app.rocksky.song.createSong",
  AppRockskySongDefs: "app.rocksky.song.defs",
  AppRockskySongGetSong: "app.rocksky.song.getSong",
  AppRockskySongGetSongRecentListeners:
    "app.rocksky.song.getSongRecentListeners",
  AppRockskySongGetSongs: "app.rocksky.song.getSongs",
  AppRockskySongMatchSong: "app.rocksky.song.matchSong",
  AppRockskySong: "app.rocksky.song",
  AppRockskySpotifyDefs: "app.rocksky.spotify.defs",
  AppRockskySpotifyGetCurrentlyPlaying:
    "app.rocksky.spotify.getCurrentlyPlaying",
  AppRockskySpotifyNext: "app.rocksky.spotify.next",
  AppRockskySpotifyPause: "app.rocksky.spotify.pause",
  AppRockskySpotifyPlay: "app.rocksky.spotify.play",
  AppRockskySpotifyPrevious: "app.rocksky.spotify.previous",
  AppRockskySpotifySeek: "app.rocksky.spotify.seek",
  AppRockskyStatsDefs: "app.rocksky.stats.defs",
  AppRockskyStatsGetGlobalStats: "app.rocksky.stats.getGlobalStats",
  AppRockskyStatsGetStats: "app.rocksky.stats.getStats",
  AppRockskyStatsGetWrapped: "app.rocksky.stats.getWrapped",
  ComAtprotoRepoStrongRef: "com.atproto.repo.strongRef",
  AppRockskyThemeDefs: "app.rocksky.theme.defs",
  AppRockskyThemeGetThemeSettings: "app.rocksky.theme.getThemeSettings",
  AppRockskyThemePutThemeSettings: "app.rocksky.theme.putThemeSettings",
  FmTealAlphaActorDefs: "fm.teal.alpha.actor.defs",
  FmTealAlphaActorGetProfile: "fm.teal.alpha.actor.getProfile",
  FmTealAlphaActorGetProfiles: "fm.teal.alpha.actor.getProfiles",
  FmTealAlphaActorProfile: "fm.teal.alpha.actor.profile",
  FmTealAlphaActorSearchActors: "fm.teal.alpha.actor.searchActors",
  FmTealAlphaActorStatus: "fm.teal.alpha.actor.status",
  FmTealAlphaFeedDefs: "fm.teal.alpha.feed.defs",
  FmTealAlphaFeedGetActorFeed: "fm.teal.alpha.feed.getActorFeed",
  FmTealAlphaFeedGetPlay: "fm.teal.alpha.feed.getPlay",
  FmTealAlphaFeedPlay: "fm.teal.alpha.feed.play",
  FmTealActorStatus: "fm.teal.actor.status",
  FmTealFeedDefs: "fm.teal.feed.defs",
  FmTealFeedPlay: "fm.teal.feed.play",
};
