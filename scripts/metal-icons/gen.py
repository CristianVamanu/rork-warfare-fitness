import math, base64
def defs(p):
    return f'''<defs>
<radialGradient id="{p}-bg" cx="35%" cy="28%" r="85%"><stop offset="0" stop-color="#2E2E34"/><stop offset=".55" stop-color="#1C1C20"/><stop offset="1" stop-color="#121214"/></radialGradient>
<linearGradient id="{p}-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset=".35" stop-color="#F59E0B"/><stop offset=".7" stop-color="#92400E"/><stop offset="1" stop-color="#D98A12"/></linearGradient>
<linearGradient id="{p}-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF7D6"/><stop offset=".22" stop-color="#FDE68A"/><stop offset=".55" stop-color="#F59E0B"/><stop offset="1" stop-color="#92400E"/></linearGradient>
<linearGradient id="{p}-goldv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset=".5" stop-color="#E08A0B"/><stop offset="1" stop-color="#78350F"/></linearGradient>
<linearGradient id="{p}-gun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6B7280"/><stop offset=".3" stop-color="#4B5563"/><stop offset=".65" stop-color="#27272A"/><stop offset="1" stop-color="#18181B"/></linearGradient>
<linearGradient id="{p}-hl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="{p}-ghl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D1D5DB" stop-opacity=".8"/><stop offset=".5" stop-color="#9CA3AF" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<filter id="{p}-sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="1.5" dy="4" stdDeviation="3" flood-color="#000" flood-opacity=".65"/></filter>
<filter id="{p}-bsh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity=".7"/></filter>
<filter id="{p}-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5"/></filter>
EXTRA</defs>'''
def bev(p, shapes, kind='gold', w=1.6):
    fill = f'url(#{p}-gold)' if kind=='gold' else f'url(#{p}-gun)'
    edge = '#5A2A08' if kind=='gold' else '#0B0B0D'
    hl = f'url(#{p}-hl)' if kind=='gold' else f'url(#{p}-ghl)'
    j=''.join
    return (f'<g transform="translate(1.4,2)" fill="{edge}">{j(shapes)}</g>'
            f'<g fill="{fill}">{j(shapes)}</g>'
            f'<g fill="none" stroke="{hl}" stroke-width="{w}" stroke-linejoin="round">{j(shapes)}</g>')
def star4(x,y,r):
    q=r*0.22
    return f'<path d="M{x} {y-r} L{x+q} {y-q} L{x+r} {y} L{x+q} {y+q} L{x} {y+r} L{x-q} {y+q} L{x-r} {y} L{x-q} {y-q}Z"/>'
def C(x,y,r): return f'<circle cx="{x}" cy="{y}" r="{r}"/>'
def R(x,y,w,h,rx=0): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}"/>'
def PE(d): return f'<path fill-rule="evenodd" d="{d}"/>'
def glyph(n,p):
    S=f'filter="url(#{p}-sh)"'; extra=''
    if n=='palette':
        pal='<path d="M48 16 C26 16 10 31 10 50 C10 69 26 82 44 82 C53 82 55 75 52 70 C48 63 53 58 60 58 L70 58 C81 58 88 50 88 41 C88 27 71 16 48 16 Z"/>'
        wells=''.join(f'<g>{bev(p,[C(x,y,r)],w=1.1)}</g>' for x,y,r in [(27,45,6.5),(40,31,6.5),(57,28,6.5),(72,37,6)])
        brush=(f'<g transform="rotate(32 78 60)" {S}>{bev(p,[R(74.5,26,7,38,3.5)],w=1.1)}'
               f'<rect x="73.5" y="62" width="9" height="9" rx="1.5" fill="url(#{p}-gun)" stroke="#9CA3AF" stroke-width=".6"/>'
               f'<path d="M73.5 71 L82.5 71 C82.5 80 80 86 78 91 C76 86 73.5 80 73.5 71Z" fill="url(#{p}-goldv)"/></g>')
        g=f'<g {S}>{bev(p,[pal],"gun",1.8)}<circle cx="31" cy="65" r="5.5" fill="#0E0E10" stroke="#3F3F46" stroke-width="1"/></g>{wells}{brush}'
    elif n=='bell':
        body='<path d="M50 17 C36 17 28 28 28 42 L28 56 C28 62 24 66 19 70 L81 70 C76 66 72 62 72 56 L72 42 C72 28 64 17 50 17Z"/>'
        arcs=''.join(f'<path d="{d}" fill="none" stroke="url(#{p}-goldv)" stroke-width="3.4" stroke-linecap="round"/>' for d in ['M15 34 C10 43 10 55 15 64','M5 28 C-2 40 -2 58 5 70','M85 34 C90 43 90 55 85 64','M95 28 C102 40 102 58 95 70'])
        extra=f'<radialGradient id="{p}-dot" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#FEF3C7"/><stop offset=".45" stop-color="#F59E0B"/><stop offset="1" stop-color="#B45309"/></radialGradient>'
        g=(f'{arcs}<g {S}>{bev(p,[C(50,83,6.5)],w=1.1)}{bev(p,[C(50,14,4.5),body])}'
           f'<path d="M36 26 C32 32 32 42 33 52" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>'
           f'{bev(p,[R(16,68,68,8,4)],w=1.1)}</g>'
           f'<circle cx="78" cy="20" r="13" fill="#F59E0B" opacity=".75" filter="url(#{p}-glow)"/><circle cx="78" cy="20" r="8.5" fill="url(#{p}-dot)" stroke="#161618" stroke-width="1.6"/>')
    elif n=='chat':
        back=['<rect x="36" y="32" width="54" height="38" rx="15"/>','<path d="M72 66 L84 84 L60 68Z"/>']
        front=['<rect x="8" y="16" width="62" height="44" rx="17"/>','<path d="M22 54 L16 76 L42 58Z"/>']
        dots=''.join(f'<circle cx="{x}" cy="38" r="4.6" fill="#1C1408"/><path d="M{x-3.2} 40 A4.6 4.6 0 0 0 {x+3.2} 40" fill="none" stroke="#FDE68A" stroke-opacity=".6" stroke-width=".9"/>' for x in (25,39,53))
        g=f'<g {S}>{bev(p,back,"gun")}</g><g {S}>{bev(p,front)}{dots}</g>'
    elif n=='globe':
        extra=f'<radialGradient id="{p}-sph" cx="32%" cy="28%" r="80%"><stop offset="0" stop-color="#6B7280"/><stop offset=".45" stop-color="#2F3136"/><stop offset="1" stop-color="#111113"/></radialGradient><clipPath id="{p}-clip"><circle cx="50" cy="50" r="30"/></clipPath>'
        land=(f'<g clip-path="url(#{p}-clip)" fill="url(#{p}-gold)" transform="translate(50 50) scale(1.22) translate(-50 -50)" stroke="#5A2A08" stroke-width=".6"><path d="M30 34 C36 28 46 28 50 33 C54 38 48 42 44 46 C40 50 42 56 37 58 C31 56 26 44 30 34Z"/><path d="M56 30 C64 30 72 36 74 44 C70 46 66 42 62 44 C58 46 60 52 56 50 C52 46 52 34 56 30Z"/><path d="M52 58 C58 56 66 58 68 64 C64 72 56 76 50 74 C48 68 48 62 52 58Z"/><path d="M28 62 C32 62 36 66 36 72 L30 70Z"/></g>')
        ring=lambda rot,half: f'<g transform="rotate({rot} 50 50)"><path d="{half}" fill="none" stroke="#5A2A08" stroke-width="4.6" transform="translate(.8,1.4)"/><path d="{half}" fill="none" stroke="url(#{p}-gold)" stroke-width="4"/><path d="{half}" fill="none" stroke="#FFF7D6" stroke-opacity=".7" stroke-width=".9" transform="translate(-.5,-1)"/></g>'
        top='M8 50 A42 13 0 0 1 92 50'; bot='M8 50 A42 13 0 0 0 92 50'
        g=(f'{ring(-24,top)}{ring(38,top)}<g {S}><circle cx="50" cy="50" r="30" fill="url(#{p}-sph)"/>{land}<circle cx="50" cy="50" r="30" fill="none" stroke="url(#{p}-ghl)" stroke-width="1.6"/></g>{ring(-24,bot)}{ring(38,bot)}')
    elif n=='gear':
        pts=[];N=8
        for i in range(N):
            a=2*math.pi*i/N
            for da,r in [(-0.26,27),(-0.16,37),(0.16,37),(0.26,27)]:
                pts.append((50+r*math.cos(a+da),50+r*math.sin(a+da)))
        d='M'+' L'.join(f'{x:.1f} {y:.1f}' for x,y in pts)+'Z'
        gear=f'<path fill-rule="evenodd" d="{d} M50 34 A16 16 0 1 0 50.01 34Z" stroke-linejoin="round"/>'
        spokes=''.join(f'<rect x="48.4" y="35" width="3.2" height="30" rx="1" transform="rotate({a} 50 50)" fill="#3F3F46"/>' for a in (0,60,120))
        g=(f'<g {S}><circle cx="50" cy="50" r="17" fill="#0E0E10"/>{spokes}{bev(p,[gear])}'
           f'{bev(p,[PE("M50 39 A11 11 0 1 0 50.01 39Z M50 44.5 A5.5 5.5 0 1 1 49.99 44.5Z")],"gun",1.1)}<circle cx="50" cy="50" r="5.2" fill="#0B0B0D"/></g>')
    elif n=='ai':
        P=[(30,40),(41,29),(55,25),(68,31),(77,44),(73,59),(61,69),(46,71),(33,64),(24,52),(43,45),(58,44),(51,57),(64,54),(37,54)]
        Eg=[(0,1),(1,2),(2,3),(3,4),(4,5),(5,6),(6,7),(7,8),(8,9),(9,0),(0,10),(1,10),(2,11),(3,11),(10,11),(10,12),(11,12),(11,13),(4,13),(5,13),(12,13),(12,7),(12,6),(10,14),(14,8),(14,9),(14,12),(2,10)]
        lines=''.join(f'<path d="M{P[a][0]} {P[a][1]} L{P[b][0]} {P[b][1]}"/>' for a,b in Eg)
        nodes=''.join(f'<circle cx="{x}" cy="{y}" r="3.4" fill="url(#{p}-gold)" stroke="#5A2A08" stroke-width=".5"/><circle cx="{x-1}" cy="{y-1}" r="1" fill="#fff" opacity=".85"/>' for x,y in P)
        sp=star4(86,20,9)+star4(15,22,6)+star4(88,74,6)+star4(13,76,4.5)+star4(50,10,3.5)
        g=(f'<g transform="translate(50 50) scale(1.2) translate(-50 -50)"><g filter="url(#{p}-glow)" opacity=".7" stroke="#F59E0B" stroke-width="5" fill="none">{lines}</g>'
           f'<g {S}><g stroke="url(#{p}-goldv)" stroke-width="2" stroke-linecap="round" fill="none">{lines}</g>{nodes}<g fill="url(#{p}-gold)" stroke="#FFF7D6" stroke-width=".5">{sp}</g></g></g>')
    elif n=='support':
        ring=PE("M50 15 A35 35 0 1 0 50.01 15Z M50 34 A16 16 0 1 1 49.99 34Z")
        g=(f'<g {S}>{bev(p,[ring])}'
           f'<circle cx="50" cy="50" r="25.5" fill="none" stroke="url(#{p}-gun)" stroke-width="19" stroke-dasharray="15 25.06" transform="rotate(27.8 50 50)"/>'
           f'<circle cx="50" cy="50" r="34.2" fill="none" stroke="url(#{p}-ghl)" stroke-width="1.2" stroke-dasharray="20.1 33.62" transform="rotate(27.8 50 50)"/>'
           f'<circle cx="50" cy="50" r="16" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="1.4"/><path d="M26 34 A29 29 0 0 1 40 23" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.4" stroke-linecap="round"/></g>')
    elif n=='nutrition':
        fork=['<path d="M40 10 L40 32 C40 39 44 42 47 43 L47 86 C47 90 53 90 53 86 L53 43 C56 42 60 39 60 32 L60 10 L56.4 10 L56.4 31 L52 31 L52 10 L48 10 L48 31 L43.6 31 L43.6 10Z"/>']
        knife=['<path d="M46.5 10 C57 13 60 30 57 48 L53.5 48 L53.5 86 C53.5 90 46.5 90 46.5 86Z"/>']
        g=(f'<g {S}><circle cx="50" cy="50" r="35" fill="none" stroke="#0B0B0D" stroke-width="9" transform="translate(1.2,2)"/><circle cx="50" cy="50" r="35" fill="none" stroke="url(#{p}-gun)" stroke-width="8"/><circle cx="50" cy="50" r="38.6" fill="none" stroke="url(#{p}-ghl)" stroke-width="1.2"/><circle cx="50" cy="50" r="30" fill="#141416" stroke="#3F3F46" stroke-width=".8"/></g>'
           f'<g transform="rotate(38 50 50)" {S}>{bev(p,knife,w=1.2)}</g><g transform="rotate(-38 50 50)" {S}>{bev(p,fork,w=1.2)}</g>')
    elif n=='hydration':
        drop='<path d="M50 8 C50 8 22 41 22 60 C22 76 35 88 50 88 C65 88 78 76 78 60 C78 41 50 8 50 8Z"/>'
        extra=f'<linearGradient id="{p}-glass" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#7DD3FC"/><stop offset=".4" stop-color="#0E7490"/><stop offset=".72" stop-color="#1E3A5F"/><stop offset="1" stop-color="#B45309"/></linearGradient><radialGradient id="{p}-refr" cx="62%" cy="78%" r="45%"><stop offset="0" stop-color="#FBBF24" stop-opacity=".95"/><stop offset="1" stop-color="#F59E0B" stop-opacity="0"/></radialGradient>'
        inner='M50 22 C50 22 30 46 30 60 C30 71.5 39 80 50 80 C61 80 70 71.5 70 60 C70 46 50 22 50 22Z'
        g=(f'<g {S}>{bev(p,[drop])}<path d="{inner}" fill="url(#{p}-glass)" stroke="#3B1A05" stroke-width="1"/><path d="{inner}" fill="url(#{p}-refr)"/>'
           f'<path d="M41 47 C36 54 35 60 36.5 66" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="3.2" stroke-linecap="round"/><circle cx="40" cy="72" r="1.8" fill="#fff" opacity=".8"/><path d="M57 74 C62 71 65 66 65 60" fill="none" stroke="#FDE68A" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/></g>')
    elif n=='recovery':
        pulse=lambda x0,s: f'<path d="M{x0} 54 l{5*s} 0 l{3*s} -9 l{4*s} 18 l{3*s} -9 l{5*s} 0" fill="none" stroke="url(#{p}-goldv)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'
        bolt='M55 31 L39 56 L48.5 56 L44 76 L62 49 L52 49Z'
        g=(f'{pulse(2,1)}{pulse(98,-1)}<g {S}>{bev(p,[R(41,11,18,11,3),R(26,19,48,68,10)])}'
           f'<rect x="32.5" y="26" width="35" height="54" rx="5.5" fill="#101012" stroke="#3B1A05" stroke-width="1"/><path d="M33.5 79 L33.5 31 A4.5 4.5 0 0 1 38 26.8" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.4"/></g>'
           f'<path d="{bolt}" fill="#F59E0B" filter="url(#{p}-glow)" opacity=".9"/><path d="{bolt}" fill="url(#{p}-gold)" stroke="#FFF7D6" stroke-width=".7" stroke-linejoin="round"/>')
    elif n=='trophy':
        cup='<path d="M29 14 L71 14 L71 33 C71 47 62 56 50 56 C38 56 29 47 29 33Z"/>'
        handle=lambda d: f'<path d="{d}" fill="none" stroke="#5A2A08" stroke-width="6" transform="translate(1,1.6)"/><path d="{d}" fill="none" stroke="url(#{p}-gold)" stroke-width="5" stroke-linecap="round"/><path d="{d}" fill="none" stroke="#FFF7D6" stroke-opacity=".6" stroke-width="1" transform="translate(-.8,-.8)"/>'
        sp=[];
        for i in range(10):
            a=-math.pi/2+i*math.pi/5; r=9.5 if i%2==0 else 4.2; sp.append(f'{50+r*math.cos(a):.1f} {33+r*math.sin(a):.1f}')
        star='M'+' L'.join(sp)+'Z'
        g=(f'{handle("M30 20 C13 20 14 42 33 44")}{handle("M70 20 C87 20 86 42 67 44")}<g {S}>{bev(p,[R(28,72,44,15,3.5)],"gun",1.2)}'
           f'{bev(p,[R(45.5,54,9,13),R(35,65,30,8,2.5),cup])}'
           f'<path d="{star}" fill="#7C3A0A" stroke="#3B1A05" stroke-width=".8"/><path d="{star}" fill="none" stroke="#FDE68A" stroke-opacity=".7" stroke-width=".7" transform="translate(.6,.8)"/>'
           f'<path d="M35 18 C34 28 35 38 40 46" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.6" stroke-linecap="round"/><rect x="38" y="77" width="24" height="5" rx="1.5" fill="url(#{p}-goldv)" opacity=".9"/></g>')
    elif n=='flame':
        extra=(f'<linearGradient id="{p}-f1" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#FBBF24"/><stop offset=".4" stop-color="#D97706"/><stop offset="1" stop-color="#7C2D12"/></linearGradient>'
               f'<linearGradient id="{p}-f2" x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#FEF3C7"/><stop offset=".5" stop-color="#FBBF24"/><stop offset="1" stop-color="#EA7A0B"/></linearGradient>'
               f'<radialGradient id="{p}-f3" cx="50%" cy="70%" r="60%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#FFF7D6"/><stop offset="1" stop-color="#FDE68A"/></radialGradient>')
        o='M50 6 C54 24 73 32 75 55 C77 74 65 90 50 90 C35 90 23 76 25 57 C26 46 32 40 35 31 C39 40 42 43 45 43 C44 30 46 17 50 6Z'
        m='M51 34 C54 45 65 51 65 65 C65 78 58 86 50 86 C42 86 35 78 35 67 C35 59 40 55 42 48 C44 53 46 55 49 55 C48 47 49 41 51 34Z'
        c='M50 58 C52 64 57 67 57 74 C57 81 54 85 50 85 C46 85 43 81 43 75 C43 69 48 65 50 58Z'
        g=(f'<path d="{o}" fill="#F59E0B" filter="url(#{p}-glow)" opacity=".55"/><g {S}><path d="{o}" fill="#4A1A06" transform="translate(1.4,2)"/><path d="{o}" fill="url(#{p}-f1)"/><path d="{o}" fill="none" stroke="url(#{p}-hl)" stroke-width="1.6"/>'
           f'<path d="{m}" fill="#9A4A08" transform="translate(1,1.4)"/><path d="{m}" fill="url(#{p}-f2)"/><path d="{m}" fill="none" stroke="url(#{p}-hl)" stroke-width="1"/><path d="{c}" fill="url(#{p}-f3)"/></g>')
    elif n=='dumbbell':
        knurl=''.join(f'<path d="M{x} 45.5 l3 9 M{x+3} 45.5 l-3 9" stroke="#5A2A08" stroke-width=".7" opacity=".8"/>' for x in range(35,64,4))
        plate=lambda x,y,w,h: f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3.2"/>'
        g=(f'<g transform="rotate(-35 50 50)" {S}>{bev(p,[R(4,44,92,12,2.5)],w=1.1)}{knurl}'
           f'{bev(p,[plate(22,24,12,52),plate(66,24,12,52)],"gun",1.4)}{bev(p,[plate(10,32,10,36),plate(80,32,10,36)],"gun",1.4)}'
           + ''.join(f'<rect x="{x}" y="{y}" width="2" height="{h}" rx="1" fill="url(#{p}-goldv)" opacity=".9"/>' for x,y,h in [(27,28,44),(71,28,44),(14,36,28),(84,36,28)]) + '</g>')
    return g, extra
def icon(n,label,size,p):
    g,extra=glyph(n,p)
    if size==40:
        badge=(f'<g filter="url(#{p}-bsh)"><circle cx="20" cy="20" r="18.4" fill="url(#{p}-rim)"/><circle cx="20" cy="20" r="16.9" fill="url(#{p}-bg)"/></g>'
               f'<circle cx="20" cy="20" r="16.9" fill="none" stroke="#000" stroke-opacity=".7" stroke-width=".7"/><circle cx="20" cy="20" r="18" fill="none" stroke="#FFF7D6" stroke-opacity=".45" stroke-width=".4"/><path d="M8.2 29 A15.6 15.6 0 0 0 31.8 29" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width=".8"/>')
        tr='translate(20 20) scale(.262) translate(-50 -50)'
    else:
        badge=(f'<g filter="url(#{p}-bsh)"><rect x="2.5" y="2.5" width="59" height="59" rx="15" fill="url(#{p}-rim)"/><rect x="4.4" y="4.4" width="55.2" height="55.2" rx="13.2" fill="url(#{p}-bg)"/></g>'
               f'<rect x="4.4" y="4.4" width="55.2" height="55.2" rx="13.2" fill="none" stroke="#000" stroke-opacity=".7" stroke-width=".9"/><rect x="3" y="3" width="58" height="58" rx="14.6" fill="none" stroke="#FFF7D6" stroke-opacity=".4" stroke-width=".5"/>')
        tr='translate(32 32) scale(.43) translate(-50 -50)'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}" role="img" aria-label="{label}">'
            + defs(p).replace('EXTRA',extra) + badge + f'<g transform="{tr}">{g}</g></svg>')
HEAD=[('palette','Theme palette','Switches the app colour theme'),('bell','Notifications','Alerts, with an unread dot'),('chat','Chat / Messages','Coach and member messages'),('globe','Community','Feed, groups and leaderboards'),('gear','Settings','Account and app settings'),('ai','AI Coach','Opens the AI coach')]
DASH=[('nutrition','Nutrition','Meals, calories and macros'),('hydration','Hydration','Daily water intake'),('recovery','Recovery','Muscle recovery status'),('trophy','30-Day Challenge','Challenge progress'),('flame','Streak flame','Training streak'),('dumbbell','Workouts','Sessions and programs')]
def card(i,n,l,s,size,pre):
    return f'<figure class="spec" data-size="{size}"><div class="stage">{icon(n,l,size,pre)}</div><figcaption><span class="no">{i:02d}</span><strong>{l}</strong><small>{s}</small><button type="button" class="copy" id="copy-{pre}">Copy SVG</button></figcaption></figure>'
logo=base64.b64encode(open('/home/user/rork-warfare-fitness/public/brand/logo-wf.webp','rb').read()).decode()
def hdr(tag,names):
    return f'<div class="bar"><img src="data:image/webp;base64,{logo}" alt="Warfare Fitness" class="logo"><div class="acts">'+''.join(icon(n,l,40,f'{tag}{n}') for n,l,_ in HEAD if n in names)+'</div></div>'
tiles=''.join(f'<div class="tile">{icon(n,l,64,"t"+n)}<div><b>{l}</b><span>{v}</span></div></div>' for (n,l,_),v in zip(DASH,['1,840 / 2,463 kcal','1.5 / 3.5 L','Chest ready','Day 12 of 30','2-day streak','3 of 6 this week']))
html=open('tpl.html').read()
html=html.replace('%%HEAD%%',''.join(card(i+1,n,l,s,40,'wfh-'+n) for i,(n,l,s) in enumerate(HEAD)))
html=html.replace('%%DASH%%',''.join(card(i+7,n,l,s,64,'wfd-'+n) for i,(n,l,s) in enumerate(DASH)))
html=html.replace('%%BARA%%',hdr('a',['palette','bell','chat'])).replace('%%BARB%%',hdr('b',['palette','bell','chat','gear'])).replace('%%TILES%%',tiles)
open('warfare-icons.html','w').write(html); print(len(html))
