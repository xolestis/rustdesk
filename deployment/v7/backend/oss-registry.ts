import { readFileSync, statSync } from 'node:fs';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { Peer } from '../common/entities/peer.entity';
import { normalizeDeviceUuid } from '../common/utils/device-uuid.util';
import { DeviceTombstone } from '../modules/device-group/entities/device-tombstone.entity';

type Identity = { id: string; uuid: string };
type Presence = { id: string; online: boolean | null; checkedAt?: string };
type Frame = { sampledAt: string; identities: Identity[] };

let memo: { signature: string; identities: Frame } | undefined;
const parseBounded = (path: string, limit: number) => {
  const size = statSync(path).size;
  if (!size || size > limit) throw new Error('Invalid OSS frame size');
  return JSON.parse(readFileSync(path, 'utf8'));
};
const fresh = (at?: string, max = 90000) => {
  const age = Date.now() - Date.parse(at ?? '');
  return age >= -5000 && age <= max;
};

export function nativeIdentities(): Frame | null {
  const registry = process.env.SINDORA_OSS_IDENTITIES;
  if (!registry) return null;
  try {
    const stat = statSync(registry);
    const signature = [stat.ino, stat.size, stat.mtimeMs].join(':');
    if (memo?.signature !== signature) {
      const frame = parseBounded(registry, 4_000_000) as Frame;
      if (!Array.isArray(frame.identities) || frame.identities.length > 20000)
        return null;
      memo = { signature, identities: frame };
    }
    const value = memo.identities;
    return fresh(value.sampledAt, 150000) ? value : null;
  } catch {
    return null;
  }
}

export function acceptsNativePeer(id?: string, uuid?: string): boolean {
  if (!process.env.SINDORA_OSS_IDENTITIES) return true;
  if (!id || !uuid) return false;
  const canonical = normalizeDeviceUuid(uuid);
  return Boolean(nativeIdentities()?.identities.some(
    (entry) => entry.id === id && normalizeDeviceUuid(entry.uuid) === canonical,
  ));
}

export function requireNativePeer(id?: string, uuid?: string) {
  if (!acceptsNativePeer(id, uuid)) throw new ConflictException(
    'Peer identity is not in the current OSS registry',
  );
}

export function ossPeerSnapshot() {
  const checked_at = new Date().toISOString();
  const registry = nativeIdentities();
  const path = process.env.SINDORA_OSS_SNAPSHOT;
  if (!registry || !path) return null;
  try {
    const frame = parseBounded(path, 8_000_000) as { generatedAt: string; peers: Presence[] };
    if (!fresh(frame.generatedAt) || !Array.isArray(frame.peers) || frame.peers.length > 20000)
      return null;
    const index = new Map(frame.peers.map((peer) => [peer.id, peer]));
    return {
      available: true,
      checked_at: frame.generatedAt,
      peers: registry.identities.flatMap(({ id, uuid }) => {
        const sample = index.get(id);
        // Unknown/unsampled is distinct from an Offline report.
        if (typeof sample?.online !== 'boolean' || !fresh(sample.checkedAt)) return [];
        return [{ id, uuid, ip: '', online: sample.online,
          banned: false, last_registration_age_seconds: null }];
      }),
    };
  } catch {
    return null;
  }
}

@Injectable()
export class OssInventory {
  private readonly logger = new Logger(OssInventory.name);
  private running = false;
  constructor(private readonly db: DataSource) {}

  @Interval(5000)
  async sync() {
    if (this.running || !this.db.isInitialized) return;
    const snapshot = nativeIdentities();
    if (!snapshot) return;
    this.running = true;
    try {
      const peers = this.db.getRepository(Peer);
      const tombstones = this.db.getRepository(DeviceTombstone);
      const [registered, removed] = await Promise.all([
        peers.find({ select: ['uuid', 'id'] }),
        tombstones.find({ select: ['uuid', 'deviceId'] }),
      ]);
      const occupied = new Set(registered.map((peer) => peer.id));
      const blocked = new Set(removed.map((peer) => peer.deviceId));
      const keys = new Set(registered.map((peer) => peer.uuid));
      const batch: Array<Pick<Peer, 'uuid' | 'id' | 'ver' | 'modifiedAt'>> = [];
      for (const { id, uuid } of snapshot.identities) {
        const canonical = normalizeDeviceUuid(uuid);
        if (!/^[\da-f-]{36}$/i.test(canonical) || keys.has(canonical) ||
            occupied.has(id) || blocked.has(id)) continue;
        keys.add(canonical);
        batch.push({ uuid: canonical, id, ver: 0, modifiedAt: 0 });
        if (batch.length === 100) break;
      }
      if (batch.length) await peers.createQueryBuilder().insert().values(batch).orIgnore().execute();
    } catch {
      this.logger.warn('OSS registry import unavailable');
    } finally {
      this.running = false;
    }
  }
}

export function minimizedFileInfo(raw: string, path?: string, single = false): string {
  const simpleName = (value: string) => value.replaceAll('\\', '/').split('/').at(-1)?.slice(0,255) ?? '';
  try {
    const info = JSON.parse(raw);
    const files = Array.isArray(info?.files) ? info.files.slice(0,10)
      .filter((item: unknown) => Array.isArray(item) && typeof item[0] === 'string' &&
        Number.isSafeInteger(item[1]) && item[1] >= 0)
      .map(([name,size]: [string,number]) => [simpleName(name || (single ? path ?? '' : '')),size]) : [];
    return JSON.stringify({ files, num: Number.isSafeInteger(info?.num) && info.num>=0 ? info.num : files.length });
  } catch {
    return '{}';
  }
}
