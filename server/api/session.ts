import {createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import type {FastifyReply, FastifyRequest} from 'fastify';
import {uuidPattern} from '../storage/local.ts';

const cookieName = 'veox_owner';
const uuid = new RegExp(uuidPattern);
const sign = (owner: string, secret: string) => createHmac('sha256', secret).update(owner).digest('hex');

export function browserOwner(request: FastifyRequest, reply: FastifyReply, secret: string) {
  const raw = request.headers.cookie?.split(';')
    .map(entry => entry.trim())
    .find(entry => entry.startsWith(cookieName + '='));
  const [owner, signature, extra] = (raw?.slice(cookieName.length + 1) ?? '').split('.');
  if (uuid.test(owner) && signature && /^[a-f0-9]{64}$/.test(signature) && extra === undefined &&
      timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(owner, secret), 'hex'))) {
    return owner;
  }
  const id = randomUUID();
  reply.header('Set-Cookie', cookieName + '=' + id + '.' + sign(id, secret) +
    '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=2592000');
  return id;
}
