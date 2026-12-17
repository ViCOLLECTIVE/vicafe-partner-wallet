export type Platform = 'ios' | 'android' | 'desktop';

export function detectPlatform(
  ua: string = navigator.userAgent,
  touchPoints: number = navigator.maxTouchPoints ?? 0,
): Platform {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // iPadOS meldet sich als Mac, hat aber Touch
  if (/Macintosh/.test(ua) && touchPoints > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Erkennt Browser, die in einer App eingebettet sind (WebView). Wallet-Downloads scheitern dort oft.
 * Heuristik: bekannte App-Kennungen, Android-«wv», iOS ohne «Safari/»-Token.
 * Gmail und Outlook Android nutzen Chrome Custom Tabs und sind nicht erkennbar (dort geht der Download).
 */
export function detectInApp(ua: string = navigator.userAgent): boolean {
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|Twitter|LinkedInApp|TikTok|musical_ly|GSA\/|Outlook-iOS|OutlookMobile|Teams\//i.test(ua)) return true;
  if (/Android/.test(ua) && /; wv\)/.test(ua)) return true;
  if (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) return true;
  return false;
}
