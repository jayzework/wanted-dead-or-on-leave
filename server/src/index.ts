import { config } from './config.js';
import { createApp } from './app.js';
import { prisma } from './lib/prisma.js';
import { scheduleActivityPruning } from './services/retention.js';

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`🤠 Sheriff's office open on http://localhost:${config.port}`);
});
const stopPruning = scheduleActivityPruning(prisma, config.activityRetentionDays);

async function shutdown() {
  stopPruning();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
