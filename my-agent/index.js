#!/usr/bin/env node
/**
 * index.js
 * --------
 * Punto de entrada del proyecto my-agent (referencia VSCodium / Cline / MCP).
 *
 * Este archivo expone una utilidad mínima para verificar que el entorno del
 * proyecto está correctamente configurado antes de usar Cline con MCP.
 *
 * Uso:
 *   node index.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const AGENT_DIR = path.resolve(__dirname);
const SETTINGS_PATH = path.join(AGENT_DIR, '.vscode', 'settings.json');
const MCP_PATH = path.join(AGENT_DIR, '.vscode', 'mcp.json');
const ENV_PATH = path.join(AGENT_DIR, '.env');
const ENDPOINT = 'http://localhost:20128';

function leerJson(archivo) {
  try {
    return JSON.parse(fs.readFileSync(archivo, 'utf8'));
  } catch (e) {
    return null;
  }
}

function probarEndpoint() {
  return new Promise((resolve) => {
    const req = http.get(`${ENDPOINT}/v1/models`, { timeout: 5000 }, (res) => {
      let cuerpo = '';
      res.on('data', (c) => (cuerpo += c));
      res.on('end', () => resolve(res.statusCode >= 200 && res.statusCode < 300));
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function main() {
  console.log('🔧 my-agent — verificación de entorno');
  console.log(`📁 Directorio: ${AGENT_DIR}\n`);

  let todoOk = true;

  // 1. settings.json
  const settings = leerJson(SETTINGS_PATH);
  if (settings && settings['cline.model.provider']) {
    console.log('✅ .vscode/settings.json: configurado');
  } else {
    console.log('❌ .vscode/settings.json: faltante o inválido');
    todoOk = false;
  }

  // 2. mcp.json
  const mcp = leerJson(MCP_PATH);
  if (mcp && mcp.servers && mcp.servers.filesystem) {
    console.log('✅ .vscode/mcp.json: filesystem MCP configurado');
  } else {
    console.log('❌ .vscode/mcp.json: faltante o sin servidor filesystem');
    todoOk = false;
  }

  // 3. .env
  if (fs.existsSync(ENV_PATH)) {
    console.log('✅ .env: presente');
  } else {
    console.log('⚠️  .env: ausente (copia .env.example a .env y configura tu API key)');
  }

  // 4. Endpoint local
  const endpointOk = await probarEndpoint();
  if (endpointOk) {
    console.log('✅ Endpoint local 9router: responde en localhost:20128');
  } else {
    console.log('⚠️  Endpoint local 9router: no responde (levanta el enrutador local)');
  }

  console.log('\n' + (todoOk ? '🎉 Entorno listo para Cline + MCP' : '📋 Revisa los puntos marcados antes de continuar'));
  process.exit(todoOk ? 0 : 1);
}

main().catch((err) => {
  console.error('Error inesperado:', err.message);
  process.exit(1);
});
