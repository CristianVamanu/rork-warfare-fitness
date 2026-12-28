'use client';
export const dynamic = 'force-dynamic';

import { HeroBadge, isHeroMember } from '@/components/ui/HeroBadge';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Heart, MessageCircle, Send, Image as ImageIcon, X, Clock, AlertTriangle, Trash2, MoreHorizontal, Loader2, Flag, Pin, ChevronsDown, Megaphone, Pencil, ArrowBigUp, Lightbulb, Tag } from 'lucide-react';
import { ScreenTitle } from '@/components/ui/ScreenTitle';
import { compressImage } from '@/lib/imageCompress';
import { uploadUserContent, resolveStorageProvider } from '@/lib/uploadVideo';
import { extractVideoThumbnail } from '@/lib/videoThumbnail';
import { getIdToken } from 'firebase/auth';
import { FeedMedia } from '@/components/community/FeedMedia';
import { FeedCarousel } from '@/components/community/FeedCarousel';
import { ChallengeResultCard } from '@/components/challenges/ChallengeResultCard';
import toast from 'react-hot-toast';
import { ReportModal, type ReportSubject } from '@/components/community/ReportModal';
import { useAuth } from '@/contexts/AuthContext';
import {
  getChannels, subscribeChannelPosts, createChannelPost, deleteChannelPost, deleteReply, updateReply, updateChannelPost,
  likeChannelPost, getPostReplies, createReply, getUserLastPostInChannel,
  pinChannelPost, unpinChannelPost, getSystemConfig, channelScopeFor, setIdeaStatus,
} from '@/lib/firestore';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { PaywallGate } from '@/components/ui/PaywallGate';
import type { Channel, ChannelPost, PostMedia, IdeaStatus } from '@/types';
import { MAX_MEDIA_PER_POST, IDEA_STATUSES, IDEA_STATUS_LABEL } from '@/types';
import { notifyCommunity } from '@/lib/communityNotify';
import { IdeaStatusBadge } from '@/components/community/IdeaStatusBadge';

/**
 * Whether a post's attachment is a clip.
 *
 * mediaType is authoritative, but every post written before clips existed
 * has no such field — sniffing the extension keeps those rendering as
 * images instead of guessing video and showing an empty player.
 */
/** **bold** in a post (admins write announcements that way). Text only, no HTML. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4
    ? <strong key={i} className="font-bold text-white">{p.slice(2, -2)}</strong>
    : <span key={i}>{p}</span>))}</>;
}

function mediaKindOf(post: { imageURL?: string; mediaType?: 'image' | 'video' }): 'image' | 'video' {
  if (post.mediaType) return post.mediaType;
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(post.imageURL ?? '') ? 'video' : 'image';
}

/** Every attachment on a post, in order. Posts written before carousels
 *  have only imageURL; they become a one-item list. */
function mediaOf(post: ChannelPost): PostMedia[] {
  if (post.media?.length) return post.media;
  if (!post.imageURL) return [];
  return [{ url: post.imageURL, type: mediaKindOf(post), ...(post.posterURL ? { posterURL: post.posterURL } : {}) }];
}


function millis(ts: unknown): number {
  return (ts as { toMillis?: () => number })?.toMillis?.() ?? 0;
}

function toDate(ts: unknown): Date | null {
  if (!ts) return null;
  const d = (ts as { toDate?: () => Date }).toDate?.() ?? new Date(ts as string);
  return isNaN(d.getTime()) ? null : d;
}

// Relative for anything recent ("2h ago"), falls back to an actual date
// once it's more than a week old — "8d ago" stops being a useful timestamp
// fast, but "Jul 3" (or "Jul 3, 2025" across a year boundary) doesn't.
function timeAgo(ts: unknown): string {
  const d = toDate(ts);
  if (!d) return 'just now';
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

// Full precise timestamp for a hover tooltip, regardless of which format
// the visible label above is using.
function fullTimestamp(ts: unknown): string | undefined {
  const d = toDate(ts);
  return d?.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * One reply. Rendered at two indent levels — a nested reply is visually
 * quieter (smaller avatar, no card fill) so the eye reads the thread as
 * "answer to the thing above" rather than another top-level comment.
 */
function ReplyRow({ reply, nested = false, onReply, canEdit, canDelete, onEdit, onDelete, onReport }: {
  reply: ChannelPost;
  /** Set for other members' replies: opens Report / Block. */
  onReport?: () => void;
  nested?: boolean;
  onReply: () => void;
  /** Author only — an admin can remove a reply but never rewrite one. */
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (text: string) => Promise<void>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reply.content);
  const [saving, setSaving] = useState(false);

  async function save() {
    const text = draft.trim();
    if (!text || text === reply.content) { setEditing(false); setDraft(reply.content); return; }
    setSaving(true);
    try { await onEdit(text); setEditing(false); }
    finally { setSaving(false); }
  }

  // Posts and replies carry the author's photo as it was when they were
  // written — a member cannot read another member's profile, so that copy is
  // all anyone else ever sees. For your OWN rows the live profile is right
  // there, so a new picture shows on everything you have posted immediately
  // rather than only on posts from now on.
  const { profile: me } = useAuth();
  const photo = me && reply.userId === me.id ? (me.photoURL ?? reply.userPhotoURL) : reply.userPhotoURL;

  return (
    <div className="flex items-start gap-2">
      <Avatar name={reply.userDisplayName} src={photo} size="sm" />
      <div className="flex-1 min-w-0">
        <div className={nested ? 'rounded-xl px-3 py-2 bg-white/[0.03]' : 'rounded-xl px-3 py-2 bg-surface-elevated'}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-xs font-bold text-white">{reply.userDisplayName}</p>
            {reply.userIsAdmin && <Badge variant="danger">Admin</Badge>}
            {reply.userIsHero && <HeroBadge />}
            <span className="text-xs text-text-tertiary" title={fullTimestamp(reply.createdAt)}>{timeAgo(reply.createdAt)}</span>
            {!!reply.editedAt && <span className="text-[10px] text-text-tertiary">edited</span>}
          </div>
          {editing ? (
            <div className="mt-1.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
                autoFocus
                className="w-full bg-surface border border-white/10 rounded-lg px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50 resize-none"
              />
              <div className="flex gap-2 mt-1.5">
                <button
                  onClick={save}
                  disabled={saving}
                  className="text-[11px] font-bold text-accent disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
                <button
                  onClick={() => { setEditing(false); setDraft(reply.content); }}
                  disabled={saving}
                  className="text-[11px] font-medium text-text-tertiary"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-white mt-0.5 whitespace-pre-wrap break-words">{reply.content}</p>
          )}
        </div>
        {!editing && (
          <div className="flex items-center gap-3 mt-1 ml-1">
            <button
              onClick={onReply}
              className="text-[11px] font-medium text-text-tertiary hover:text-accent transition-colors"
            >
              Reply
            </button>
            {canEdit && (
              <button
                onClick={() => setEditing(true)}
                className="text-[11px] font-medium text-text-tertiary hover:text-accent transition-colors"
              >
                Edit
              </button>
            )}
            {canDelete && (
              <button
                onClick={onDelete}
                className="text-[11px] font-medium text-text-tertiary hover:text-danger transition-colors"
              >
                Delete
              </button>
            )}
            {onReport && (
              <button
                onClick={onReport}
                className="text-[11px] font-medium text-text-tertiary hover:text-danger transition-colors"
              >
                Report
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PostCard({
  post, userId, isAdmin, channelId, pinnedPostId, ideas = false,
  onLike, onReply, onDelete, onDeleteReply, onPin, onStatus, onReport, blocked,
  replyRefreshToken,
}: {
  /** Opens Report / Block for someone else's post or reply. */
  onReport: (s: ReportSubject) => void;
  /** Members the viewer has blocked: their replies are hidden too. */
  blocked: Set<string>;
  post: ChannelPost;
  userId: string;
  isAdmin: boolean;
  channelId: string;
  pinnedPostId?: string;
  /** Ideas board: the heart is an upvote and the admin can set a status. */
  ideas?: boolean;
  onLike: (post: ChannelPost) => void;
  onStatus?: (post: ChannelPost, status: IdeaStatus | null) => void;
  onReply: (post: ChannelPost, parentReply?: ChannelPost) => void;
  onDelete: (post: ChannelPost) => void;
  onDeleteReply: (post: ChannelPost, reply: ChannelPost) => void;
  onPin: (post: ChannelPost, pin: boolean) => void;
  /** Bumped by the parent after a reply in this thread is deleted, so the
   *  open thread reloads rather than showing a reply that is already gone. */
  replyRefreshToken: number;
}) {
  const { profile: me } = useAuth();
  const myPhoto = me?.photoURL ?? null;
  const [replies, setReplies] = useState<ChannelPost[]>([]);
  const [showReplies, setShowReplies] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const liked = post.likes.includes(userId);
  const canDelete = isAdmin || post.userId === userId;
  // Editing is the author's alone — an admin can remove a post they object
  // to, but rewriting someone else's words under their name is a different
  // power entirely, and firestore.rules enforces the same split.
  const canEdit = post.userId === userId;
  const isPinned = pinnedPostId === post.id;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.content);
  const [savingEdit, setSavingEdit] = useState(false);

  async function saveEdit() {
    const text = draft.trim();
    if (!text || text === post.content) { setEditing(false); setDraft(post.content); return; }
    setSavingEdit(true);
    try {
      await updateChannelPost(channelId, post.id, text);
      setEditing(false);
    } catch {
      toast.error('Could not save your edit');
    } finally {
      setSavingEdit(false);
    }
  }

  // Fetch on every open, never cached across opens.
  //
  // This used to be guarded by `replies.length === 0 && post.replyCount > 0`,
  // which broke threads two different ways. Once a thread had been opened
  // the array was non-empty, so reopening it skipped the fetch entirely and
  // any reply added since stayed invisible — reported as "you can only see
  // the first reply". And replyCount is bumped best-effort (rules only allow
  // updating a post you own, so replying to someone else's post silently
  // leaves the counter behind), so a thread whose counter said 0 never
  // loaded at all even though replies existed. Neither value is trustworthy;
  // the subcollection is.
  const loadReplies = useCallback(async () => {
    setLoadingReplies(true);
    try { setReplies(await getPostReplies(channelId, post.id)); }
    catch { /* leave whatever we had */ }
    finally { setLoadingReplies(false); }
  }, [channelId, post.id]);

  // Writes, then reloads the thread so the edited text and its "edited"
  // marker come from the server rather than from optimistic local state.
  const handleEditReply = async (reply: ChannelPost, text: string) => {
    try {
      await updateReply(channelId, post.id, reply.id, text);
      await loadReplies();
    } catch {
      toast.error('Could not save your edit');
    }
  };

  const handleShowReplies = async () => {
    if (showReplies) { setShowReplies(false); return; }
    setShowReplies(true);
    await loadReplies();
  };

  // The parent bumps this after a reply is posted anywhere in this thread.
  useEffect(() => {
    if (replyRefreshToken > 0) { setShowReplies(true); loadReplies(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyRefreshToken]);

  // Two visible levels, Facebook-style: top-level replies, each with its own
  // children. A reply to a child is stored against that child's parent (see
  // handleReply), so the tree can never grow a third indent level and run
  // off the side of a phone.
  const shown = replies.filter((r) => !blocked.has(r.userId));
  const topLevel = shown.filter((r) => !r.parentReplyId);
  const childrenOf = (id: string) => shown.filter((r) => r.parentReplyId === id);
  // Anything whose parent is missing (deleted, or written before threading
  // existed) is shown at the top level rather than vanishing.
  const orphans = shown.filter((r) => r.parentReplyId && !shown.some((x) => x.id === r.parentReplyId));
  const roots = [...topLevel, ...orphans].sort((a, b) => {
    const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
    const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
    return ta - tb;
  });
  // Prefer the real count once loaded — replyCount drifts (see above).
  const shownCount = replies.length > 0 ? replies.length : post.replyCount;

  return (
    <Card className={`p-4 ${isPinned ? 'border border-accent/40 bg-accent/5' : ''}`}>
      <div className="flex items-start gap-3 mb-3">
        <Avatar name={post.userDisplayName} src={post.userId === userId ? (myPhoto ?? post.userPhotoURL) : post.userPhotoURL} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-bold text-white">{post.userDisplayName}</p>
            {post.userIsAdmin && <Badge variant="danger">Admin</Badge>}
            {post.userIsHero && <HeroBadge />}
            {ideas && <IdeaStatusBadge status={post.status} />}
          </div>
          <p className="text-xs text-text-tertiary" title={fullTimestamp(post.createdAt)}>{timeAgo(post.createdAt)}</p>
        </div>
        <div className="flex items-center gap-1">
          {isPinned && <Pin className="w-3.5 h-3.5 text-accent flex-shrink-0" />}
          {(canDelete || canEdit || isAdmin || post.userId !== userId) && (
            <div className="relative">
              <button
                onClick={() => setShowMenu((v) => !v)}
                className="p-1.5 rounded-lg text-text-tertiary hover:text-white hover:bg-white/8 transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {showMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                  <div className="absolute right-0 top-8 z-20 bg-surface-elevated border border-white/10 rounded-xl shadow-xl min-w-[140px]">
                    {isAdmin && (
                      <button
                        onClick={() => { setShowMenu(false); onPin(post, !isPinned); }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-text-secondary hover:text-white hover:bg-white/8 transition-colors rounded-t-xl"
                      >
                        <Pin className="w-3.5 h-3.5" />
                        {isPinned ? 'Unpin' : 'Pin to top'}
                      </button>
                    )}
                    {/* The admin's verdict on an idea. One row per state plus
                        "Open" to take it back; the current one is highlighted. */}
                    {isAdmin && ideas && onStatus && (
                      <div className="border-t border-white/8 py-1">
                        <p className="px-3 pt-1 pb-0.5 text-[10px] uppercase tracking-wider text-text-tertiary flex items-center gap-1"><Tag className="w-3 h-3" /> Status</p>
                        {([null, ...IDEA_STATUSES] as (IdeaStatus | null)[]).map((s) => {
                          const current = (post.status ?? null) === s;
                          return (
                            <button
                              key={s ?? 'open'}
                              onClick={() => { setShowMenu(false); if (!current) onStatus(post, s); }}
                              className={`w-full text-left px-3 py-1.5 text-sm transition-colors hover:bg-white/8 ${current ? 'text-accent font-semibold' : 'text-text-secondary hover:text-white'}`}
                            >
                              {s ? IDEA_STATUS_LABEL[s] : 'Open'}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => { setShowMenu(false); setDraft(post.content); setEditing(true); }}
                        className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-text-secondary hover:text-white hover:bg-white/8 transition-colors ${isAdmin ? '' : 'rounded-t-xl'}`}
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    {post.userId !== userId && (
                      <button
                        onClick={() => { setShowMenu(false); onReport({ target: { kind: 'channelPost', channelId, postId: post.id }, authorId: post.userId, authorName: post.userDisplayName, excerpt: post.content }); }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-text-secondary hover:text-white hover:bg-white/8 transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" /> Report or block
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => { setShowMenu(false); onDelete(post); }}
                        className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-danger hover:bg-danger/10 transition-colors rounded-b-xl ${isAdmin || canEdit ? '' : 'rounded-t-xl'}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {editing ? (
        <div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            autoFocus
            maxLength={5000}
            className="w-full bg-surface border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50 resize-none"
          />
          <div className="flex gap-3 mt-2">
            <button
              onClick={saveEdit}
              disabled={savingEdit}
              className="text-xs font-bold text-accent disabled:opacity-50"
            >
              {savingEdit ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={() => { setEditing(false); setDraft(post.content); }}
              disabled={savingEdit}
              className="text-xs font-medium text-text-tertiary"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-white leading-relaxed whitespace-pre-wrap">
          <RichText text={post.content} />
          {/* Shown for the same reason the replies show it: a post whose text
              changed after people replied to it should say so. */}
          {!!post.editedAt && <span className="ml-1.5 text-[10px] text-text-tertiary align-middle">edited</span>}
        </p>
      )}
      <FeedCarousel items={mediaOf(post)} />
      {post.challengeCard && <ChallengeResultCard card={post.challengeCard} />}
      <div className="flex items-center gap-4 mt-4">
        {ideas ? (
          <button
            onClick={() => onLike(post)}
            aria-pressed={liked}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 -ml-1 rounded-lg text-xs font-bold transition-colors ${liked ? 'bg-accent text-black' : 'bg-white/6 text-text-secondary hover:text-white hover:bg-white/10'}`}
          >
            <ArrowBigUp className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            {post.likes.length} {post.likes.length === 1 ? 'vote' : 'votes'}
          </button>
        ) : (
          <button
            onClick={() => onLike(post)}
            className={`flex items-center gap-1.5 text-xs transition-colors ${liked ? 'text-danger' : 'text-text-secondary hover:text-danger'}`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            {post.likes.length}
          </button>
        )}
        <button
          onClick={handleShowReplies}
          className="flex items-center gap-1.5 text-xs text-text-secondary hover:text-white transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          {shownCount} {shownCount === 1 ? 'reply' : 'replies'}
        </button>
        <button
          onClick={() => onReply(post)}
          className="text-xs text-accent hover:underline ml-auto"
        >
          Reply
        </button>
      </div>
      {showReplies && (
        <div className="mt-3 pt-3 border-t border-white/8">
          {loadingReplies && replies.length === 0 ? (
            <Skeleton className="h-12 rounded-xl" />
          ) : roots.length === 0 ? (
            <p className="text-xs text-text-tertiary">No replies yet.</p>
          ) : (
            <div className="space-y-3">
              {roots.map((r) => {
                const kids = childrenOf(r.id);
                return (
                  <div key={r.id} className="relative">
                    <ReplyRow
                      reply={r}
                      onReply={() => onReply(post, r)}
                      canEdit={r.userId === userId}
                      canDelete={isAdmin || r.userId === userId}
                      onEdit={(text) => handleEditReply(r, text)}
                      onDelete={() => onDeleteReply(post, r)}
                      onReport={r.userId !== userId ? () => onReport({ target: { kind: 'channelReply', channelId, postId: post.id, replyId: r.id }, authorId: r.userId, authorName: r.userDisplayName, excerpt: r.content }) : undefined}
                    />
                    {kids.length > 0 && (
                      /* Facebook-style thread rail: one vertical line down the
                         left of the nested group, with a short elbow into each
                         child, so it reads as "these answer that" instead of a
                         flat list where everything looks like a sibling. */
                      <div className="relative mt-2 pl-5">
                        <span aria-hidden="true" className="absolute left-[13px] top-0 bottom-3 w-px bg-white/12" />
                        <div className="space-y-2">
                          {kids.map((c) => (
                            <div key={c.id} className="relative pl-4">
                              <span aria-hidden="true" className="absolute left-[-7px] top-4 w-[15px] h-px bg-white/12" />
                              <ReplyRow
                                reply={c}
                                nested
                                onReply={() => onReply(post, r)}
                                canEdit={c.userId === userId}
                                canDelete={isAdmin || c.userId === userId}
                                onEdit={(text) => handleEditReply(c, text)}
                                onDelete={() => onDeleteReply(post, c)}
                                onReport={c.userId !== userId ? () => onReport({ target: { kind: 'channelReply', channelId, postId: post.id, replyId: c.id }, authorId: c.userId, authorName: c.userDisplayName, excerpt: c.content }) : undefined}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function ChannelPage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile, trainerId } = useAuth();
  const channelId = typeof params.channelId === 'string' ? params.channelId : '';
  // Moderation is the admin's alone; the database refuses it from anyone else, so a trainer is not shown buttons that would fail.
  const isAdmin = profile?.role === 'admin';

  const [channel, setChannel] = useState<Channel | null>(null);
  const [channelLoaded, setChannelLoaded] = useState(false);
  const [posts, setPosts] = useState<ChannelPost[]>([]);
  const [postsLoaded, setPostsLoaded] = useState(false);
  const loading = !channelLoaded || !postsLoaded;
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  // 0–100 while a file is in flight. A spinner says "busy"; a number says
  // "not stuck", which after a 100MB clip is the thing people need to know.
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  // Attachments waiting on the send button, in the order they will show.
  // One entry per upload; the channel's maxMediaPerPost bounds the length.
  const [pending, setPending] = useState<PostMedia[]>([]);
  // Live mirror of `pending` for the poster grab, which finishes long after
  // the upload and must not attach a frame to a clip that was removed.
  const pendingRef = useRef<PostMedia[]>([]);
  pendingRef.current = pending;
  const [slowModeBlocked, setSlowModeBlocked] = useState<Date | null>(null);
  // The post the reply belongs to, plus (optionally) the reply being answered.
  // Threading is capped at two levels: answering a nested reply targets its
  // parent, so `parent` is always a TOP-LEVEL reply or undefined.
  const [replyTarget, setReplyTarget] = useState<{ post: ChannelPost; parent?: ChannelPost } | null>(null);
  // Bumped per POST after a successful reply so only the affected thread
  // reloads. A single shared counter would re-run every mounted PostCard's
  // refresh effect, which also force-expands them — replying to one post
  // would have popped open every other thread on the page.
  const [replyRefreshTokens, setReplyRefreshTokens] = useState<Record<string, number>>({});
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [ideaSort, setIdeaSort] = useState<'top' | 'new'>('top');
  const resumedRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const postsEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!channelId) return;
    setChannelLoaded(false);
    setPostsLoaded(false);
    Promise.all([
      getChannels(channelScopeFor(profile?.role, trainerId, user?.uid)),
      user ? getUserLastPostInChannel(channelId, user.uid) : Promise.resolve(null),
    ]).then(([chs, lastPost]) => {
      const ch = chs.find(c => c.id === channelId) ?? null;
      setChannel(ch);
      if (ch && ch.slowModeDays > 0 && lastPost) {
        const unlocksAt = new Date(lastPost.getTime() + ch.slowModeDays * 86400000);
        if (unlocksAt > new Date()) setSlowModeBlocked(unlocksAt);
      }
    }).catch(() => setChannel(null))
      .finally(() => setChannelLoaded(true));

    // Live listener (not a one-shot fetch) — otherwise a user sitting in a
    // channel never sees a message someone else posts until they navigate
    // away and back.
    let firstSnapshot = true;
    const unsub = subscribeChannelPosts(
      channelId,
      (ps) => {
        setPosts(ps);
        if (firstSnapshot) { firstSnapshot = false; setPostsLoaded(true); }
      },
      () => setPostsLoaded(true),
    );
    return () => unsub();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: re-run only when these keys change (see the effect above)
  }, [channelId, trainerId, user]);

  // Resume where the user left off instead of always jumping to the very
  // bottom: the last post they had scrolled to is remembered per-channel in
  // localStorage. If there's nothing saved (first visit) or the saved post
  // has since been deleted, falls back to the old behavior (bottom/newest).
  const lastReadKey = `community_lastread_${channelId}`;
  // A channel opens at the TOP: the description and the pinned post, which
  // is where a channel like Start Here actually starts. It used to jump
  // straight to the newest post, chat-style, so the one message an admin
  // had pinned to be read first was the one thing nobody landed on. The
  // last-read position is still tracked, but only to say how many posts are
  // new in the "Jump to latest" link below, not to move the viewport.
  useEffect(() => {
    if (loading || posts.length === 0 || resumedRef.current) return;
    resumedRef.current = true;
    const savedId = localStorage.getItem(lastReadKey);
    const idx = savedId ? posts.findIndex((p) => p.id === savedId) : -1;
    if (idx !== -1 && idx < posts.length - 1) setUnreadCount(posts.length - 1 - idx);
    // The browser can restore a previous scroll offset on a client-side
    // return to this route; pin it to the top explicitly.
    setTimeout(() => { if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0; }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, posts.length]);

  // Show "Jump to latest" when user scrolls away from bottom, and keep
  // remembering the topmost visible post so a return visit can resume here.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    let saveTimer: ReturnType<typeof setTimeout>;
    const handleScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowJumpToLatest(distanceFromBottom > 200);
      if (distanceFromBottom <= 200) setUnreadCount(0);

      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const containerTop = el.getBoundingClientRect().top;
        const postEls = el.querySelectorAll<HTMLElement>('[data-post-id]');
        for (const postEl of Array.from(postEls)) {
          if (postEl.getBoundingClientRect().top - containerTop >= -20) {
            localStorage.setItem(lastReadKey, postEl.dataset.postId!);
            break;
          }
        }
      }, 400);
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => { el.removeEventListener('scroll', handleScroll); clearTimeout(saveTimer); };
  }, [loading, lastReadKey]);

  // Focus reply textarea when sheet opens
  useEffect(() => {
    if (replyTarget) {
      setTimeout(() => replyTextareaRef.current?.focus(), 100);
    }
  }, [replyTarget]);

  // 100MB for a clip against 20MB for a photo. Video is uploaded as-is with
  // no client-side transcode, and a minute of 4K phone footage clears 50MB
  // easily, so a lower cap rejects ordinary clips. The photo cap is generous
  // on purpose: it is a limit on what the picker accepts, not on what is
  // stored — compressImage resizes to 1600px and re-encodes first, so a 20MB
  // original still lands in R2 at a few hundred KB. Both stay under the
  // presign route's own 200MB ceiling.
  const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

  const maxMedia = Math.min(MAX_MEDIA_PER_POST, Math.max(1, channel?.maxMediaPerPost ?? 1));

  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0 || !user) return;
    // Room left in the carousel. The picker is `multiple` only when the
    // channel allows more than one, but a second pick after a first is
    // still possible, so the cap is applied here, on the total.
    const room = maxMedia - pendingRef.current.length;
    if (room <= 0) {
      toast.error(maxMedia === 1 ? 'One attachment per post here' : `Up to ${maxMedia} per post in this channel`);
      return;
    }
    if (picked.length > room) toast.error(`Only ${room} more fit — first ${room} taken`);
    const files = picked.slice(0, room);
    const clipsAllowed = !!(channel?.photoUploadEnabled && channel?.videoUploadEnabled);
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      if (isVideo && !clipsAllowed) { toast.error('Clips are not allowed in this channel'); return; }
      if (file.size > (isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) {
        toast.error(isVideo ? 'Clip must be under 100 MB — try a shorter one' : 'Image must be under 20 MB');
        return;
      }
    }
    setUploadingImage(true);
    try {
      const cfg = await getSystemConfig().catch(() => null);
      const provider = resolveStorageProvider(cfg?.storageProvider);
      // One at a time, in the order picked, so the carousel comes out in
      // the order the person chose and the progress ring means one file.
      for (const file of files) await uploadOne(file, provider);
      toast.success(files.length > 1 ? `${files.length} ready — tap send to post` : (files[0].type.startsWith('video/') ? 'Clip ready — tap send to post' : 'Image ready — tap send to post'));
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Failed to upload', { duration: 7000 });
    } finally {
      setUploadingImage(false);
      setUploadPct(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function uploadOne(file: File, provider: ReturnType<typeof resolveStorageProvider>) {
    if (!user) return;
    const isVideo = file.type.startsWith('video/');
    const toUpload = isVideo ? file : await compressImage(file);
    setUploadPct(0);
    const url = await uploadUserContent(provider, user, toUpload, 'community', (pct) => setUploadPct(Math.round(pct)));

    // The clip is ready the moment IT has uploaded. Nothing below may hold
    // the spinner: the upload used to await the poster grab, and on iPhone
    // that grab can hang indefinitely, so a clip that had uploaded perfectly
    // showed as "still uploading" until the person gave up.
    setPending((prev) => [...prev, { url, type: isVideo ? 'video' : 'image' }]);

    // The poster, in the background, attached only if it lands in time.
    //
    // preload="metadata" alone leaves a black rectangle until the viewer
    // presses play — iOS Safari paints nothing before then — so a feed of
    // clips reads as a column of broken boxes.
    //
    // The server takes the frame now, with ffmpeg. The browser used to be
    // the only thing that could, and it fails silently on exactly the clips
    // nobody checks: a codec this device cannot decode, a tab backgrounded
    // mid-grab, a slow phone that hit the timeout. The uploader never
    // notices, because they know what is in their own clip; everyone else
    // gets the black rectangle.
    //
    // The browser attempt stays as the fallback for when the server cannot:
    // no ffmpeg on the host, both grab slots busy, the request failing. Two
    // ways to get a frame, neither of which can hold up the upload.
    if (isVideo) {
      void (async () => {
        try {
          let posterUrl: string | null = null;

          try {
            const token = await getIdToken(user);
            const res = await fetch('/api/media/poster', {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
              body: JSON.stringify({ videoUrl: url }),
            });
            if (res.ok) posterUrl = ((await res.json()) as { posterUrl?: string | null }).posterUrl ?? null;
          } catch { /* fall through to the browser's own attempt */ }

          if (!posterUrl) {
            const frame = await extractVideoThumbnail(file);
            if (frame) {
              const posterFile = new File([frame], 'poster.jpg', { type: 'image/jpeg' });
              posterUrl = await uploadUserContent(provider, user, posterFile, 'community');
            }
          }

          // Only if this clip is still pending. If it was removed while the
          // frame was being grabbed, the poster has nothing to attach to.
          if (posterUrl && pendingRef.current.some((m) => m.url === url)) {
            setPending((prev) => prev.map((m) => (m.url === url ? { ...m, posterURL: posterUrl! } : m)));
          }
        } catch { /* posterless is a worse thumbnail, not a failed upload */ }
      })();
    }
  }

  async function handlePost() {
    if (!user || !profile || (!text.trim() && pending.length === 0) || !channelId) return;
    if (slowModeBlocked && slowModeBlocked > new Date()) {
      toast.error(`Slow mode active. You can post again on ${slowModeBlocked.toLocaleDateString()}`);
      return;
    }
    setPosting(true);
    try {
      const sentText = text, sentMedia = pending;
      const { id: newPostId, saved } = createChannelPost(channelId, {
        userId: user.uid,
        userDisplayName: profile.displayName || 'Athlete',
        ...(profile.photoURL ? { userPhotoURL: profile.photoURL } : {}),
        // Deliberately profile.role === 'admin' specifically, not the local
        // isAdmin (which also covers trainer) — the matching rules check
        // only recognizes role 'admin' as isAdmin(), so a trainer sending
        // userIsAdmin:true here would just get the whole write rejected.
        ...(profile.role === 'admin' ? { userIsAdmin: true } : {}),
        ...(isHeroMember(profile as never) ? { userIsHero: true } : {}),
        content: text.trim(),
        // imageURL/mediaType/posterURL stay as a copy of the first item so
        // the pinned preview, older clients and every post written before
        // carousels keep reading the same fields. `media` is the full list.
        ...(pending[0] ? { imageURL: pending[0].url, mediaType: pending[0].type } : {}),
        ...(pending[0]?.posterURL ? { posterURL: pending[0].posterURL } : {}),
        ...(pending.length > 0 ? { media: pending } : {}),
      });
      saved
        .then(() => notifyCommunity(user, { kind: 'post', channelId, postId: newPostId }))
        .catch(() => { toast.error('Message not sent. Check your connection.'); setText((t) => t || sentText); setPending((m) => (m.length ? m : sentMedia)); });
      setText('');
      setPending([]);
      if (textareaRef.current) { textareaRef.current.style.height = 'auto'; }
      // No follow-up getChannelPosts()/setPosts() here — the live
      // subscribeChannelPosts listener already picks up this post as soon
      // as Firestore commits it. Re-fetching separately used to throw
      // "Failed to post" on any transient network hiccup even though the
      // post itself had already gone through successfully.
      if (channel && channel.slowModeDays > 0) {
        setSlowModeBlocked(new Date(Date.now() + channel.slowModeDays * 86400000));
      }
      setTimeout(() => {
        postsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        setShowJumpToLatest(false);
        setUnreadCount(0);
      }, 100);
    } catch { toast.error('Failed to post'); }
    finally { setPosting(false); }
  }

  async function handleLike(post: ChannelPost) {
    if (!user) return;
    const liked = post.likes.includes(user.uid);
    setPosts(prev => prev.map(p => p.id === post.id
      ? { ...p, likes: liked ? p.likes.filter(id => id !== user.uid) : [...p.likes, user.uid] }
      : p
    ));
    await likeChannelPost(channelId, post.id, user.uid, !liked).catch(() => {});
    // Only a like pings the author; an unlike is silent. The server checks
    // the like really landed before it writes anything.
    if (!liked) notifyCommunity(user, { kind: 'like', channelId, postId: post.id });
  }

  // Asks first. Deleting is irreversible — the document is gone, not flagged
  // — and the trigger is one item in a small overflow menu next to Pin, which
  // is exactly the shape of a mis-tap.
  const [confirmDelete, setConfirmDelete] = useState<ChannelPost | null>(null);
  // Report / Block (lib/moderation): the open sheet, and the members this
  // viewer blocked, whose posts and replies are hidden from them.
  const [reportSubject, setReportSubject] = useState<ReportSubject | null>(null);
  const blockedKey = (profile?.blockedUserIds ?? []).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the list's contents
  const blocked = useMemo(() => new Set(profile?.blockedUserIds ?? []), [blockedKey]);
  const [confirmDeleteReply, setConfirmDeleteReply] = useState<{ post: ChannelPost; reply: ChannelPost } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Deleting a reply bumps the thread's refresh token so the open thread
  // reloads from the server — the replies list lives inside PostCard and has
  // no other way to learn the row is gone.
  async function handleDeleteReply(post: ChannelPost, reply: ChannelPost) {
    try {
      await deleteReply(channelId, post.id, reply.id);
      setReplyRefreshTokens((prev) => ({ ...prev, [post.id]: (prev[post.id] ?? 0) + 1 }));
      toast.success('Reply deleted');
    } catch {
      toast.error('Could not delete that reply');
    }
  }

  async function handleDelete(post: ChannelPost) {
    try {
      await deleteChannelPost(channelId, post.id);
      // If the pinned post was deleted, clear pinnedPostId from channel state
      if (channel?.pinnedPostId === post.id) {
        setChannel(prev => prev ? { ...prev, pinnedPostId: undefined } : prev);
      }
      toast.success('Post deleted');
    } catch {
      // The live subscribeChannelPosts listener is the source of truth for
      // `posts` now — a flaky connection can make deleteChannelPost's
      // promise reject even though the delete was already durably queued
      // and goes on to succeed server-side, which used to show "Failed to
      // delete" on a post that had, in fact, just been deleted. Only surface
      // the error if the post is still actually present a moment later.
      setTimeout(() => {
        setPosts(prev => {
          if (prev.some(p => p.id === post.id)) toast.error('Failed to delete');
          return prev;
        });
      }, 1500);
    }
  }

  async function handlePin(post: ChannelPost, pin: boolean) {
    try {
      if (pin) {
        await pinChannelPost(channelId, post.id);
        setChannel(prev => prev ? { ...prev, pinnedPostId: post.id } : prev);
        toast.success('Post pinned to top');
      } else {
        await unpinChannelPost(channelId, post.id);
        setChannel(prev => prev ? { ...prev, pinnedPostId: undefined } : prev);
        toast.success('Post unpinned');
      }
    } catch { toast.error('Failed to update pin'); }
  }

  async function handleStatus(post: ChannelPost, status: IdeaStatus | null) {
    try {
      await setIdeaStatus(channelId, post.id, status);
      toast.success(status ? `Marked ${IDEA_STATUS_LABEL[status]}` : 'Back to open');
    } catch { toast.error('Could not update the status'); }
  }

  async function handleReply() {
    if (!user || !profile || !replyTarget || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const { id: newReplyId, saved } = createReply(channelId, replyTarget.post.id, {
        userId: user.uid,
        userDisplayName: profile.displayName || 'Athlete',
        ...(profile.photoURL ? { userPhotoURL: profile.photoURL } : {}),
        ...(profile.role === 'admin' ? { userIsAdmin: true } : {}),
        ...(isHeroMember(profile as never) ? { userIsHero: true } : {}),
        content: replyText.trim(),
        ...(replyTarget.parent ? { parentReplyId: replyTarget.parent.id } : {}),
      });
      const target = replyTarget;
      saved
        .then(() => notifyCommunity(user, { kind: 'reply', channelId, postId: target.post.id, replyId: newReplyId }))
        .catch(() => toast.error('Reply not sent. Check your connection.'));
      setPosts(prev => prev.map(p => p.id === replyTarget.post.id ? { ...p, replyCount: p.replyCount + 1 } : p));
      setReplyText('');
      setReplyTarget(null);
      // Force the thread to reload — replyCount is best-effort and the local
      // array would otherwise be a frame behind.
      setReplyRefreshTokens((m) => ({ ...m, [replyTarget.post.id]: (m[replyTarget.post.id] ?? 0) + 1 }));
      toast.success('Reply sent!');
    } catch { toast.error('Failed to reply'); }
    finally { setSendingReply(false); }
  }

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen max-w-2xl mx-auto w-full">
        <div className="sticky top-0 z-30 backdrop-blur-xl border-b border-white/8">
          <div className="flex items-center gap-3 px-4 py-3">
            <button onClick={() => router.back()} className="p-2 rounded-xl text-text-secondary">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <Skeleton className="h-5 w-32 rounded-lg" />
          </div>
        </div>
        <div className="px-4 py-4 space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="flex flex-col min-h-screen max-w-2xl mx-auto w-full">
        <div className="sticky top-0 z-30 backdrop-blur-xl border-b border-white/8">
          <div className="flex items-center gap-3 px-4 py-3">
            <button onClick={() => router.back()} className="p-2 rounded-xl text-text-secondary"><ChevronLeft className="w-5 h-5" /></button>
            <p className="text-white font-bold">Channel not found</p>
          </div>
        </div>
      </div>
    );
  }

  // An admin mute closes the composer the same way slow mode does, with its
  // own message. The rules refuse the write regardless; this is so the person
  // is told, rather than watching a send button fail.
  const muteUntilMs = (profile?.channelMute?.until as { toMillis?: () => number } | null | undefined)?.toMillis?.();
  const isMuted = !!profile?.channelMute && (muteUntilMs === undefined || muteUntilMs === null || muteUntilMs > Date.now());
  const isBlocked = isMuted || (!!slowModeBlocked && slowModeBlocked > new Date());
  const canSend = (text.trim().length > 0 || pending.length > 0) && !isBlocked;
  const pinnedPost = channel.pinnedPostId ? posts.find(p => p.id === channel.pinnedPostId) : null;
  const ideas = channel.kind === 'ideas';
  // A board is read by votes, not by clock: the thing most members want
  // sits at the top, shipped and declined ideas drop to the bottom so the
  // list stays about what is still on the table. "New" is there for the
  // person who wants to see what came in since yesterday.
  const RANK: Record<string, number> = { shipped: 1, declined: 2 };
  const shownPosts = !ideas ? posts : [...posts].sort((a, b) => {
    if (ideaSort === 'new') return millis(b.createdAt) - millis(a.createdAt);
    const ra = RANK[a.status ?? ''] ?? 0, rb = RANK[b.status ?? ''] ?? 0;
    if (ra !== rb) return ra - rb;
    if (b.likes.length !== a.likes.length) return b.likes.length - a.likes.length;
    return millis(b.createdAt) - millis(a.createdAt);
  });

  // Height of the compose box (approx) so the post list doesn't hide behind it
  const COMPOSE_HEIGHT = channel.photoUploadEnabled ? 68 : 60;

  return (
    <PaywallGate feature="community" noTaste>
    <div className="flex flex-col min-h-screen">
      {/* ── Header ── */}
      {/* Transparent (not an opaque bg-background fill) so the app
          background's grid texture shows through, same as the shared
          Header component elsewhere — this was a flat black bar sitting
          on top of the grid instead of blending into it. */}
      <div className="sticky top-0 z-30 backdrop-blur-xl border-b border-white/8">
        <div className="flex items-center gap-3 px-4 py-3 max-w-2xl mx-auto w-full">
          <button
            onClick={() => router.back()}
            className="p-2 rounded-xl text-text-secondary hover:text-white hover:bg-white/5 transition-colors flex-shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xl flex-shrink-0">{channel.emoji || '#'}</span>
            <div className="min-w-0">
              <ScreenTitle>{channel.name}</ScreenTitle>
              {channel.slowModeDays > 0 && (
                <p className="text-xs text-text-tertiary flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {channel.slowModeDays}-day slow mode
                </p>
              )}
              {ideas && channel.slowModeDays === 0 && (
                <p className="text-xs text-text-tertiary flex items-center gap-1">
                  <Lightbulb className="w-3 h-3" /> Suggest a feature, vote on the rest
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Posts ── */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto"
        style={{ paddingBottom: `calc(${COMPOSE_HEIGHT + 24}px + max(env(safe-area-inset-bottom, 0px), 8px))` }}
      >
        <div className="px-4 py-4 space-y-3 max-w-2xl mx-auto w-full">
          {/* What the channel is for, in full. It lived in the sticky header
              first, where it had to be clamped to two lines to keep the bar a
              sane height — which cut it off mid-sentence, the one place the
              text actually has a job to do. Here it can run as long as it
              needs and scrolls away once you are reading posts. */}
          {/* Small print, not a button: the way down for anyone who came for
              the conversation rather than the pinned post. Deliberately quiet
              so it does not compete with the thing the channel opens on. */}
          {ideas && (
            <div className="rounded-2xl border border-accent/25 bg-accent/5 px-4 py-3 flex items-start gap-2.5">
              <Lightbulb className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="text-white font-bold">How this board works</p>
                <p className="text-text-secondary text-xs mt-0.5 leading-relaxed">Post one idea per message. Upvote the ones you want. The most wanted rise to the top, and each idea gets marked Planned, Building or Shipped as it moves.</p>
              </div>
            </div>
          )}
          {ideas && posts.length > 0 && (
            <div className="flex items-center gap-1.5 px-1">
              {(['top', 'new'] as const).map((s) => (
                <button key={s} type="button" onClick={() => setIdeaSort(s)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${ideaSort === s ? 'bg-accent text-black' : 'bg-white/6 text-text-secondary'}`}>
                  {s === 'top' ? 'Most wanted' : 'Newest'}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-text-tertiary tabular-nums">{posts.length} {posts.length === 1 ? 'idea' : 'ideas'}</span>
            </div>
          )}
          {!ideas && posts.length > 0 && (
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] text-text-tertiary">From the start</p>
              <button
                type="button"
                onClick={() => { postsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); setUnreadCount(0); }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
              >
                Jump to latest{unreadCount > 0 ? ` · ${unreadCount} new` : ''}
                <ChevronsDown className="w-3 h-3" />
              </button>
            </div>
          )}

          {channel.description && (
            <div className="rounded-2xl border border-white/8 bg-surface px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-text-tertiary">About this channel</p>
              <p className="text-sm text-text-secondary mt-1 leading-relaxed whitespace-pre-wrap">{channel.description}</p>
            </div>
          )}

          {/* Pinned post banner */}
          {pinnedPost && (
            <div className="flex items-start gap-2 bg-accent/10 border border-accent/30 rounded-2xl px-3 py-3">
              <Pin className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-accent mb-1">Pinned message</p>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm text-white font-bold">{pinnedPost.userDisplayName}</p>
                  {pinnedPost.userIsAdmin && <Badge variant="danger">Admin</Badge>}
                </div>
                <p className="text-sm text-text-secondary mt-0.5 whitespace-pre-wrap"><RichText text={pinnedPost.content} /></p>
                {pinnedPost.imageURL && (
                  <FeedMedia url={pinnedPost.imageURL} kind={mediaKindOf(pinnedPost)} poster={pinnedPost.posterURL} alt="Media attached to the pinned post" compact className="mt-2" />
                )}
                {mediaOf(pinnedPost).length > 1 && (
                  <p className="text-[11px] text-text-tertiary mt-1">+{mediaOf(pinnedPost).length - 1} more</p>
                )}
              </div>
            </div>
          )}

          {posts.length === 0 ? (
            <Card className="p-10 text-center">
              <p className="text-2xl mb-2">{ideas ? '💡' : '💬'}</p>
              <p className="text-white font-bold">{ideas ? 'No ideas yet' : 'No posts yet'}</p>
              <p className="text-text-secondary text-sm mt-1">{ideas ? 'What would make this app better for you? Say it below.' : 'Be the first to post!'}</p>
            </Card>
          ) : shownPosts.filter((p) => !blocked.has(p.userId)).map((post, i) => (
            // id and data-post-id are not decoration: the scroll handler
            // above finds the topmost visible post with
            // querySelectorAll('[data-post-id]') and stores it as this
            // channel's last-read marker. They were dropped when this
            // stopped being a motion.div, so that query had been returning
            // nothing and the marker was never written — the channel
            // silently stopped remembering where you had got to.
            <div
              key={post.id}
              id={`post-${post.id}`}
              data-post-id={post.id}
              className="wf-rise"
              style={{ animationDelay: `${i * 0.04}s` }}
            >
              <PostCard
                post={post}
                userId={user?.uid ?? ''}
                isAdmin={isAdmin}
                channelId={channelId}
                pinnedPostId={channel.pinnedPostId}
                ideas={ideas}
                onStatus={handleStatus}
                onLike={handleLike}
                onReply={(p, parent) => setReplyTarget({ post: p, parent })}
                replyRefreshToken={replyRefreshTokens[post.id] ?? 0}
                onDelete={setConfirmDelete}
                onDeleteReply={(p, r) => setConfirmDeleteReply({ post: p, reply: r })}
                onPin={handlePin}
                onReport={setReportSubject}
                blocked={blocked}
              />
            </div>
          ))}
          <div ref={postsEndRef} />
        </div>
      </div>

      {/* ── Jump to latest FAB ── */}
      <AnimatePresence>
        {showJumpToLatest && !ideas && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 8 }}
            onClick={() => { postsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); setUnreadCount(0); }}
            className="fixed z-20 flex items-center gap-1.5 px-3 py-2 rounded-full bg-accent text-black text-xs font-bold shadow-lg"
            style={{ bottom: `calc(${COMPOSE_HEIGHT + 30}px + max(env(safe-area-inset-bottom, 0px), 8px))`, left: '50%', transform: 'translateX(-50%)' }}
          >
            <ChevronsDown className="w-3.5 h-3.5" />
            Jump to latest{unreadCount > 0 ? ` · ${unreadCount} new` : ''}
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Compose box (fixed above tab bar) ── */}
      {channel.allowUserPosts === false && !isAdmin ? (
        <div className="fixed bottom-0 inset-x-0 z-40 px-3 chat-dock pointer-events-none">
          <div className="pointer-events-auto mx-auto max-w-lg rounded-[28px] backdrop-blur-xl px-4 py-3.5 flex items-center gap-2 text-sm text-text-secondary" style={{ backgroundColor: 'var(--nav-bg)', border: '1px solid var(--border-subtle)', boxShadow: '0 12px 40px rgba(0,0,0,.55)' }}>
            <Megaphone className="w-4 h-4 flex-shrink-0" />
            Announcement-only channel — only admins can post here.
          </div>
        </div>
      ) : (
      <div className="fixed bottom-0 inset-x-0 z-40 px-3 chat-dock pointer-events-none">
        <div className="pointer-events-auto mx-auto max-w-lg rounded-[28px] backdrop-blur-xl p-1.5 space-y-1.5 focus-within:border-accent/50 transition-colors" style={{ backgroundColor: 'var(--nav-bg)', border: '1px solid var(--border-subtle)', boxShadow: '0 12px 40px rgba(0,0,0,.55)' }}>
          {isBlocked && (
            <div className="flex items-center gap-2 text-xs text-yellow-400 bg-yellow-400/10 rounded-lg px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              {isMuted
                ? (muteUntilMs ? `You're muted in the channels until ${new Date(muteUntilMs).toLocaleDateString()}.` : "You're muted in the channels. You can still read and like.")
                : <>Slow mode: next post available {slowModeBlocked!.toLocaleDateString()}</>}
            </div>
          )}
          {/* Attachment preview — a clip gets a real player rather than an
              <img> pointed at an .mp4, which renders as a broken thumbnail. */}
          {pending.length > 0 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1 pr-1" style={{ scrollbarWidth: 'none' }}>
              {pending.map((m, i) => (
                <div key={m.url} className="relative flex-shrink-0 mt-1.5">
                  {m.type === 'video' ? (
                    <video src={m.url} poster={m.posterURL} muted playsInline preload="metadata" className="h-16 w-16 rounded-lg object-cover bg-black" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt={`preview ${i + 1}`} className="h-16 w-16 rounded-lg object-cover" />
                  )}
                  {pending.length > 1 && (
                    <span className="absolute bottom-1 left-1 px-1 rounded bg-black/60 text-[10px] font-semibold text-white tabular-nums">{i + 1}</span>
                  )}
                  <button
                    onClick={() => setPending((prev) => prev.filter((x) => x.url !== m.url))}
                    aria-label={`Remove attachment ${i + 1}`}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger rounded-full flex items-center justify-center"
                  >
                    <X className="w-3 h-3 text-white" />
                  </button>
                </div>
              ))}
              {maxMedia > 1 && (
                <span className="self-center text-[11px] text-text-tertiary tabular-nums flex-shrink-0">{pending.length}/{maxMedia}</span>
              )}
            </div>
          )}
          <div className="flex gap-1 items-end">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept={channel.photoUploadEnabled && channel.videoUploadEnabled ? 'image/*,video/*' : 'image/*'}
              multiple={maxMedia > 1}
              className="hidden"
              onChange={handleImagePick}
            />
            {channel.photoUploadEnabled && !isBlocked && (
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage || pending.length >= maxMedia}
                aria-label={uploadingImage && uploadPct !== null ? `Uploading, ${uploadPct} percent` : maxMedia > 1 ? `Attach up to ${maxMedia} photos or clips` : 'Attach a photo or clip'}
                className="relative p-2.5 rounded-full text-text-secondary hover:text-white transition-colors flex-shrink-0 disabled:opacity-100 overflow-hidden"
                style={uploadingImage && uploadPct !== null
                  // The button itself becomes the progress ring: an accent arc
                  // that sweeps round the border as bytes land.
                  ? { background: `conic-gradient(rgb(var(--accent-rgb)) ${uploadPct * 3.6}deg, rgba(255,255,255,0.06) 0deg)` }
                  : undefined}
              >
                {uploadingImage ? (
                  <span className="relative flex items-center justify-center w-4 h-4 rounded-md bg-surface text-[9px] font-bold text-white tabular-nums leading-none">
                    {uploadPct !== null ? uploadPct : <Loader2 className="w-3 h-3 animate-spin" />}
                  </span>
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
              </button>
            )}
            <textarea
              ref={textareaRef}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder={isMuted ? 'Muted' : isBlocked ? 'Slow mode active…' : ideas ? 'Suggest a feature…' : 'Share something…'}
              disabled={isBlocked}
              rows={1}
              className="flex-1 min-w-0 bg-transparent px-2 py-2.5 text-sm text-white placeholder:text-text-tertiary resize-none focus:outline-none disabled:opacity-40"
              style={{ maxHeight: 80, overflowY: 'auto' }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handlePost(); } }}
              onInput={e => {
                const t = e.currentTarget;
                t.style.height = 'auto';
                t.style.height = Math.min(t.scrollHeight, 80) + 'px';
              }}
            />
            <button
              type="button"
              onClick={handlePost}
              disabled={!canSend}
              aria-label="Send"
              className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-35 bg-accent text-black active:scale-95"
              style={canSend ? { boxShadow: '0 0 16px rgba(var(--accent-rgb) / 0.55)' } : undefined}
            >
              {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* ── Reply sheet ── */}
      <AnimatePresence>
        {replyTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 z-50 flex items-end justify-center"
            onClick={() => setReplyTarget(null)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 400, damping: 35 }}
              className="w-full max-w-2xl bg-surface-elevated border-t border-white/10 rounded-t-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                <p className="text-sm font-bold text-white">Reply to {(replyTarget.parent ?? replyTarget.post).userDisplayName}</p>
                <button
                  onClick={() => setReplyTarget(null)}
                  className="p-1.5 rounded-lg text-text-secondary hover:text-white hover:bg-white/8 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {/* Quoted post */}
              <div className="mx-4 mb-3 bg-surface rounded-xl px-3 py-2 border border-white/8">
                <p className="text-xs text-text-secondary line-clamp-3">{(replyTarget.parent ?? replyTarget.post).content}</p>
              </div>
              {/* Reply input */}
              <div className="px-4 pb-4 flex gap-2 items-end">
                <textarea
                  ref={replyTextareaRef}
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  placeholder="Write a reply…"
                  rows={3}
                  className="flex-1 bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary resize-none focus:outline-none focus:border-accent/50"
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleReply(); } }}
                />
                <Button
                  onClick={handleReply}
                  loading={sendingReply}
                  disabled={!replyText.trim()}
                  className="flex-shrink-0"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
              {/* iOS safe area */}
              <div className="h-6" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>

      {/* Reply delete confirmation — same reasoning as the post one below:
          the row is removed for everyone and cannot be restored. */}
      <Modal
        open={!!confirmDeleteReply}
        onClose={() => { if (!deleting) setConfirmDeleteReply(null); }}
        title="Delete this reply?"
        footer={
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={() => setConfirmDeleteReply(null)} disabled={deleting}>Cancel</Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={async () => {
                const target = confirmDeleteReply;
                if (!target) return;
                setDeleting(true);
                await handleDeleteReply(target.post, target.reply);
                setDeleting(false);
                setConfirmDeleteReply(null);
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-text-secondary">
          This removes the reply for everyone. It cannot be undone.
        </p>
      </Modal>

      {/* Delete confirmation — see handleDelete for why this is not a
          straight-through action. */}
      <Modal
        open={!!confirmDelete}
        onClose={() => { if (!deleting) setConfirmDelete(null); }}
        title="Delete this post?"
        footer={
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)} disabled={deleting}>Cancel</Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={async () => {
                const target = confirmDelete;
                if (!target) return;
                setDeleting(true);
                await handleDelete(target);
                setDeleting(false);
                setConfirmDelete(null);
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-text-secondary">
          This removes the post and its replies for everyone. It cannot be undone.
        </p>
      </Modal>

      <ReportModal subject={reportSubject} onClose={() => setReportSubject(null)} />
    </PaywallGate>
  );
}
