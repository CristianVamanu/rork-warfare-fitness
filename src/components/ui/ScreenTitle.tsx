/** The title of a screen. Longer titles step down in size so they stay on one line beside the icons. */
export function ScreenTitle({ children }: { children: string }) {
  const len = children.length > 14 ? 'long' : children.length > 10 ? 'mid' : undefined;
  return <h1 className="wf-title" data-len={len}><span>{children}</span></h1>;
}
