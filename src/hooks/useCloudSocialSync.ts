import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { User as FirebaseAuthUser } from 'firebase/auth';
import { SAMPLE_SONGS } from '../data/mockData';
import {
  ChatMessage,
  FriendRequest,
  LoungeConversation,
  LoungeUser,
  PrivacyMode,
  Song,
  UserProfile,
} from '../types';
import {
  CloudConversationDoc,
  CloudFriendRequest,
  CloudFriendship,
  PublicProfileDoc,
  cloudConversationToLoungeConversation,
  formatCloudTimestamp,
  publicProfileToLoungeUser,
  sortPair,
  subscribeConversationMessages,
  subscribeConversations,
  subscribeDiscoverableProfiles,
  subscribeFriendRequests,
  subscribeFriendships,
  syncUserProfileToFirestore,
  updateLiveListeningPresence,
} from '../services/socialFirestoreService';
import { realtimePresence } from '../services/realtimePresenceService';
import { getPlaybackTime, subscribePlaybackTime } from '../services/playbackTimeStore';

export interface UseCloudSocialSyncParams {
  firebaseUser: FirebaseAuthUser | null;
  currentUserProfile: UserProfile;
  youtubeHandle?: string;
  currentSong: Song | null;
  privacyMode: PrivacyMode;
  activeChatUser: LoungeUser | null;
  selectedDrawerUser: LoungeUser | null;
  blockedUserIds: string[];
  loungeUsers: LoungeUser[];
  friendsList: LoungeUser[];
  friendRequests: FriendRequest[];
  conversations: LoungeConversation[];
}

/**
 * Manages Firestore real-time social listeners, live presence heartbeats,
 * cross-tab BroadcastChannel listeners, and unified Cloud + Local social models.
 */
export function useCloudSocialSync({
  firebaseUser,
  currentUserProfile,
  youtubeHandle,
  currentSong,
  privacyMode,
  activeChatUser,
  selectedDrawerUser,
  blockedUserIds,
  loungeUsers,
  friendsList,
  friendRequests,
  conversations,
}: UseCloudSocialSyncParams) {
  const [cloudProfiles, setCloudProfiles] = useState<PublicProfileDoc[]>([]);
  const [cloudIncomingRequests, setCloudIncomingRequests] = useState<CloudFriendRequest[]>([]);
  const [cloudOutgoingRequests, setCloudOutgoingRequests] = useState<CloudFriendRequest[]>([]);
  const [cloudFriendships, setCloudFriendships] = useState<CloudFriendship[]>([]);
  const [cloudConversations, setCloudConversations] = useState<CloudConversationDoc[]>([]);
  const [activeCloudMessages, setActiveCloudMessages] = useState<ChatMessage[]>([]);
  const [realLiveListeners, setRealLiveListeners] = useState<LoungeUser[]>([]);

  const resetCloudSocialState = useCallback(() => {
    setCloudProfiles([]);
    setCloudIncomingRequests([]);
    setCloudOutgoingRequests([]);
    setCloudFriendships([]);
    setCloudConversations([]);
    setActiveCloudMessages([]);
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      resetCloudSocialState();
    }
  }, [firebaseUser, resetCloudSocialState]);

  // Keep latest profile/song values in a ref so reconnects & profile updates always use fresh state
  const latestSyncContextRef = useRef({
    firebaseUser,
    currentUserProfile,
    youtubeHandle,
    currentSong,
    privacyMode,
  });
  latestSyncContextRef.current = {
    firebaseUser,
    currentUserProfile,
    youtubeHandle,
    currentSong,
    privacyMode,
  };

  // Sync authenticated profile & attach real-time Firestore social listeners
  useEffect(() => {
    if (!firebaseUser) return;
    const myUid = firebaseUser.uid;

    const runProfileSync = () => {
      const ctx = latestSyncContextRef.current;
      if (!ctx.firebaseUser) return;
      void syncUserProfileToFirestore({
        firebaseUser: ctx.firebaseUser,
        displayName: ctx.currentUserProfile.name,
        handle:
          ctx.youtubeHandle ||
          (ctx.firebaseUser.email ? `@${ctx.firebaseUser.email.split('@')[0]}` : undefined),
        avatarUrl: ctx.currentUserProfile.avatarUrl,
        avatarSeed: ctx.currentUserProfile.avatarSeed,
        avatarGradient: ctx.currentUserProfile.avatarGradient,
        city: ctx.currentUserProfile.city,
        bio: ctx.currentUserProfile.bio,
        topGenres: ctx.currentUserProfile.topGenres,
        currentSong: ctx.currentSong,
        currentSecond: Math.floor(getPlaybackTime().currentTime),
        statusBubble: ctx.currentSong
          ? `${ctx.currentSong.title} dinliyor`
          : 'ListenHub ağında aktif',
        privacyMode: ctx.privacyMode,
      }).catch(() => {});
    };

    runProfileSync();
    window.addEventListener('online', runProfileSync);

    const unsubProfiles = subscribeDiscoverableProfiles(myUid, setCloudProfiles);
    const unsubReqs = subscribeFriendRequests(myUid, ({ incoming, outgoing }) => {
      setCloudIncomingRequests(incoming);
      setCloudOutgoingRequests(outgoing);
    });
    const unsubFriends = subscribeFriendships(myUid, setCloudFriendships);
    const unsubConvs = subscribeConversations(myUid, setCloudConversations);

    return () => {
      window.removeEventListener('online', runProfileSync);
      unsubProfiles();
      unsubReqs();
      unsubFriends();
      unsubConvs();
    };
  }, [
    firebaseUser?.uid,
    currentUserProfile.name,
    currentUserProfile.city,
    currentUserProfile.bio,
    currentUserProfile.avatarUrl,
    privacyMode,
  ]);

  // Periodic live listening heartbeat to /publicProfiles/{uid}
  const latestSongRef = useRef<Song | null>(currentSong);
  latestSongRef.current = currentSong;

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const sendPulse = () => {
      const song = latestSongRef.current;
      const sec = Math.floor(getPlaybackTime().currentTime);
      void updateLiveListeningPresence({
        uid,
        currentSong: song,
        currentSecond: sec,
        statusBubble: song
          ? `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, '0')} · ${song.title}`
          : 'ListenHub ağında aktif',
        isOnline: true,
      }).catch(() => {});
    };
    sendPulse();
    const timer = setInterval(sendPulse, 25000);
    return () => clearInterval(timer);
  }, [firebaseUser?.uid, currentSong?.id]);

  // Subscribe to real-time messages for the currently open cloud conversation
  useEffect(() => {
    if (!firebaseUser || !activeChatUser?.isRealUser) {
      setActiveCloudMessages([]);
      return;
    }
    const myUid = firebaseUser.uid;
    const targetId = activeChatUser.id;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const [uidA, uidB] = sortPair(myUid, targetId);
      const pairId = `${uidA}_${uidB}`;
      unsub = subscribeConversationMessages(
        pairId,
        uidA,
        uidB,
        myUid,
        setActiveCloudMessages
      );
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      unsub?.();
    };
  }, [firebaseUser?.uid, activeChatUser?.id, activeChatUser?.isRealUser]);

  // Real-time Heartbeat & Cross-Tab Presence (BroadcastChannel)
  useEffect(() => {
    if (!currentSong) {
      setRealLiveListeners([]);
      return;
    }
    realtimePresence.startHeartbeatCycle();
    const unsub = realtimePresence.subscribeToRealListeners(currentSong.id, (realUsers) => {
      setRealLiveListeners(realUsers);
    });
    return () => {
      unsub();
      realtimePresence.stopHeartbeatCycle();
    };
  }, [currentSong?.id]);

  useEffect(() => {
    if (!currentSong) return;
    const clientUid =
      firebaseUser?.uid ||
      (typeof window !== 'undefined'
        ? localStorage.getItem('listenhub_client_uid') ||
          (() => {
            const id = 'u_' + Math.random().toString(36).substring(2, 9);
            try {
              localStorage.setItem('listenhub_client_uid', id);
            } catch {
              // ignore storage errors
            }
            return id;
          })()
        : 'user_me');

    let lastBroadcastSec = -10;
    const pushPresence = (force = false) => {
      const sec = Math.floor(getPlaybackTime().currentTime);
      if (!force && Math.abs(sec - lastBroadcastSec) < 5) return;
      lastBroadcastSec = sec;
      realtimePresence.updateLocalUserPresence({
        userId: clientUid,
        name: currentUserProfile.name,
        avatarUrl: currentUserProfile.avatarUrl,
        avatarGradient: currentUserProfile.avatarGradient,
        avatarSeed: currentUserProfile.avatarSeed,
        city: currentUserProfile.city,
        currentSong,
        currentSecond: sec,
        trustScore: currentUserProfile.trustScore,
        statusBubble: `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, '0')} anında aynı frekansta`,
      });
    };

    pushPresence(true);
    return subscribePlaybackTime(() => pushPresence(false));
  }, [
    firebaseUser?.uid,
    currentSong?.id,
    currentSong?.title,
    currentUserProfile.name,
    currentUserProfile.city,
    currentUserProfile.avatarUrl,
    currentUserProfile.avatarGradient,
    currentUserProfile.avatarSeed,
    currentUserProfile.trustScore,
  ]);

  const cloudProfileMap = useMemo(() => {
    const map = new Map<string, PublicProfileDoc>();
    cloudProfiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [cloudProfiles]);

  const cloudFriendUidSet = useMemo(() => {
    const set = new Set<string>();
    if (!firebaseUser) return set;
    cloudFriendships.forEach((f) => {
      const otherUid = f.uidA === firebaseUser.uid ? f.uidB : f.uidA;
      set.add(otherUid);
    });
    return set;
  }, [cloudFriendships, firebaseUser]);

  const discoverableCloudUsers = useMemo<LoungeUser[]>(() => {
    const incomingFromSet = new Set(cloudIncomingRequests.map((r) => r.fromUid));
    const outgoingToSet = new Set(cloudOutgoingRequests.map((r) => r.toUid));
    return cloudProfiles.map((p) => {
      if (cloudFriendUidSet.has(p.uid)) {
        return publicProfileToLoungeUser(p, 'friends');
      }
      if (incomingFromSet.has(p.uid)) {
        return publicProfileToLoungeUser(p, 'pending', 'incoming');
      }
      if (outgoingToSet.has(p.uid)) {
        return publicProfileToLoungeUser(p, 'pending', 'outgoing');
      }
      return publicProfileToLoungeUser(p, 'none');
    });
  }, [cloudProfiles, cloudFriendUidSet, cloudIncomingRequests, cloudOutgoingRequests]);

  const mergedFriendsList = useMemo<LoungeUser[]>(() => {
    const realFriends: LoungeUser[] = [];
    cloudFriendUidSet.forEach((uid) => {
      const p = cloudProfileMap.get(uid);
      if (p) {
        realFriends.push(publicProfileToLoungeUser(p, 'friends'));
      } else {
        const conv = cloudConversations.find((c) => c.uidA === uid || c.uidB === uid);
        const summary = conv ? (conv.uidA === uid ? conv.participantA : conv.participantB) : null;
        if (summary) {
          realFriends.push({
            id: summary.uid,
            name: summary.name,
            age: 24,
            city: summary.city,
            avatarSeed: summary.avatarSeed,
            avatarGradient: summary.avatarGradient,
            avatarUrl: summary.avatarUrl,
            platform: 'youtube_music',
            currentSecond: 0,
            topArtists: ['ListenHub'],
            bio: 'ListenHub arkadaşı.',
            trustScore: 98,
            lastHeartbeatAgoSeconds: 30,
            isOnline: false,
            distanceKm: 1.5,
            friendStatus: 'friends',
            isRealUser: true,
          });
        }
      }
    });
    const realIds = new Set(realFriends.map((f) => f.id));
    return [...realFriends, ...friendsList.filter((f) => !realIds.has(f.id))];
  }, [cloudFriendUidSet, cloudProfileMap, cloudConversations, friendsList]);

  const mergedIncomingRequests = useMemo<FriendRequest[]>(() => {
    const realReqs: FriendRequest[] = cloudIncomingRequests.map((r) => {
      const liveProfile = cloudProfileMap.get(r.fromUid);
      const fromUser: LoungeUser = liveProfile
        ? publicProfileToLoungeUser(liveProfile, 'pending', 'incoming')
        : {
            id: r.fromUid,
            name: r.fromName,
            age: 24,
            city: r.fromCity,
            avatarSeed: r.fromAvatarSeed,
            avatarGradient: r.fromAvatarGradient,
            avatarUrl: r.fromAvatarUrl,
            platform: 'youtube_music',
            currentSecond: 0,
            topArtists: ['ListenHub'],
            bio: 'ListenHub dinleyicisi.',
            trustScore: 98,
            lastHeartbeatAgoSeconds: 10,
            isOnline: true,
            distanceKm: 1.5,
            friendStatus: 'pending',
            friendDirection: 'incoming',
            isRealUser: true,
          };
      return {
        id: r.pairId,
        fromUser,
        timestamp: formatCloudTimestamp(r.createdAt),
        songContext: r.songContext,
        status: r.status,
        isCloudRequest: true,
      };
    });
    const realIds = new Set(realReqs.map((r) => r.id));
    return [...realReqs, ...friendRequests.filter((r) => !realIds.has(r.id))];
  }, [cloudIncomingRequests, cloudProfileMap, friendRequests]);

  const mergedOutgoingRequestUsers = useMemo<LoungeUser[]>(() => {
    const realOut: LoungeUser[] = cloudOutgoingRequests.map((r) => {
      const liveProfile = cloudProfileMap.get(r.toUid);
      if (liveProfile) return publicProfileToLoungeUser(liveProfile, 'pending', 'outgoing');
      return {
        id: r.toUid,
        name: 'ListenHub Dinleyicisi',
        age: 24,
        city: 'Türkiye',
        avatarSeed: 'LH',
        avatarGradient: 'from-emerald-500 to-teal-700',
        platform: 'youtube_music',
        currentSecond: 0,
        topArtists: ['ListenHub'],
        bio: 'Bekleyen arkadaşlık isteği.',
        trustScore: 98,
        lastHeartbeatAgoSeconds: 15,
        isOnline: false,
        distanceKm: 2.0,
        friendStatus: 'pending',
        friendDirection: 'outgoing',
        isRealUser: true,
      };
    });
    const realIds = new Set(realOut.map((u) => u.id));
    const localPending = loungeUsers.filter(
      (u) => u.friendStatus === 'pending' && !realIds.has(u.id)
    );
    return [...realOut, ...localPending];
  }, [cloudOutgoingRequests, cloudProfileMap, loungeUsers]);

  const mergedConversations = useMemo<LoungeConversation[]>(() => {
    const blockedSet = new Set(blockedUserIds);
    if (!firebaseUser) {
      return conversations.filter((c) => !blockedSet.has(c.user.id));
    }
    const mappedCloud: LoungeConversation[] = cloudConversations.map((conv) => {
      const otherUid = conv.uidA === firebaseUser.uid ? conv.uidB : conv.uidA;
      const isSelected = activeChatUser?.id === otherUid;
      return cloudConversationToLoungeConversation(
        conv,
        firebaseUser.uid,
        cloudProfileMap,
        cloudFriendUidSet,
        isSelected ? activeCloudMessages : []
      );
    });
    const cloudUserIds = new Set(mappedCloud.map((c) => c.user.id));
    return [
      ...mappedCloud,
      ...conversations.filter((c) => !cloudUserIds.has(c.user.id)),
    ].filter((c) => !blockedSet.has(c.user.id));
  }, [
    firebaseUser,
    cloudConversations,
    cloudProfileMap,
    cloudFriendUidSet,
    activeChatUser?.id,
    activeCloudMessages,
    conversations,
    blockedUserIds,
  ]);

  const combinedLoungeUsers = useMemo(() => {
    const blockedSet = new Set(blockedUserIds);
    const onlineCloud = discoverableCloudUsers.filter((u) => u.isOnline && !blockedSet.has(u.id));
    const mergedReal = [...onlineCloud, ...realLiveListeners.filter((u) => !blockedSet.has(u.id))];
    if (mergedReal.length === 0) return loungeUsers.filter((u) => !blockedSet.has(u.id));
    const seen = new Set<string>();
    const dedupedReal: LoungeUser[] = [];
    for (const u of mergedReal) {
      if (!seen.has(u.id)) {
        seen.add(u.id);
        dedupedReal.push(u);
      }
    }
    const filteredSimulated = loungeUsers.filter((u) => !seen.has(u.id) && !blockedSet.has(u.id));
    return [...dedupedReal, ...filteredSimulated];
  }, [discoverableCloudUsers, realLiveListeners, loungeUsers, blockedUserIds]);

  const activeSongListeners = useMemo(() => {
    if (!currentSong) return [];
    const isCatalogRoomSong = SAMPLE_SONGS.some(
      (s) =>
        s.id === currentSong.id ||
        (s.title.trim().toLowerCase() === currentSong.title.trim().toLowerCase() &&
          s.artist.trim().toLowerCase() === currentSong.artist.trim().toLowerCase())
    );
    if (isCatalogRoomSong) {
      return combinedLoungeUsers;
    }
    const songTitleLower = currentSong.title.trim().toLowerCase();
    return combinedLoungeUsers.filter(
      (u) =>
        u.isRealUser &&
        (u.currentSong?.id === currentSong.id ||
          (u.currentSong?.title &&
            u.currentSong.title.trim().toLowerCase() === songTitleLower))
    );
  }, [currentSong, combinedLoungeUsers]);

  const resolvedDrawerUser = useMemo(() => {
    if (!selectedDrawerUser) return null;
    if (selectedDrawerUser.isRealUser) {
      const fresh = discoverableCloudUsers.find((u) => u.id === selectedDrawerUser.id);
      if (fresh) return fresh;
      const friendMatch = mergedFriendsList.find((u) => u.id === selectedDrawerUser.id);
      if (friendMatch) return friendMatch;
    }
    return selectedDrawerUser;
  }, [selectedDrawerUser, discoverableCloudUsers, mergedFriendsList]);

  const totalUnread = useMemo(
    () =>
      mergedConversations.reduce((acc, curr) => acc + curr.unreadCount, 0) +
      cloudIncomingRequests.length,
    [mergedConversations, cloudIncomingRequests.length]
  );

  const liveListenersCount = useMemo(
    () =>
      privacyMode === 'friends_only'
        ? mergedFriendsList.length + 1
        : combinedLoungeUsers.length,
    [privacyMode, mergedFriendsList.length, combinedLoungeUsers.length]
  );

  const outgoingRequestsForChat = useMemo<FriendRequest[]>(
    () =>
      mergedOutgoingRequestUsers.map((u) => ({
        id: `out-${u.id}`,
        fromUser: u,
        toUser: u,
        direction: 'outgoing' as const,
        timestamp: 'Bekliyor',
        status: 'pending' as const,
        isCloudRequest: Boolean(u.isRealUser),
      })),
    [mergedOutgoingRequestUsers]
  );

  return {
    cloudIncomingRequests,
    cloudOutgoingRequests,
    cloudConversations,
    discoverableCloudUsers,
    mergedFriendsList,
    mergedIncomingRequests,
    mergedOutgoingRequestUsers,
    mergedConversations,
    combinedLoungeUsers,
    activeSongListeners,
    resolvedDrawerUser,
    totalUnread,
    liveListenersCount,
    outgoingRequestsForChat,
    resetCloudSocialState,
  };
}
