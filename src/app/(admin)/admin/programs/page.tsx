'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import { lengthTerse } from '@/lib/programLength';
import { useRouter } from 'next/navigation';
import { Plus, Edit2, Trash2, EyeOff, Users, Sparkles, Dumbbell, Crown, Stethoscope, AlertTriangle, ShieldCheck, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { getIdToken } from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { getAllPrograms, deleteProgram, getAllUsers, enrollInProgram, getDeletedMockIds, permanentlyDeleteMockProgram, getPurgedMockIds, purgeMockProgram, getSystemConfig, updateProgram, upsertProgram } from '@/lib/firestore';
import { MOCK_PROGRAMS } from '@/lib/programs';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { AdminShell } from '@/components/admin/AdminShell';
import { adminGroups } from '@/components/admin/nav';
import type { Program } from '@/types';
import { ProgramMatchingPanel } from '@/components/admin/ProgramMatchingPanel';
import type { ProgramMatching } from '@/lib/programMatching';

interface UserRow { id: string; displayName?: string; email?: string; activeProgram?: { programId?: string; programName?: string } }

import type { Demo3DGap } from '@/lib/demo3d/check';

interface SwapGap { programId: string; programName: string; swappable: number; locked: string[]; noSwap: string[]; noVideo: string[] }
interface HealthFinding {
  programId: string;
  programName: string;
  exerciseId: string;
  exerciseName: string;
  missingMuscleGroup: boolean;
  missingVideoMatch: boolean;
}

interface CoachingAudit {
  verdict: 'pass' | 'fail' | 'incomplete';
  summary: string;
  checks: { id: string; label: string; status: 'pass' | 'fail' | 'unknown'; detail: string }[];
  coachingPrograms: { id: string; name: string; flaggedPublic: boolean; status: string }[];
  membersOnCoaching: { uid: string; name: string; email: string; program: string }[];
  ranAt: string;
}

export default function ProgramsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [programs, setPrograms] = useState<(Program & { visibility?: string; _mock?: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [assignModal, setAssignModal] = useState<(Program & { visibility?: string }) | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [builtinsImported, setBuiltinsImported] = useState(true);
  const [importing, setImporting] = useState(false);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthResult, setHealthResult] = useState<{ programsChecked: number; librarySize: number; findings: HealthFinding[]; demos?: Demo3DGap[]; swapGaps?: SwapGap[] } | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [audit, setAudit] = useState<CoachingAudit | null>(null);
  const [deletingForever, setDeletingForever] = useState<string | null>(null);

  async function runCoachingAudit(fix = false) {
    if (!user) return;
    setAuditing(true);
    try {
      const headers = { Authorization: `Bearer ${await getIdToken(user)}` };
      if (fix) {
        const r = await fetch('/api/admin/coaching-audit', { method: 'POST', headers });
        if (!r.ok) throw new Error((await r.json()).error || 'Fix failed');
      }
      const res = await fetch('/api/admin/coaching-audit', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audit failed');
      setAudit(data);
      if (data.verdict === 'pass') toast.success(data.summary);
      else toast.error(data.summary);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Audit failed');
    } finally {
      setAuditing(false);
    }
  }

  async function runHealthCheck() {
    if (!user) return;
    setHealthChecking(true);
    setHealthResult(null);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/program-health', { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Health check failed');
      setHealthResult(data);
      const gaps = data.findings.length + ((data.demos ?? []) as Demo3DGap[]).reduce((n, d) => n + d.missing.length, 0);
      if (gaps === 0) toast.success('Every exercise is tagged and in 3D');
      else toast(`${gaps} thing${gaps === 1 ? '' : 's'} to look at`, { icon: '⚠️' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setHealthChecking(false);
    }
  }

  useEffect(() => {
    Promise.all([
      getAllPrograms().catch(() => []),
      getAllUsers().catch(() => []),
      getDeletedMockIds().catch(() => [] as string[]),
      getPurgedMockIds().catch(() => [] as string[]),
      getSystemConfig().catch(() => null),
    ]).then(([progs, u, deletedIds, purgedIds, cfg]) => {
      const firestoreProgs = progs as (Program & { visibility?: string })[];
      const fpIds = new Set(firestoreProgs.map(p => p.id));
      // Deleted and purged both mean "gone" — a purge always writes the id to
      // deletedMocks as well, but reading both means an id recorded by only
      // one of them (an older delete, a half-failed write) still stays gone.
      const deleted = new Set([...(deletedIds as string[]), ...(purgedIds as string[])]);
      // One list, and it is the truth: every program here is live for clients.
      // There is no hidden state to reason about any more — the only way a
      // program leaves this list is Delete, and Delete is permanent.
      // After the import, the database holds every program and the bundled
      // copies are not consulted at all — so what is listed here is exactly
      // what exists, and Delete removes it outright.
      const imported = (cfg as { builtinsImported?: boolean } | null)?.builtinsImported === true;
      setBuiltinsImported(imported);
      const mocks = imported
        ? []
        : MOCK_PROGRAMS
            .filter(p => !fpIds.has(p.id) && !deleted.has(p.id))
            .map(p => ({ ...p, _mock: true }));
      setPrograms([...firestoreProgs, ...mocks]);
      setUsers((u as UserRow[]).filter((x: UserRow & { role?: string }) => x.role !== 'admin'));
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  // Toggling premium/price on a built-in (mock) program promotes it to a
  // real Firestore doc in the same step — writing the mock's full content
  // plus the one changed field, via upsertProgram (merge:true, creates the
  // doc if it doesn't exist). No separate "edit and save it first" step;
  // the icon itself is the promotion action.
  async function handleSetPrice(p: Program & { _mock?: boolean }, price: number) {
    try {
      if (p._mock) {
        const { _mock, ...data } = p;
        void _mock;
        await upsertProgram(p.id, { ...data, price });
      } else {
        await updateProgram(p.id, { price });
      }
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, price, _mock: false } : x));
      toast.success(price > 0 ? `Price set to $${price.toFixed(2)}` : 'Price removed');
    } catch { toast.error('Failed to update price'); }
  }

  async function handleTogglePremium(p: Program & { _mock?: boolean }) {
    try {
      if (p._mock) {
        const { _mock, ...data } = p;
        void _mock;
        await upsertProgram(p.id, { ...data, isPremium: !p.isPremium });
      } else {
        await updateProgram(p.id, { isPremium: !p.isPremium });
      }
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, isPremium: !x.isPremium, _mock: false } : x));
      toast.success(p.isPremium ? 'Set to Free' : 'Set to Premium');
    } catch { toast.error('Failed to update'); }
  }

  // The matching fields — level, category, equipment, goal recommendation,
  // priority — saved straight from the list. Same promotion rule as price
  // and premium: writing to a built-in turns it into a real doc.
  async function handleSaveMatching(p: Program & { _mock?: boolean }, m: ProgramMatching) {
    try {
      if (p._mock) {
        const { _mock, ...data } = p;
        void _mock;
        await upsertProgram(p.id, { ...data, ...m });
      } else {
        await updateProgram(p.id, { ...m });
      }
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, ...m, _mock: false } : x));
      toast.success(`Matching saved for "${p.name}"`);
    } catch {
      // Not rethrown: the panel keeps its draft (the prop did not change),
      // so the admin can simply press Save again.
      toast.error('Failed to save matching');
    }
  }

  async function handlePublish(p: Program) {
    setPublishing(p.id);
    try {
      await updateProgram(p.id, { isPublic: true, status: 'published' });
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, isPublic: true } : x));
      void revalidatePublicPrograms();
      toast.success('Program published — now visible to clients');
    } catch { toast.error('Failed to publish'); }
    finally { setPublishing(null); }
  }

  async function handleUnpublish(p: Program) {
    setPublishing(p.id);
    try {
      await updateProgram(p.id, { isPublic: false, status: 'draft' });
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, isPublic: false } : x));
      void revalidatePublicPrograms();
      toast.success('Hidden — moved back to Draft, no longer visible to clients');
    } catch { toast.error('Failed to hide'); }
    finally { setPublishing(null); }
  }


  /**
   * Purges the cached public program pages. Fire-and-forget on purpose: the
   * public pages being stale for an hour is a small problem, a delete that
   * appears to fail because a cache purge failed is a worse one.
   */
  async function revalidatePublicPrograms() {
    try {
      if (!user) return;
      const token = await getIdToken(user);
      await fetch('/api/admin/revalidate-programs', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch { /* the 1h window is the fallback */ }
  }

  async function handleImportBuiltins() {
    if (!user) return;
    if (!confirm('Move the built-in programs into your database?\n\nAfter this they behave like any program you created: edit them, and Delete removes them completely. Programs you already deleted stay deleted.')) return;
    setImporting(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/import-builtins', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      toast.success(`${data.imported} program${data.imported === 1 ? '' : 's'} moved into your database`);
      window.location.reload();
    } catch (e) { toast.error((e as Error).message); }
    finally { setImporting(false); }
  }

  async function handleDelete(p: Program & { _mock?: boolean }) {
    // One path for every program. Deleting a built-in used to mean "hide it
    // into a second list", which then had its own restore and its own
    // delete-forever — three steps to remove a program, and a leftover row
    // either way. Delete means delete.
    // Who is currently ON this program. The confirm used to say only "this
    // cannot be undone", which is true of the program and silent about the
    // members: an enrolled member's training screen falls back to the seed
    // copy if one exists and to "Program not found" if it doesn't, and either
    // way they have lost the thing they are paying for without being told.
    // Deleting is still allowed — it is the admin's call — but never blind.
    const onIt = users.filter((u) => u.activeProgram?.programId === p.id || (!u.activeProgram?.programId && u.activeProgram?.programName === p.name));
    const who = onIt.slice(0, 5).map((u) => u.displayName || u.email || u.id).join(', ') + (onIt.length > 5 ? ` and ${onIt.length - 5} more` : '');
    const warning = onIt.length > 0
      ? `\n\n⚠ ${onIt.length} member${onIt.length === 1 ? ' is' : 's are'} currently on this program: ${who}.\nAssign them a different program first (Assign → pick a member), or they will lose their plan.`
      : '';
    if (!confirm(`Delete "${p.name}"? This cannot be undone.${warning}`)) return;
    try {
      if (p._mock) {
        await permanentlyDeleteMockProgram(p.id);
        await purgeMockProgram(p.id);
      } else {
        await deleteProgram(p.id);
      }
      setPrograms(prev => prev.filter(x => x.id !== p.id));
      void revalidatePublicPrograms();
      toast.success('Deleted');
    } catch { toast.error('Failed to delete'); }
  }

  async function handleAssign(u: UserRow) {
    if (!assignModal) return;
    setAssigning(u.id);
    try {
      await enrollInProgram(u.id, {
        id: assignModal.id,
        name: assignModal.name,
        weeks: assignModal.weeks,
        ongoing: (assignModal as { ongoing?: boolean }).ongoing === true,
        daysPerWeek: assignModal.daysPerWeek,
      });
      toast.success(`"${assignModal.name}" assigned to ${u.displayName}`);
      setUsers(prev => prev.map(x => x.id === u.id ? { ...x, activeProgram: { programName: assignModal.name } } : x));
    } catch { toast.error('Failed to assign'); }
    finally { setAssigning(null); }
  }

  const goalColor: Record<string, string> = {
    strength: 'accent', hypertrophy: 'info', endurance: 'success', 'weight-loss': 'danger', general: 'muted',
  };

  return (
    <AdminShell
      groups={adminGroups()}
      active={'programs' as const}
      onSelect={(id) => router.push(`/admin?tab=${id}`)}
      title="Programs"
      subtitle={`${programs.length} total`}
    >
    {/* Capped, like every other admin panel. Unconstrained, a program row
        stretched its description across the whole of a wide monitor and threw
        the row's own controls to the far edge, an arm's length from the name
        they belong to. */}
    <div className="space-y-5 max-w-[1180px]">
      <div className="flex flex-wrap items-center gap-3 justify-end">
        <div className="flex gap-2 w-full sm:w-auto">
          <Button size="sm" variant="secondary" className="flex-1 sm:flex-none" onClick={runHealthCheck} disabled={healthChecking}>
            <Stethoscope className="w-4 h-4" /> {healthChecking ? 'Checking...' : 'Health Check'}
          </Button>
          <Button size="sm" variant="secondary" className="flex-1 sm:flex-none" onClick={() => runCoachingAudit()} disabled={auditing}>
            <ShieldCheck className="w-4 h-4" /> {auditing ? 'Auditing...' : 'Audit 1-to-1'}
          </Button>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => router.push('/admin/programs/builder')}>
            <Sparkles className="w-4 h-4" /> Create with AI
          </Button>
        </div>
      </div>

      {/* 1-to-1 audit — proves, against the live database and the published
          rules, that a coaching program reaches a member only by a trainer
          or admin assigning it. */}
      {audit && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <ShieldCheck className={`w-4 h-4 ${audit.verdict === 'pass' ? 'text-emerald-400' : audit.verdict === 'fail' ? 'text-red-400' : 'text-amber-400'}`} />
            <p className="text-sm font-bold text-white">1-to-1 programs — {audit.summary}</p>
            {audit.coachingPrograms.some((p) => p.flaggedPublic) && (
              <Button size="sm" variant="secondary" className="ml-auto" onClick={() => runCoachingAudit(true)} disabled={auditing}>Fix flags</Button>
            )}
          </div>
          <div className="space-y-1.5">
            {audit.checks.map((c) => (
              <div key={c.id} className="flex items-start gap-2 text-xs p-2 rounded-lg bg-white/5">
                {c.status === 'pass' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  : c.status === 'fail' ? <XCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0 mt-0.5" />
                  : <HelpCircle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />}
                <div className="min-w-0">
                  <p className="text-white font-semibold">{c.label}</p>
                  <p className="text-text-secondary break-words">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs font-bold text-white mt-4 mb-1.5">Members currently on a 1-to-1 program ({audit.membersOnCoaching.length})</p>
          {audit.membersOnCoaching.length === 0 ? (
            <p className="text-xs text-text-secondary">Nobody.</p>
          ) : (
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {audit.membersOnCoaching.map((m) => (
                <p key={m.uid} className="text-xs text-text-secondary break-words">
                  <span className="text-white">{m.name || m.email || m.uid}</span>{m.name && m.email ? ` (${m.email})` : ''} — {m.program}
                </p>
              ))}
            </div>
          )}
          <p className="text-[11px] text-text-secondary mt-3">
            Check that list by eye: everyone on it should be someone you or a trainer assigned. Run {new Date(audit.ranAt).toLocaleString()}.
          </p>
        </Card>
      )}

      {/* Health check results — flags exercises missing a muscleGroup tag
          or with no matching video in the exerciseLibrary, checked live
          against real Firestore data since neither can be verified from
          the codebase alone. */}
      {healthResult && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Stethoscope className="w-4 h-4 text-accent" />
            <p className="text-sm font-bold text-white">
              Program Health — {healthResult.programsChecked} programs, {healthResult.librarySize} exercises in library
            </p>
          </div>
          {healthResult.findings.length === 0 ? (
            <p className="text-sm text-text-secondary">Every exercise has a muscle group tag.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {healthResult.findings.map((f) => (
                <div key={`${f.programId}-${f.exerciseId}`} className="flex items-start gap-2 text-xs p-2 rounded-lg bg-white/5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-white font-semibold">{f.exerciseName} <span className="text-text-tertiary font-normal">— {f.programName}</span></p>
                    <p className="text-text-secondary">
                      {[f.missingMuscleGroup && 'no muscle group tag', f.missingVideoMatch && 'no demo at all'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {healthResult.demos && (() => {
            const gaps = healthResult.demos.filter((d) => d.missing.length || d.unsure.length || d.noKettlebell?.length);
            const missing = healthResult.demos.reduce((n, d) => n + d.missing.length, 0);
            return (
              <div className="mt-4 pt-4 border-t border-white/10">
                <p className="text-sm font-bold text-white mb-1">3D demos, all weeks</p>
                <p className="text-xs text-text-secondary mb-2">{healthResult.demos.length} programs checked, every phase. {missing ? `${missing} ${missing === 1 ? 'exercise has' : 'exercises have'} no 3D demo.` : 'Every exercise has a 3D demo.'}</p>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {gaps.map((g) => (
                    <div key={g.programId} className="text-xs p-2 rounded-lg bg-white/5 space-y-0.5">
                      <p className="text-white font-semibold">{g.programName}</p>
                      {g.missing.map((m) => <p key={m.name} className="text-text-secondary"><span className="text-amber-400">No 3D:</span> {m.name} ({m.weeks})</p>)}
                      {!!g.noKettlebell?.length && <p className="text-text-secondary">Done without a kettlebell: {g.noKettlebell.join(', ')}</p>}
                      {g.unsure.map((u) => <p key={u.name} className="text-text-secondary">Check: {u.name} shows {u.demo}</p>)}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          {!!healthResult.swapGaps?.length && (
            <div className="mt-4 pt-4 border-t border-white/10">
              <p className="text-sm font-bold text-white mb-1">Swap cards in onboarding</p>
              <p className="text-xs text-text-secondary mb-2">Week 1 of each program: how many exercises a new member can swap, and which have a gap.</p>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {healthResult.swapGaps.map((g) => (
                  <div key={g.programId} className="text-xs p-2 rounded-lg bg-white/5 space-y-0.5">
                    <p className="text-white font-semibold">{g.programName} <span className="text-text-secondary font-normal">{g.swappable} can be swapped</span></p>
                    {g.noVideo.length > 0 && <p className="text-text-secondary">No demo video of its own: {g.noVideo.join(', ')}</p>}
                    {g.noSwap.length > 0 && <p className="text-text-secondary">No good swap: {g.noSwap.join(', ')}</p>}
                    {g.locked.length > 0 && <p className="text-text-secondary">Stays as written: {g.locked.join(', ')}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
      ) : programs.length === 0 ? (
        <Card className="p-10 text-center">
          <Dumbbell className="w-10 h-10 text-text-tertiary mx-auto mb-3" />
          <p className="text-white font-bold">No programs yet</p>
          <p className="text-text-secondary text-sm mt-1 mb-4">Use the AI builder to create your first program.</p>
          <Button onClick={() => router.push('/admin/programs/builder')}>
            <Sparkles className="w-4 h-4" /> Create with AI
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {programs.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <p className="text-sm font-bold text-white">{p.name}</p>
                    {(p as { _mock?: boolean })._mock && <Badge variant="muted">Built-in</Badge>}
                    {p.visibility === 'coaching' && <Badge variant="danger">1:1 Coaching</Badge>}
                    {p.isPublic && !p.visibility && <Badge variant="accent">Public</Badge>}
                    {p.visibility === 'public' && <Badge variant="accent">Public</Badge>}
                    {!(p as { _mock?: boolean })._mock && !p.isPublic && p.visibility !== 'coaching' && p.visibility !== 'public' && (
                      <Badge variant="muted">Draft — not visible to clients</Badge>
                    )}
                    {p.isPremium && <Badge variant="info"><Crown className="w-3 h-3 inline mr-0.5" />Premium</Badge>}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant={(goalColor[p.goal] || 'muted') as 'accent' | 'success' | 'danger' | 'info' | 'muted' | 'default'}>{p.goal}</Badge>
                    <Badge variant="muted">{p.level}</Badge>
                    {(p as { targetGender?: string }).targetGender && (p as { targetGender?: string }).targetGender !== 'anyone' && (
                      <Badge variant="muted">{(p as { targetGender?: string }).targetGender}</Badge>
                    )}
                    <span className="text-xs text-text-tertiary">{lengthTerse(p)} · {p.daysPerWeek}d/wk</span>
                  </div>
                  {/* Capped at a readable measure and allowed two lines. On a
                      wide monitor a single clamped line ran the width of the
                      screen, which is neither readable nor a useful preview. */}
                  {p.description && <p className="text-xs text-text-secondary mt-1.5 line-clamp-2 max-w-[70ch]">{p.description}</p>}
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <span className="text-xs text-text-tertiary">One-time price:</span>
                    <div className="relative">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-text-tertiary text-xs">$</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue={p.price || ''}
                        placeholder="0"
                        onBlur={(e) => {
                          const v = parseFloat(e.target.value) || 0;
                          if (v !== (p.price || 0)) handleSetPrice(p, v);
                        }}
                        className="w-20 bg-surface border border-white/10 rounded-lg pl-4 pr-1.5 py-1 text-xs text-white focus:outline-none focus:border-accent/50"
                      />
                    </div>
                    <span className="text-xs text-text-tertiary">optional — sells this program on its own</span>
                  </div>
                  <ProgramMatchingPanel program={p} onSave={(m) => handleSaveMatching(p, m)} />
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {!(p as { _mock?: boolean })._mock && !p.isPublic && p.visibility !== 'coaching' && p.visibility !== 'public' && (
                    <Button size="sm" onClick={() => handlePublish(p)} loading={publishing === p.id}>
                      Publish
                    </Button>
                  )}
                  {!(p as { _mock?: boolean })._mock && (p.isPublic || p.visibility === 'public') && (
                    <button
                      onClick={() => handleUnpublish(p)}
                      title="Hide (move back to Draft — no longer visible to clients)"
                      disabled={publishing === p.id}
                      className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors disabled:opacity-50"
                    >
                      <EyeOff className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => handleTogglePremium(p)}
                    title={p.isPremium ? 'Set Free' : 'Set Premium'}
                    className={`p-2 rounded-lg transition-colors ${p.isPremium ? 'text-yellow-400 hover:bg-yellow-400/10' : 'text-text-secondary hover:text-yellow-400 hover:bg-yellow-400/10'}`}
                  >
                    <Crown className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setAssignModal(p)}
                    title="Assign to client"
                    className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-accent transition-colors"
                  >
                    <Users className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => router.push(`/admin/programs/builder?id=${p.id}`)}
                    title={(p as { _mock?: boolean })._mock ? 'Edit (creates an editable copy)' : 'Edit'}
                    className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  {(p as { _mock?: boolean })._mock ? (
                    <button
                      onClick={() => handleDelete(p)}
                      title="Delete permanently"
                      className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors"
                    >
                      <EyeOff className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => handleDelete(p)}
                      title="Delete"
                      className="p-2 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {!builtinsImported && (
        <Card className="p-4 mb-4 border-accent/30 space-y-2">
          <p className="text-sm font-bold text-white">Take full control of the built-in programs</p>
          <p className="text-xs text-text-secondary">
            The built-in programs live inside the app itself, which is why deleting one only ever
            hid it — every visitor still downloaded it. Move them into your database and that ends:
            Delete removes a program completely, and nothing is downloaded that you have deleted.
            Programs you have already deleted stay deleted.
          </p>
          <Button variant="secondary" onClick={handleImportBuiltins} loading={importing}>
            Move built-in programs into my database
          </Button>
        </Card>
      )}

      {programs.some((p) => !p._mock && !p.isPublic && p.visibility !== 'coaching' && p.visibility !== 'public') && (
        <Card className="p-4 mt-4">
          <p className="text-sm font-bold text-white mb-1">Hidden / Draft Programs</p>
          <p className="text-xs text-text-secondary mb-3">
            Unpublished — not visible to clients. Restore to publish them again.
          </p>
          <div className="space-y-2">
            {programs
              .filter((p) => !p._mock && !p.isPublic && p.visibility !== 'coaching' && p.visibility !== 'public')
              .map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-sm text-white">{p.name}</span>
                  <Button size="sm" variant="secondary" onClick={() => handlePublish(p)} loading={publishing === p.id}>
                    Restore
                  </Button>
                </div>
              ))}
          </div>
        </Card>
      )}

      {/* Assign modal */}
      <Modal open={!!assignModal} onClose={() => setAssignModal(null)} title={`Assign "${assignModal?.name}"`}>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {users.length === 0 && <p className="text-text-secondary text-sm text-center py-4">No clients found.</p>}
          {users.map((u) => (
            <button
              key={u.id}
              onClick={() => handleAssign(u)}
              disabled={!!assigning}
              className="w-full text-left p-3 bg-surface-elevated rounded-xl hover:bg-white/5 transition-colors flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-full bg-accent-muted flex items-center justify-center text-accent text-xs font-bold">
                {u.displayName?.[0]?.toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white">{u.displayName || 'Unknown'}</p>
                <p className="text-xs text-text-secondary truncate">{u.email}</p>
                {u.activeProgram?.programName && (
                  <p className="text-xs text-text-tertiary">Current: {u.activeProgram.programName}</p>
                )}
              </div>
              {assigning === u.id && <span className="text-xs text-accent">Assigning…</span>}
            </button>
          ))}
        </div>
      </Modal>
    </div>
    </AdminShell>
  );
}
