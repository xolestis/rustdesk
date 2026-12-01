import { createHash } from 'node:crypto';
import { boundedText } from './io.mjs';
import { validId } from './native.mjs';

const labels = {
  hbbs_start: 'Écoute HBBS annoncée',
  hbbr_start: 'Écoute HBBR annoncée',
  peer_registered: 'Clé publique de pair enregistrée par HBBS',
  relay_requested: 'Demande de relais reçue',
  relay_paired: 'Deux connexions de relais appairées',
  relay_closed: 'Fermeture d’un flux relayé',
};

// Only release known observations. No verbatim line, client IP, UUID, key or token.
export function observations(path, service) {
  const result = [];
  const content = boundedText(path, 512_000);
  for (const line of content.split('\n').slice(-400)) {
    const timestamp = line.match(/^(\d{4}-\d{2}-\d{2}T[^\s]+)\s+(.*)$/);
    if (!timestamp) continue;
    const epoch = Date.parse(timestamp[1]);
    if (!Number.isFinite(epoch) || epoch > Date.now() + 5000) continue;
    const message = timestamp[2].replace(/^\[[^\]]+\]\s+\w+\s+\[[^\]]+\]\s+/, '');
    let kind;
    let device;
    if (service === 'hbbs') {
      const registered = message.match(/^update_pk ([A-Za-z0-9_-]{1,100})\s/);
      if (registered && validId(registered[1])) {
        kind = 'peer_registered';
        device = registered[1];
      } else if (/^Listening on (?:tcp|udp)/i.test(message)) kind = 'hbbs_start';
    } else if (/^New relay request /.test(message)) kind = 'relay_requested';
    else if (/^Relayrequest .* got paired/.test(message)) kind = 'relay_paired';
    else if (/^Relay of .* closed/.test(message)) kind = 'relay_closed';
    else if (/^Listening on (?:tcp|websocket)/i.test(message)) kind = 'hbbr_start';
    if (!kind) continue;
    const id = createHash('sha256').update(service + '\0' + line).digest('hex');
    result.push({ id, source: service, kind, at: new Date(epoch).toISOString(), label: labels[kind], ...(device ? { device } : {}) });
  }
  return result;
}
