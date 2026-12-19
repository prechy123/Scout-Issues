import type { EnvInfo, PageInfo } from '../core/types';

type UAData = {
  brands?: { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    platformVersion?: string;
    fullVersionList?: { brand: string; version: string }[];
    model?: string;
  }>;
};

export function parseUserAgent(ua: string): { browser: EnvInfo['browser']; os: EnvInfo['os'] } {
  const m = (re: RegExp) => re.exec(ua)?.[1];
  let browser: EnvInfo['browser'] = { name: 'Unknown', version: '' };
  const edge = m(/Edg\/([\d.]+)/);
  const opera = m(/OPR\/([\d.]+)/);
  const firefox = m(/Firefox\/([\d.]+)/);
  const chrome = m(/Chrome\/([\d.]+)/);
  const safari = m(/Version\/([\d.]+).*Safari/);
  if (edge) browser = { name: 'Edge', version: edge };
  else if (opera) browser = { name: 'Opera', version: opera };
  else if (firefox) browser = { name: 'Firefox', version: firefox };
  else if (chrome) browser = { name: 'Chrome', version: chrome };
  else if (safari) browser = { name: 'Safari', version: safari };

  let os: EnvInfo['os'] = { name: 'Unknown' };
  if (/Windows NT ([\d.]+)/.test(ua)) os = { name: 'Windows', version: m(/Windows NT ([\d.]+)/) };
  else if (/Mac OS X ([\d_]+)/.test(ua)) os = { name: 'macOS', version: m(/Mac OS X ([\d_]+)/)?.replace(/_/g, '.') };
  else if (/Android ([\d.]+)/.test(ua)) os = { name: 'Android', version: m(/Android ([\d.]+)/) };
  else if (/(iPhone|iPad).*OS ([\d_]+)/.test(ua)) os = { name: 'iOS', version: /OS ([\d_]+)/.exec(ua)?.[1]?.replace(/_/g, '.') };
  else if (/CrOS/.test(ua)) os = { name: 'ChromeOS' };
  else if (/Linux/.test(ua)) os = { name: 'Linux' };
  return { browser, os };
}

export async function collectEnv(): Promise<EnvInfo> {
  const ua = navigator.userAgent;
  const parsed = parseUserAgent(ua);
  const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
  let browser = parsed.browser;
  let os = parsed.os;
  if (uaData?.getHighEntropyValues) {
    try {
      const hi = await uaData.getHighEntropyValues(['platform', 'platformVersion', 'fullVersionList', 'model']);
      const brand = hi.fullVersionList?.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) ?? hi.fullVersionList?.[0];
      if (brand) browser = { name: brand.brand.replace('Google ', ''), version: brand.version.split('.')[0] ?? '', fullVersion: brand.version };
      if (hi.platform) {
        let version = hi.platformVersion;
        // Windows 11 reports platformVersion >= 13
        if (hi.platform === 'Windows' && version) version = Number(version.split('.')[0]) >= 13 ? '11' : '10';
        os = { name: hi.platform === 'macOS' ? 'macOS' : hi.platform, version };
      }
    } catch {
      /* ignore */
    }
  }
  const touch = navigator.maxTouchPoints > 0;
  const minSide = Math.min(screen.width, screen.height);
  const deviceType: EnvInfo['deviceType'] = uaData?.mobile || /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : touch && minSide >= 600 && /iPad|Tablet/i.test(ua) ? 'tablet' : 'desktop';
  return {
    browser,
    os,
    platform: uaData?.platform ?? navigator.platform,
    userAgent: ua,
    deviceType,
    touch,
    language: navigator.language,
    languages: [...(navigator.languages ?? [])],
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    screen: {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
      colorDepth: screen.colorDepth,
    },
    devicePixelRatio: devicePixelRatio,
    cookiesEnabled: navigator.cookieEnabled,
    online: navigator.onLine,
  };
}

export function collectPage(): PageInfo {
  const de = document.documentElement;
  return {
    url: location.href,
    origin: location.origin,
    path: location.pathname + location.search + location.hash,
    title: document.title,
    viewport: { width: innerWidth, height: innerHeight },
    scroll: { x: Math.round(scrollX), y: Math.round(scrollY) },
    document: { width: de.scrollWidth, height: de.scrollHeight },
    devicePixelRatio,
    // outerWidth/innerWidth approximates browser zoom on desktop
    zoomEstimate: Math.round((outerWidth / innerWidth) * 100) / 100,
    referrer: document.referrer,
    capturedAt: new Date().toISOString(),
  };
}
