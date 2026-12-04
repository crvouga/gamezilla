type AdWindow = Window & { adsbygoogle?: unknown[] };

let ready: Promise<boolean> | undefined;
let showing = false;

function queue(): unknown[] {
  return ((window as AdWindow).adsbygoogle ??= []);
}

export function prepareRewardedAds(publisher: string): Promise<boolean> {
  ready ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset['adClient'] = publisher;
    script.src =
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
    const timeout = window.setTimeout(() => resolve(false), 10_000);
    const done = (loaded: boolean) => {
      window.clearTimeout(timeout);
      resolve(loaded);
    };
    queue().push({ preloadAdBreaks: 'on', onReady: () => done(true) });
    script.onerror = () => done(false);
    document.head.append(script);
  });
  return ready;
}

export function showRewardedAd(name: string): Promise<boolean> {
  if (showing) return Promise.resolve(false);
  showing = true;
  return new Promise((resolve) => {
    let viewed = false;
    let active = true;
    const finish = () => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      showing = false;
      resolve(viewed);
    };
    const timeout = window.setTimeout(finish, 120_000);
    try {
      queue().push({
        type: 'reward',
        name,
        beforeReward: (show: () => void) => {
          if (active) show();
        },
        adViewed: () => {
          viewed = true;
        },
        adBreakDone: finish,
      });
    } catch {
      finish();
    }
  });
}
