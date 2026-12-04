/**
 * The matte-black backdrop shared by the loading screen and the sign-in
 * screen: carbon texture, soft amber light, thin gold streaks and a faint W.
 * Both screens paint exactly this, so going from one to the other changes
 * the content and never the ground behind it (that swap was the flash).
 *
 * Fixed to the viewport. Never place it inside a transformed or animated
 * parent: that would size it to the parent instead of the screen.
 */
export function StealthBackdrop() {
  return (
    <div aria-hidden="true" className="wfs-bg">
      <div className="wfs-carbon" />
      <div className="wfs-glow wfs-glow-top" />
      <div className="wfs-glow wfs-glow-bottom" />
      <span className="wfs-streak" style={{ top: '9%', left: '-12%', width: '58%' }} />
      <span className="wfs-streak wfs-streak-thin" style={{ top: '15%', left: '-6%', width: '40%' }} />
      <span className="wfs-streak" style={{ bottom: '10%', right: '-14%', width: '62%' }} />
      <span className="wfs-streak wfs-streak-thin" style={{ bottom: '17%', right: '-8%', width: '38%' }} />
      <span className="wfs-shard" style={{ top: '-8%', right: '-22%' }} />
      <span className="wfs-shard" style={{ bottom: '-10%', left: '-24%' }} />
      <svg className="wfs-w" viewBox="0 0 200 120" fill="none">
        <path d="M6 8h34l26 62 20-46h28l20 46 26-62h34L146 112h-28l-18-42-18 42H54L6 8Z" stroke="currentColor" strokeWidth="1.2" />
        <path d="M40 8l32 76M160 8l-32 76" stroke="currentColor" strokeWidth="0.6" opacity=".6" />
      </svg>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.wfs-bg{position:fixed;inset:0;z-index:-1;overflow:hidden;background:#050505;pointer-events:none}
.wfs-carbon{position:absolute;inset:0;opacity:.5;background-image:
  linear-gradient(27deg,#0d0d0f 5px,transparent 5px),linear-gradient(207deg,#0d0d0f 5px,transparent 5px),
  linear-gradient(27deg,#141416 5px,transparent 5px),linear-gradient(207deg,#141416 5px,transparent 5px);
  background-size:10px 10px;background-position:0 5px,5px 0,0 10px,5px 5px;background-color:#070708}
.wfs-glow{position:absolute;border-radius:50%;filter:blur(70px)}
.wfs-glow-top{top:-140px;left:50%;transform:translateX(-50%);width:420px;height:300px;background:rgba(245,166,35,.13)}
.wfs-glow-bottom{bottom:-180px;right:-120px;width:380px;height:320px;background:rgba(245,166,35,.10)}
.wfs-streak{position:absolute;height:2px;transform:rotate(-38deg);transform-origin:center;
  background:linear-gradient(90deg,transparent,rgba(245,166,35,.75) 45%,#FFD27A 55%,transparent);
  box-shadow:0 0 12px rgba(245,166,35,.35)}
.wfs-streak-thin{height:1px;opacity:.55;box-shadow:none}
.wfs-shard{position:absolute;width:70%;aspect-ratio:1.6;transform:rotate(-38deg);
  background:linear-gradient(180deg,rgba(255,255,255,.035),transparent 60%);border-top:1px solid rgba(245,166,35,.14)}
.wfs-w{position:absolute;left:50%;top:52%;width:150%;max-width:760px;transform:translate(-50%,-50%);color:rgba(245,166,35,.07)}
`;
