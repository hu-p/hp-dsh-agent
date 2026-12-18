import { CopyLibraryService } from './lib/service.js';
import { openCopyLibraryStore } from './lib/store.js';
import { registerSettingsApi } from './lib/settings-api.js';

export const name = 'dsh-copy-library';
export const inject = ['storage'];

export async function apply(ctx) {
  const store = await openCopyLibraryStore(ctx);
  const service = new CopyLibraryService({ store });
  const disposers = [registerSettingsApi(ctx, service)];

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        // 插件卸载时忽略单个清理器的错误。
      }
    }
    store.close().catch(() => {});
  };
}
