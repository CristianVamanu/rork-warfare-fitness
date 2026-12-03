import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadPublicChallenge } from '@/lib/challengesPublic';
import { PACK_COLORS } from '@/lib/challengePack';

export const runtime = 'nodejs';

/**
 * The picture a shared challenge link shows (WhatsApp, iMessage, X…): the
 * challenge's own pack with its label, its title and brief. Used when the
 * challenge has no uploaded cover.
 */
const file = (p: string) => readFile(path.join(process.cwd(), 'public', p));

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await loadPublicChallenge(id).catch(() => null);
  if (!c) return new Response('Not found', { status: 404 });
  const [font, pack] = await Promise.all([file('fonts/Inter-ExtraBold.otf'), file(`ripz/og/${c.print.color}.png`)]);
  const [, mid, deep] = PACK_COLORS[c.print.color];
  const l1 = `${c.print.big} ${c.print.mid}`.trim(), l2 = c.print.small.trim();
  const PW = 340, PH = 539;
  const fit = (t: string) => Math.min(PW * 0.064, (PW * 0.86) / (Math.max(t.length, 1) * 0.74));
  const brief = c.brief.length > 110 ? c.brief.slice(0, 107).trimEnd() + '…' : c.brief;
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: 'flex', alignItems: 'center', background: `radial-gradient(circle at 24% 50%, ${deep} 0%, #0a0806 58%)`, color: '#fff', fontFamily: 'Inter' }}>
        <div style={{ display: 'flex', position: 'relative', width: PW, height: PH, marginLeft: 90, transform: 'rotate(-5deg)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
          <img src={`data:image/png;base64,${pack.toString('base64')}`} width={PW} height={PH} />
          <div style={{ position: 'absolute', left: 0, top: PH * 0.715, width: PW, height: PH * 0.17, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textTransform: 'uppercase', letterSpacing: '0.07em', lineHeight: 1.18 }}>
            {l1 ? <span style={{ fontSize: fit(l1) }}>{l1}</span> : null}
            {l2 ? <span style={{ fontSize: fit(l2) }}>{l2}</span> : null}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 80, width: 620 }}>
          <span style={{ fontSize: 24, letterSpacing: '0.3em', color: mid, textTransform: 'uppercase' }}>{c.status === 'live' ? 'Live challenge' : 'Challenge'}</span>
          <span style={{ fontSize: c.title.length > 22 ? 64 : 84, lineHeight: 1.04, marginTop: 14, letterSpacing: '-0.02em' }}>{c.title}</span>
          <span style={{ fontSize: 30, lineHeight: 1.3, marginTop: 22, color: '#d8ccc0' }}>{brief}</span>
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 34 }}>
            <span style={{ fontSize: 28, padding: '14px 30px', borderRadius: 40, background: '#FF8A2A', color: '#140800' }}>Are you in?</span>
            <span style={{ fontSize: 24, marginLeft: 22, color: '#b8aca0' }}>WARFARE FITNESS</span>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: [{ name: 'Inter', data: font, weight: 800, style: 'normal' }], headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } },
  );
}
