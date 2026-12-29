import styled from "@emotion/styled";
import { ExternalLink } from "@styled-icons/evaicons-solid";
import { useParams, useSearch } from "@tanstack/react-router";
import ProfileRadio from "../../../../shared/ProfileRadio";
import { API_URL } from "../../consts";
import Avatar from "../../components/UserAvatar";
import { Tab, Tabs } from "baseui/tabs-motion";
import { HeadingMedium, LabelLarge } from "baseui/typography";
import dayjs from "dayjs";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import _ from "lodash";
import { useEffect, useMemo, useRef, useState } from "react";
import { profilesAtom } from "../../atoms/profiles";
import { profileAtom } from "../../atoms/profile";
import { userAtom } from "../../atoms/user";
import Shout from "../../components/Shout/Shout";
import {
  useProfileByDidQuery,
  useProfileStatsByDidQuery,
} from "../../hooks/useProfile";
import { NewUserGuide, OnboardingModal } from "../../components/Onboarding";
import Main from "../../layouts/Main";
import Library from "./library";
import LovedTracks from "./lovedtracks";
import Overview from "./overview";
import Playlists from "./playlists";
import { Button } from "baseui/button";
import { IconPlus, IconCheck } from "@tabler/icons-react";
import { followsAtom } from "../../atoms/follows";
import { redirectToSignIn } from "../../../../shared/browser-session";
import {
  useFollowAccountMutation,
  useFollowersQuery,
  useUnfollowAccountMutation,
} from "../../hooks/useGraph";
import Follows from "./follows";
import Followers from "./followers";
import { useProfileActiveTab } from "../../atoms/tab";
import Circles from "./circles";
import TopTrack from "./toptrack";
import { useArtistsQuery } from "../../hooks/useLibrary";
import { getLastDays } from "../../lib/date";
import { Link } from "@tanstack/react-router";
import ContentLoader from "react-content-loader";
import { PillLink } from "../../components/PillButton";
import ShareOnBluesky from "../../components/ShareOnBluesky";
import NowPlayingBar from "../../components/NowPlayingBar";

// Below the fixed navbar (Navbar.tsx, 80px). The mini header and the tab strip
// stack under it once the profile header has scrolled away.
const NAVBAR_HEIGHT = 80;
const MINI_HEADER_HEIGHT = 56;

// Out of the flow (the negative margin cancels its height) so showing it
// never moves the page.
const MiniHeader = styled.div<{ visible: boolean }>`
  position: sticky;
  top: ${NAVBAR_HEIGHT}px;
  z-index: 2;
  height: ${MINI_HEADER_HEIGHT}px;
  margin-bottom: -${MINI_HEADER_HEIGHT}px;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  background-color: var(--color-background);
  opacity: ${({ visible }) => (visible ? 1 : 0)};
  pointer-events: ${({ visible }) => (visible ? "auto" : "none")};
  transition: opacity 150ms ease;
`;

const MiniName = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.2;

  & > * {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
`;

const Group = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: flex-start;
  margin-top: 20px;
`;

const ProfileInfo = styled.div`
  display: flex;
  flex-direction: row;
  flex: 1;
`;

export type ProfileProps = {
  activeKey?: string;
};

function Profile(props: ProfileProps) {
  const [follows, setFollows] = useAtom(followsAtom);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [profiles, setProfiles] = useAtom(profilesAtom);
  const { did } = useParams({ strict: false });
  const profile = useProfileByDidQuery(did!);
  const [activeKey, setActiveKey] = useProfileActiveTab(profile.data?.did || did);
  const setUser = useSetAtom(userAtom);
  const { tab } = useSearch({ strict: false });
  const [range, setRange] = useState<[Date, Date] | []>(getLastDays(7));
  const { data: artists } = useArtistsQuery(did!, 0, 100, ...range);
  const { mutate: followAccount } = useFollowAccountMutation();
  const { mutate: unfollowAccount } = useUnfollowAccountMutation();
  const currentDid = localStorage.getItem("did");
  const loggedInProfile = useAtomValue(profileAtom);
  const profileStats = useProfileStatsByDidQuery(did!);
  // "My own profile" — match against the stored did OR the logged-in profile
  // (did/handle), since localStorage "did" is not always set for a session.
  const isOwnProfile =
    !!profile.data?.did &&
    (profile.data.did === currentDid ||
      profile.data.did === loggedInProfile?.did ||
      (!!loggedInProfile?.handle &&
        profile.data.handle === loggedInProfile.handle));
  // isSuccess, not `data !== undefined`: a failed stats fetch must never be
  // read as "no scrobbles yet", or an established listener gets the onboarding
  // flow on their own profile.
  const isNewUser =
    isOwnProfile &&
    profileStats.isSuccess &&
    (profileStats.data?.scrobbles ?? 0) === 0;
  const { data, isLoading } = useFollowersQuery(
    profile.data?.did,
    1,
    currentDid ? [currentDid] : undefined,
  );
  const tags = useMemo(() => {
    if (!artists) {
      return [];
    }

    if (artists.length === 0) {
      setRange([]);
    }

    return Array.from(
      new Set(
        artists
          .filter((x) => x.tags)
          .map((x) => x.tags)
          .flat(),
      ),
    ).slice(0, 20);
  }, [artists]);

  const onFollow = () => {
    if (!localStorage.getItem("token")) {
      redirectToSignIn();
      return;
    }

    if (!profile.data) return;

    setFollows((prev) => new Set(prev).add(profile.data.did));
    followAccount(profile.data.did);
  };

  const onUnfollow = () => {
    if (!localStorage.getItem("token")) {
      redirectToSignIn();
      return;
    }
    if (!profile.data) return;

    setFollows((prev) => {
      const newSet = new Set(prev);
      newSet.delete(profile.data.did);
      return newSet;
    });
    unfollowAccount(profile.data.did);
  };

  // A route that targets a specific tab (/profile/$did/library, ...) wins;
  // otherwise keep whatever tab was last selected for this profile.
  useEffect(() => {
    if (!props.activeKey) {
      return;
    }
    setActiveKey(props.activeKey.split("/")[0]);
  }, [props.activeKey, setActiveKey]);

  useEffect(() => {
    if (!data || isLoading) {
      return;
    }
    setFollows((prev) => {
      const newSet = new Set(prev);
      if (!profile.data) return newSet;
      if (
        data.followers.some((follower) => follower.did === currentDid)
      ) {
        newSet.add(profile.data.did);
      } else {
        newSet.delete(profile.data.did);
      }
      return newSet;
    });
  }, [
    data,
    isLoading,
    currentDid,
    setFollows,
    profile.data?.did,
    profile.data,
  ]);

  useEffect(() => {
    if (tab === undefined) {
      return;
    }

    setActiveKey(1);
  }, [tab, setActiveKey]);

  // Auto-open the onboarding modal once for a brand-new user (empty profile).
  const ownerId = currentDid || loggedInProfile?.did || profile.data?.did;
  useEffect(() => {
    if (!isNewUser || !ownerId) {
      return;
    }
    const seenKey = `rocksky:onboarding-seen:${ownerId}`;
    if (localStorage.getItem(seenKey)) {
      return;
    }
    setIsOnboardingOpen(true);
    localStorage.setItem(seenKey, "1");
  }, [isNewUser, ownerId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: <reason>want to run only on profile.data changes</reason>
  useEffect(() => {
    if (profile.isLoading || profile.isError) {
      return;
    }

    if (!profile.data || !did) {
      return;
    }

    setUser({
      avatar: profile.data.avatar,
      displayName: profile.data.displayName,
      handle: profile.data.handle,
      spotifyUser: {
        isBeta: profile.data.spotifyUser?.isBetaUser,
      },
      spotifyConnected: profile.data.spotifyConnected,
      did: profile.data.did,
    });

    setProfiles((profiles) => ({
      ...profiles,
      [did]: {
        avatar: profile.data.avatar,
        displayName: profile.data.displayName,
        handle: profile.data.handle,
        spotifyConnected: profile.data.spotifyConnected,
        createdAt: profile.data.createdAt,
        did,
      },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.data, profile.isLoading, profile.isError, did]);

  if (!did) {
    return;
  }

  // Shared by the profile header and the pinned mini header.
  const followButtons = (marginTop: string) =>
    !isOwnProfile && (
      <>
        {!follows.has(profile.data?.did || "") && !isLoading && (
          <Button
            shape="pill"
            size="compact"
            startEnhancer={<IconPlus size={18} />}
            onClick={onFollow}
            overrides={{
              BaseButton: {
                style: {
                  marginTop,
                  minWidth: "120px",
                  backgroundColor: "var(--color-primary)",
                  color: "var(--color-on-primary)",
                  ":hover": {
                    backgroundColor: "var(--color-primary)",
                  },
                  ":focus": {
                    backgroundColor: "var(--color-primary)",
                  },
                },
              },
            }}
          >
            Follow
          </Button>
        )}
        {follows.has(profile.data?.did || "") && !isLoading && (
          <Button
            shape="pill"
            size="compact"
            startEnhancer={<IconCheck size={18} />}
            onClick={onUnfollow}
            overrides={{
              BaseButton: {
                style: {
                  marginTop,
                  minWidth: "120px",
                  backgroundColor: "var(--color-default-button)",
                  color: "var(--color-text)",
                  ":hover": {
                    backgroundColor: "var(--color-default-button)",
                  },
                  ":focus": {
                    backgroundColor: "var(--color-default-button)",
                  },
                },
              },
            }}
          >
            Following
          </Button>
        )}
      </>
    );

  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHidden, setHeaderHidden] = useState(false);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setHeaderHidden(
          !entry.isIntersecting &&
            entry.boundingClientRect.bottom <= NAVBAR_HEIGHT + MINI_HEADER_HEIGHT,
        ),
      { rootMargin: `-${NAVBAR_HEIGHT + MINI_HEADER_HEIGHT}px 0px 0px 0px` },
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, [profile.isLoading]);

  return (
    <Main>
      <div className="pb-[100px] pt-[75px]">
        {!profile.isLoading && (
          <MiniHeader visible={headerHidden} aria-hidden={!headerHidden}>
            <Avatar
              name={profiles[did]?.displayName}
              src={profiles[did]?.avatar}
              size="36px"
            />
            <MiniName>
              <b className="text-[15px] text-[var(--color-text)]">
                {profiles[did]?.displayName || profiles[did]?.handle}
              </b>
              <span
                className="text-[13px] text-[var(--color-text-muted)]"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                @{profiles[did]?.handle}
              </span>
            </MiniName>
            {followButtons("0px")}
          </MiniHeader>
        )}
        <div className="mb-[50px]">
          {profile.isLoading && (
            <ContentLoader
              width="100%"
              height={200}
              viewBox="0 0 800 200"
              backgroundColor="var(--color-skeleton-background)"
              foregroundColor="var(--color-skeleton-foreground)"
            >
              {/* Avatar circle */}
              <circle cx="75" cy="75" r="75" />
              {/* Display name */}
              <rect x="180" y="30" rx="4" ry="4" width="250" height="24" />
              {/* Handle */}
              <rect x="180" y="70" rx="3" ry="3" width="180" height="16" />
              {/* Scrobbling since text */}
              <rect x="370" y="70" rx="3" ry="3" width="200" height="16" />
              {/* View on PDSls button */}
              <rect x="180" y="120" rx="8" ry="8" width="180" height="48" />
              {/* Follow button */}
              <rect x="680" y="30" rx="20" ry="20" width="120" height="40" />
            </ContentLoader>
          )}
          {!profile.isLoading && (
            <Group ref={headerRef}>
              <ProfileInfo>
                <div className="mr-[20px]">
                  <Avatar
                    name={profiles[did]?.displayName}
                    src={profiles[did]?.avatar}
                    size="150px"
                  />
                </div>
                <div
                  style={{ marginTop: profiles[did]?.displayName ? 10 : 30 }}
                >
                  <HeadingMedium
                    marginTop="0px"
                    marginBottom={0}
                    className="!text-[var(--color-text)]"
                  >
                    {profiles[did]?.displayName}
                  </HeadingMedium>
                  <LabelLarge>
                    <a
                      href={`https://bsky.app/profile/${profiles[did]?.handle}`}
                      className="no-underline text-[var(--color-primary)]"
                      target="_blank"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      @{profiles[did]?.handle}
                    </a>
                    <span className="text-[var(--color-text-muted)] text-[15px]">
                      {" "}
                      • scrobbling since{" "}
                      <span style={{ fontFamily: "var(--font-mono)" }}>
                        {dayjs(profiles[did]?.createdAt).format("DD MMM YYYY")}
                      </span>
                    </span>
                  </LabelLarge>
                  <div className="flex items-center gap-[12px] mt-[20px]">
                    <PillLink
                      href={`https://pdsls.dev/at/${profiles[did]?.did}`}
                      target="_blank"
                    >
                      <ExternalLink size={16} />
                      View on PDSls
                    </PillLink>
                    <ShareOnBluesky
                      text={`Check out ${profiles[did]?.displayName || profiles[did]?.handle}'s music taste on Rocksky 🎵\n${window.location.href}`}
                    />
                  </div>
                </div>
              </ProfileInfo>
              {followButtons("12px")}
            </Group>
          )}
          {tags.length > 0 && (
            <div className="mt-[30px] mb-[35px] [&:has(+[data-profile-radio])]:mb-[12px] flex flex-wrap">
              {tags.map((genre) => (
                <Link
                  to={`/genre/${genre}` as string}
                  className="mr-[15px] mb-[5px] text-[var(--color-genre)] text-[13px] whitespace-nowrap no-underline"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  # {genre}
                </Link>
              ))}
            </div>
          )}
          {profile.data?.did && (
            <ProfileRadio
              key={profile.data.did}
              did={profile.data.did}
              owner={isOwnProfile}
              apiUrl={API_URL}
            />
          )}
          {!profile.isLoading && (
            <NowPlayingBar did={profiles[did]?.did || did} />
          )}

          <div className="mt-[20px] flex justify-end">
            <TopTrack />
          </div>
        </div>

        {isNewUser ? (
          <NewUserGuide
            displayName={
              profiles[did]?.displayName || profile.data?.displayName
            }
            onShowSteps={() => setIsOnboardingOpen(true)}
          />
        ) : (
          <>
            <Tabs
              activeKey={activeKey}
              onChange={({ activeKey }) => {
                setActiveKey(activeKey);
              }}
              overrides={{
                // TabList sits inside TabBar, which is exactly its height:
                // sticky has to go on TabBar, whose parent spans the panels.
                TabBar: {
                  style: {
                    position: "sticky",
                    top: `${NAVBAR_HEIGHT + MINI_HEADER_HEIGHT}px`,
                    zIndex: 2,
                    backgroundColor: "var(--color-background)",
                  },
                },
                TabHighlight: {
                  style: {
                    backgroundColor: "var(--color-purple)",
                  },
                },
                TabBorder: {
                  style: {
                    display: "none",
                  },
                },
              }}
              activateOnFocus
            >
              <Tab
                title="Overview"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Overview />
              </Tab>
              <Tab
                title="Library"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Library
                  activeKey={_.get(props, "activeKey", "").split("/")[1]}
                />
              </Tab>
              <Tab
                title="Followers"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Followers />
              </Tab>
              <Tab
                title="Following"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Follows />
              </Tab>
              <Tab
                title="Circles"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Circles />
              </Tab>
              <Tab
                title="Loved Tracks"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <LovedTracks />
              </Tab>
              <Tab
                title="Playlists"
                overrides={{
                  Tab: {
                    style: {
                      color: "var(--color-text)",
                      backgroundColor: "var(--color-background) !important",
                    },
                  },
                }}
              >
                <Playlists />
              </Tab>
            </Tabs>
            <Shout type="profile" />
          </>
        )}
      </div>
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        displayName={profiles[did]?.displayName || profile.data?.displayName}
      />
    </Main>
  );
}

export default Profile;
