'use client';

import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useHeaderData } from '@/contexts/HeaderDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { strengthCall } from '@/lib/strength/client';
import { CHAT_TARGET_KEY } from '@/components/chat/ChatDrawer';

interface Mine { coach: { name: string; photo: string | null } | null; canMessage: boolean }

/**
 * Who the member's coach is, with a way to write to them. Renders nothing
 * for a member with no coach, so it can sit on a page everyone sees.
 */
export function YourCoachCard() {
  const [mine, setMine] = useState<Mine | null>(null);
  const [opening, setOpening] = useState(false);
  const { openChat } = useHeaderData();

  // Waits for the sign-in to be known: on a fresh page load it is not yet when this first renders.
  const { user } = useAuth();
  useEffect(() => { if (user) strengthCall<Mine>('/api/coach/mine').then(setMine).catch(() => setMine(null)); }, [user]);
  if (!mine?.coach) return null;

  async function message() {
    setOpening(true);
    try {
      const { conversationId } = await strengthCall<{ conversationId: string }>('/api/coach/conversation', { method: 'POST', body: '{}' });
      try { sessionStorage.setItem(CHAT_TARGET_KEY, conversationId); } catch { /* the panel still opens on the list */ }
      openChat();
    } catch (e) {
      toast.error((e as Error).message || 'Could not open the chat');
    } finally {
      setOpening(false);
    }
  }

  return (
    <div data-testid="your-coach">
    <Card className="p-4 flex items-center gap-3">
      {mine.coach.photo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={mine.coach.photo} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
        : <div className="w-11 h-11 rounded-full bg-accent/15 border border-accent/30 flex items-center justify-center text-base font-black text-accent shrink-0">{mine.coach.name.charAt(0).toUpperCase()}</div>}
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-text-secondary">Your coach</p>
        <p className="text-base font-bold text-white truncate">{mine.coach.name}</p>
      </div>
      {mine.canMessage && (
        <Button size="sm" onClick={message} loading={opening}>
          <MessageCircle className="w-4 h-4" /> Message
        </Button>
      )}
    </Card>
    </div>
  );
}
