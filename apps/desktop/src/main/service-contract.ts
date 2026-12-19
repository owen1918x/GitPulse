import type { start } from '@gitpulse/server';
import { z } from 'zod';

type Service = Awaited<ReturnType<typeof start>>;
export type Job = Service['jobs']['tasks'] extends Map<string, infer T> ? T : never;
export interface RequestData {
  method: 'GET' | 'POST' | 'PUT'
  url: string
  headers: Record<string, string | undefined>
  payload?: Uint8Array
}
export interface ReplyData {
  statusCode: number
  headers: Record<string, string | number | string[] | undefined>
  rawPayload: Uint8Array
}
export interface Business {
  ready: [undefined, number]
  request: [RequestData, ReplyData]
  generate: [undefined, void]
  synchronize: [undefined, void]
  prepareUpdate: [undefined, boolean]
  shutdown: [undefined, void]
}
export interface Platform {
  directory: [string, void]
  reveal: [string, void]
  pick: [undefined, string]
  startup: [boolean, void]
  isEnabled: [undefined, boolean]
  available: [undefined, boolean]
  encrypt: [string, Uint8Array]
  decrypt: [Uint8Array, string]
}
type Calls<T> = Record<keyof T, [unknown, unknown]>;
type Call<T extends Calls<T>> = { [K in keyof T]: { id: number, op: K, input: T[K][0] } }[keyof T];
type Result<T extends Calls<T>>
  = { id: number, ok: true, output: T[keyof T][1] } | { id: number, ok: false };
export type Message = Call<Platform> | Result<Business> | { tasks: Job[] };

const bytes = z.instanceof(Uint8Array);
const header = z.string().regex(/^[^\r\n]*$/);
const empty = z.undefined();
type Checks<T extends Calls<T>> = { [K in keyof T]: [z.ZodType<T[K][0]>, z.ZodType<T[K][1]>] };
export const business: Checks<Business> = {
  ready: [empty, z.int().positive()],
  request: [z.strictObject({
    method: z.enum(['GET', 'POST', 'PUT']),
    url: z.string().regex(/^\/(?!\/)[^\r\n]*$/),
    headers: z.record(z.string(), header.optional()),
    payload: bytes.optional(),
  }), z.strictObject({
    statusCode: z.int().min(200).max(599),
    headers: z.record(z.string(), z.union([header, z.number(), z.array(header)]).optional()),
    rawPayload: bytes,
  })],
  generate: [empty, empty],
  synchronize: [empty, empty],
  prepareUpdate: [empty, z.boolean()],
  shutdown: [empty, empty],
};
export const platform: Checks<Platform> = {
  directory: [z.string().min(1), empty],
  reveal: [z.string().min(1), empty],
  pick: [empty, z.string()],
  startup: [z.boolean(), empty],
  isEnabled: [empty, z.boolean()],
  available: [empty, z.boolean()],
  encrypt: [z.string(), bytes],
  decrypt: [bytes, z.string()],
};
export const taskFrame = z.strictObject({
  tasks: z.array(z.strictObject({ id: z.string().min(1), name: z.string(), message: z.string(), paused: z.boolean() })),
});
const idSchema = z.int().positive();
const request = z.strictObject({ id: idSchema, op: z.string(), input: z.unknown() });
const reply = z.strictObject({ id: idSchema, ok: z.boolean(), output: z.unknown().optional() });

// Each end of the private utility-process channel owns its own pending calls.
// Do not forward exception messages. They may reference sensitive data.
export function channel<T extends Calls<T>, U extends Calls<U>>(
  outbound: Checks<T>,
  inbound: Checks<U>,
  send: (msg: Call<T> | Result<U>) => void,
  handlers: { [K in keyof U]: (input: U[K][0]) => U[K][1] | Promise<U[K][1]> },
) {
  let sequence = 0;
  let closed = false;
  const pending = new Map<
    number,
    { op: keyof T, resolve: (result: unknown) => void, reject: (reason: Error) => void }
  >();
  const failure = () => new Error('后台操作失败，请检查系统设置或重新启动 GitPulse');
  return {
    call<K extends keyof T>(op: K, input: T[K][0]): Promise<T[K][1]> {
      return new Promise((resolve, reject) => {
        if (closed)
          return reject(failure());
        const id = ++sequence;
        pending.set(id, { op, resolve, reject });
        try {
          send({ id, op, input } as Call<T>);
        }
        catch {
          pending.delete(id);
          reject(failure());
        }
      });
    },
    async receive(message: unknown) {
      if (closed || !message || typeof message !== 'object' || !('id' in message))
        return;
      const frameId = idSchema.safeParse(message.id);
      if (!frameId.success)
        return;
      const id = frameId.data;
      if ('ok' in message || !('op' in message)) {
        const pendingCall = pending.get(id);
        if (!pendingCall)
          return;
        pending.delete(id);
        const frame = reply.safeParse(message);
        if (frame.success && frame.data.ok) {
          const output = outbound[pendingCall.op][1].safeParse(frame.data.output);
          if (output.success)
            return pendingCall.resolve(output.data);
        }
        pendingCall.reject(failure());
        return;
      }
      try {
        const frame = request.parse(message);
        if (!Object.hasOwn(handlers, frame.op) || !Object.hasOwn(inbound, frame.op))
          throw failure();
        const op = frame.op as keyof U;
        const input = inbound[op][0].parse(frame.input);
        const output = await handlers[op](input);
        if (!closed)
          send({ id, ok: true, output });
      }
      catch {
        if (!closed)
          send({ id, ok: false });
      }
    },
    close() {
      closed = true;
      for (const { reject } of pending.values()) reject(failure());
      pending.clear();
    },
  };
}
