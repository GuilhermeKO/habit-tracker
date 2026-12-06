import webpush from 'web-push';

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_SUBSCRIPTION } = process.env;

if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTION) {
  console.error('Missing VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY or PUSH_SUBSCRIPTION');
  process.exit(1);
}

const messages = [
  'How did today go? Take a few seconds to check in.',
  'Time to log your day.',
  'Quick check-in: did you stick to your habits today?',
  'Your streaks are waiting. Log today before bed.',
];

webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:habits@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const parsed = JSON.parse(PUSH_SUBSCRIPTION);
const subscriptions = Array.isArray(parsed) ? parsed : [parsed];
const payload = JSON.stringify({
  title: 'Habits',
  body: messages[Math.floor(Math.random() * messages.length)],
});

for (const subscription of subscriptions) {
  try {
    const result = await webpush.sendNotification(subscription, payload, { TTL: 60 * 60 * 12, urgency: 'high' });
    console.log(`Sent (${result.statusCode})`);
  } catch (error) {
    console.error(`Failed (${error.statusCode}): ${error.body ?? error.message}`);
    process.exitCode = 1;
  }
}
