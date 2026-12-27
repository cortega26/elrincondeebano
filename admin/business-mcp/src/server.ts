import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerCatalogTools } from './tools/catalog.js';
import type { ToolContext } from './tools/helpers.js';
import { registerPricingTools } from './tools/pricing.js';
import { registerPublicationTools } from './tools/publication.js';
import { registerSystemTools } from './tools/system.js';

export interface ServerInfo {
  name: string;
  version: string;
}

export function createEbanoServer(
  ctx: ToolContext,
  info: ServerInfo = { name: 'el-rincon-de-ebano', version: '0.1.0' }
): McpServer {
  const server = new McpServer(info, {
    instructions: [
      'Servidor MCP de El Rincón de Ébano. Es cliente del Content Manager local; no escribe JSON ni ejecuta git por su cuenta.',
      'Empieza con system_status. Las tools de escritura exigen EBANO_ALLOW_WRITES=1 en el entorno del servidor.',
      'Antes de publicar usa publish_preview. No publiques con push a main ni uses git_push_pending en main/master: crea una rama y abre un PR.',
      'Las purgas no tienen undo por API; archiva primero y usa confirm: true solo con intención explícita.',
      'Los costos, márgenes y competencia son privados: usa pricing_* (data/.pricing/ nunca se publica). pricing_map/pricing_record/pricing_unmap/pricing_settings requieren EBANO_ALLOW_WRITES=1.',
    ].join(' '),
  });

  registerSystemTools(server, ctx);
  registerCatalogTools(server, ctx);
  registerPricingTools(server, ctx);
  registerPublicationTools(server, ctx);

  return server;
}
