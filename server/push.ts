import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { DATA_DIR, db } from './db';

const VAPID_FILE = path.resolve(DATA_DIR, 'vapid.json');

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedKeys: VapidKeys | null = null;

export function getVapidKeys(): VapidKeys {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY;
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv };
  } else if (fs.existsSync(VAPID_FILE)) {
    cachedKeys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')) as VapidKeys;
  } else {
    const generated = webpush.generateVAPIDKeys();
    cachedKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey };
    fs.writeFileSync(VAPID_FILE, JSON.stringify(cachedKeys, null, 2), 'utf8');
  }

  webpush.setVapidDetails('mailto:suporte@conectafe.app', cachedKeys.publicKey, cachedKeys.privateKey);
  return cachedKeys;
}

export async function dispatchWebPushToUser(
  userId: string,
  payload: { title: string; body: string; tag?: string; url?: string }
): Promise<void> {
  const keys = getVapidKeys();
  if (!keys.publicKey || !keys.privateKey) return;

  const subs = db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE userId = ?')
    .all(userId) as { id: string; endpoint: string; p256dh: string; auth: string }[];

  if (subs.length === 0) return;

  const bodyStr = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.tag || 'conectafe-notif',
    url: payload.url || '/',
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr
        );
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
        }
      }
    })
  );
}
