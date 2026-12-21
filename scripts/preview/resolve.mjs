// Support the project's extensionless TypeScript imports on Node 24.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') &&
        existsSync(new URL(specifier + '.ts', context.parentURL))) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  }
});
