import { Capacitor, registerPlugin } from '@capacitor/core';

type Kind = 'light' | 'medium' | 'success';
interface HapticsPlugin {
  impact(o: { style: 'LIGHT' | 'MEDIUM' }): Promise<void>;
  notification(o: { type: 'SUCCESS' }): Promise<void>;
}
let native: HapticsPlugin | null | undefined;

/**
 * A short buzz. In the store apps it uses the phone's own haptics when that
 * build includes them; in a browser it vibrates. Safari on iPhone offers web
 * pages neither, so there it does nothing.
 */
export function haptic(kind: Kind): void {
  try {
    if (native === undefined) native = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics') ? registerPlugin<HapticsPlugin>('Haptics') : null;
    if (native) {
      (kind === 'success' ? native.notification({ type: 'SUCCESS' }) : native.impact({ style: kind === 'light' ? 'LIGHT' : 'MEDIUM' })).catch(() => {});
      return;
    }
    navigator.vibrate?.(kind === 'success' ? [15, 30, 25] : kind === 'medium' ? 18 : 8);
  } catch { /* not supported */ }
}
