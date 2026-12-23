import { WorkSummaryService } from './lib/service.js';
import { openWorkSummaryStore } from './lib/store.js';
import { registerSettingsApi } from './lib/settings-api.js';
import { registerTools } from './lib/tools.js';

export const name = 'dsh-work-summary';
export const inject = ['tools', 'storage', 'llm'];

export async function apply(ctx, config = {}) {
  const store = await openWorkSummaryStore(ctx);
  try {
    const service = new WorkSummaryService({ store, ctx, config });
    const disposers = [registerSettingsApi(ctx, service), registerTools(ctx, service)];

    let disposed = false;
    const tick = () => { if (!disposed) service.tickScheduler().catch(() => {}); };
    const timer = setInterval(tick, 60_000);
    timer.unref?.();
    const bootTimer = setTimeout(tick, 1500);
    bootTimer.unref?.();

    return () => {
      disposed = true;
      clearInterval(timer);
      clearTimeout(bootTimer);
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
      store.close().catch(() => {});
    };
  } catch (error) {
    await store.close().catch(() => {});
    throw error;
  }
}
