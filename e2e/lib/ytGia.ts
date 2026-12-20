import type { Page } from '@playwright/test'

// Runs inside the page, so it is a plain string: a serialised function would lose the bundler helpers it closes over.
const MA_YT_GIA = `
(() => {
  const TT = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  const dsPlayer = [];
  class Player {
    constructor(el, opts) {
      this.state = TT.UNSTARTED;
      this.rate = 1;
      this.base = 0;
      this.since = 0;
      this.dead = false;
      this.ev = (opts && opts.events) || {};
      this.frame = document.createElement('div');
      this.frame.setAttribute('data-yt-gia', String(dsPlayer.length));
      el.appendChild(this.frame);
      dsPlayer.push(this);
      setTimeout(() => {
        if (this.dead) return;
        this.state = TT.CUED;
        if (this.ev.onReady) this.ev.onReady();
      }, 0);
    }
    getCurrentTime() {
      return this.state === TT.PLAYING ? this.base + ((performance.now() - this.since) / 1000) * this.rate : this.base;
    }
    getPlayerState() { return this.state; }
    seekTo(giay) {
      this.base = giay;
      this.since = performance.now();
    }
    setVolume() {}
    setPlaybackRate(r) { this.rate = r; }
    getPlaybackRate() { return this.rate; }
    getDuration() { return 120; }
    doiTrangThai(tt) {
      if (this.dead || this.state === tt) return;
      this.base = this.getCurrentTime();
      this.since = performance.now();
      this.state = tt;
      setTimeout(() => {
        if (!this.dead && this.ev.onStateChange) this.ev.onStateChange({ data: tt });
      }, 0);
    }
    playVideo() { this.doiTrangThai(TT.PLAYING); }
    pauseVideo() { this.doiTrangThai(TT.PAUSED); }
    destroy() {
      this.dead = true;
      this.frame.remove();
    }
  }
  window.YT = { Player, PlayerState: TT };
  window.__ytGia = { phat: (i) => dsPlayer[i].playVideo() };
  if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();
})();
`

/** Replaces the YouTube IFrame API with an in-page fake: a CI stack has no route to youtube.com, and the real player needs real video. */
export async function caiYtGia(page: Page): Promise<void> {
  await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'application/javascript', body: MA_YT_GIA }))
}
