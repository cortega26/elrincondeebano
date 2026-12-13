import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createEbanoServer } from '../src/server.js';
import type { ToolContext } from '../src/tools/helpers.js';
import { FakeAdmin, FakeGh } from './fakes.js';

export interface Harness {
  client: Client;
  close(): Promise<void>;
}

export interface TestRig {
  admin: FakeAdmin;
  gh: FakeGh;
  ctx: ToolContext;
}

export function makeRig(
  options: {
    allowWrites?: boolean;
    products?: ConstructorParameters<typeof FakeAdmin>[0];
    pr?: ConstructorParameters<typeof FakeGh>[0];
  } = {}
): TestRig {
  const admin = new FakeAdmin(options.products);
  const gh = new FakeGh(options.pr);
  return {
    admin,
    gh,
    ctx: {
      admin,
      gh,
      config: {
        allowWrites: options.allowWrites ?? false,
        jobWaitMs: 0,
        adminUrl: 'http://127.0.0.1:3000',
      },
    },
  };
}

export async function startHarness(ctx: ToolContext): Promise<Harness> {
  const server = createEbanoServer(ctx);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ebano-test-client', version: '0.0.0' });

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    client,
    async close(): Promise<void> {
      await client.close();
      await server.close();
    },
  };
}

export interface ToolCallResult {
  isError: boolean;
  json: Record<string, unknown>;
  text: string;
}

export async function callJson(
  client: Client,
  name: string,
  args: Record<string, unknown> = {}
): Promise<ToolCallResult> {
  const result = await client.callTool({ name, arguments: args });
  const blocks = (result.content ?? []) as Array<{ type: string; text?: string }>;
  const text = blocks.find((block) => block.type === 'text')?.text ?? '';
  return {
    isError: result.isError === true,
    json: JSON.parse(text) as Record<string, unknown>,
    text,
  };
}
