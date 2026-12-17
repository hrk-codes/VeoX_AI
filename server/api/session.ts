import {createHmac, timingSafeEqual} from 'node:crypto';
import type {FastifyReply, FastifyRequest} from 'fastify';
import {uuidPattern} from '../storage/local.ts';

const cookieName = 'veox_owner';
const uuid = new RegExp(uuidPattern);
const sign = (owner: string, secret: string) => createHmac('sha256', secret).update(owner).digest('hex');

export function legacyOwner(request:FastifyRequest,secret:string){
  const raw = request.headers.cookie?.split(';')
    .map(entry => entry.trim())
    .find(entry => entry.startsWith(cookieName + '='));
  const [owner, signature, extra] = (raw?.slice(cookieName.length + 1) ?? '').split('.');
  if (uuid.test(owner) && signature && /^[a-f0-9]{64}$/.test(signature) && extra === undefined &&
      timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(owner, secret), 'hex'))) {
    return owner;
  }
}

export type Identity={id:string;active:string;digest:string;cloud:boolean};
const authenticated=new WeakMap<FastifyRequest,Identity>();
export function identify(request:FastifyRequest,session:Identity){authenticated.set(request,session);}
export function identity(request:FastifyRequest){
  const value=authenticated.get(request);
  if(!value)throw new Error('Authentication required.');
  return value;
}
export function browserOwner(request:FastifyRequest,_reply:FastifyReply,_secret:string){
  return identity(request).active;
}
