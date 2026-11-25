/* v8 ignore start */
import { loadConfig } from './config/index.js';
import { GigPulseOrchestrator } from './orchestrator.js';

export interface BootstrapResult {
  orchestrator: GigPulseOrchestrator;
  shutdown: (signal?: string) => Promise<void>;
}
/* v8 ignore stop */

/**
 * Programmatic bootstrap function for starting the GigPulse autonomous engine.
 */
export async function main(
  configPath?: string,
  orchestratorInstance?: GigPulseOrchestrator
): Promise<BootstrapResult> {
  console.log('[GigPulse] Bootstrapping Autonomous Opportunity Discovery Engine...');
  const config = loadConfig(configPath);
  const orchestrator = orchestratorInstance ?? new GigPulseOrchestrator(config);

  let isShuttingDown = false;
  const shutdown = async (signal?: string) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    // Deregister listeners to prevent memory leaks
    process.off('SIGINT', sigintHandler);
    process.off('SIGTERM', sigtermHandler);
    process.off('unhandledRejection', rejectionHandler);
    process.off('uncaughtException', exceptionHandler);

    console.log(`[GigPulse] Received ${signal || 'shutdown signal'}, gracefully stopping...`);
    await orchestrator.stop();
    console.log('[GigPulse] Orchestrator stopped cleanly.');
  };

  const sigintHandler = () => void shutdown('SIGINT');
  const sigtermHandler = () => void shutdown('SIGTERM');

  process.on('SIGINT', sigintHandler);
  process.on('SIGTERM', sigtermHandler);

  const rejectionHandler = (reason: unknown) => {
    console.error('[GigPulse] Unhandled Rejection:', reason);
  };
  const exceptionHandler = (error: Error) => {
    console.error('[GigPulse] Uncaught Exception:', error);
    void shutdown('uncaughtException');
  };

  process.on('unhandledRejection', rejectionHandler);
  process.on('uncaughtException', exceptionHandler);

  await orchestrator.start();
  console.log('[GigPulse] Orchestrator is running and polling feeds.');

  return { orchestrator, shutdown };
}

// Auto-run when executed directly as entrypoint CLI
/* v8 ignore start */
const isDirectExecution =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.endsWith('index.js');

if (isDirectExecution && process.env.NODE_ENV !== 'test') {
  main().catch((err) => {
    console.error('[GigPulse] Fatal bootstrap error:', err);
    process.exit(1);
  });
}
/* v8 ignore stop */
