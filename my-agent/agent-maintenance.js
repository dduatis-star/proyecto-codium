#!/usr/bin/env node
/**
 * agent-maintenance.js
 * --------------------
 * Agente de mantenimiento para el proyecto my-agent (VSCodium / Cline / MCP).
 *
 * Valida, repara y mantiene conectada toda la configuración del proyecto:
 *   - .vscode/settings.json  (Cline)
 *   - .vscode/mcp.json       (Servidores MCP)
 *   - .vscode/extensions.json (Extensiones recomendadas)
 *   - Endpoint local 9router  (http://localhost:20128/v1)
 *
 * Uso:
 *   node agent-maintenance.js        # reporte en consola
 *   node agent-maintenance.js --json # reporte en JSON (stdout)
 *   node agent-maintenance.js --fix  # repara problemas comunes automáticamente
 *
 * Scripts npm asociados:
 *   npm run maintenance   (o npm run agent)
 *   npm run agent:fix
 *   npm run agent:json
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { execSync } = require('child_process');
const os = require('os');

// Rutas
const AGENT_DIR = path.resolve(__dirname);
const WORKSPACE_ROOT = path.dirname(AGENT_DIR); // .../Zoo code VSCodium
const VSCODE_DIR = path.join(AGENT_DIR, '.vscode');
const SETTINGS_PATH = path.join(VSCODE_DIR, 'settings.json');
const MCP_PATH = path.join(VSCODE_DIR, 'mcp.json');
const EXTENSIONS_PATH = path.join(VSCODE_DIR, 'extensions.json');
const ENV_PATH = path.join(AGENT_DIR, '.env');
const ENV_EXAMPLE_PATH = path.join(AGENT_DIR, '.env.example');

const ENDPOINT = 'http://localhost:20128';
const MODELS_URL = ENDPOINT + '/v1/models';

const FIX_MODE = process.argv.includes('--fix') || process.argv.includes('-f');
const JSON_MODE = process.argv.includes('--json') || process.argv.includes('--json-output');

const results = [];

function log(msg) {
  if (!JSON_MODE) console.log(msg);
}
function section(title) {
  if (!JSON_MODE) console.log(`\n\x1b[1m\x1b[36m== ${title} ==\x1b[0m`);
}
function ok(msg) {
  results.push({ status: 'ok', message: msg });
  if (!JSON_MODE) console.log(`\x1b[32m[OK]\x1b[0m  ${msg}`);
}
function warn(msg) {
  results.push({ status: 'warn', message: msg });
  if (!JSON_MODE) console.log(`\x1b[33m[WARN]\x1b[0m ${msg}`);
}
function error(msg) {
  results.push({ status: 'error', message: msg });
  if (!JSON_MODE) console.log(`\x1b[31m[ERR]\x1b[0m ${msg}`);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function httpGet(url, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('timeout'));
    });
  });
}

async function checkClineSettings() {
  section('Configuración de Cline (.vscode/settings.json)');

  if (!fs.existsSync(SETTINGS_PATH)) {
    error('No existe .vscode/settings.json');
    if (FIX_MODE) {
      fs.mkdirSync(VSCODE_DIR, { recursive: true });
      writeJson(SETTINGS_PATH, {
        'cline.model.provider': 'openai',
        'cline.model.baseUrl': ENDPOINT + '/v1',
        'cline.model.modelName': 'oc/hy4-flash-free',
        'cline.model.temperature': 0.7,
        'cline.model.maxTokens': 4000,
        'cline.enableReasoning': true,
        'cline.thinkingEffort': 'high',
      });
      ok('settings.json creado con valores por defecto');
    }
    return;
  }

  const settings = readJson(SETTINGS_PATH, null);
  if (settings === null) {
    error('settings.json no es un JSON válido');
    if (FIX_MODE) {
      const backup = SETTINGS_PATH + '.bak.' + Date.now();
      fs.copyFileSync(SETTINGS_PATH, backup);
      warn(`Copia de seguridad guardada en ${backup}`);
      writeJson(SETTINGS_PATH, {
        'cline.model.provider': 'openai',
        'cline.model.baseUrl': ENDPOINT + '/v1',
        'cline.model.modelName': 'oc/hy4-flash-free',
      });
      ok('settings.json reparado con valores mínimos');
    }
    return;
  }

  const required = [
    'cline.model.provider',
    'cline.model.baseUrl',
    'cline.model.modelName',
  ];
  let missing = [];
  for (const key of required) {
    if (!(key in settings)) missing.push(key);
  }

  if (missing.length > 0) {
    warn(`Faltan claves requeridas: ${missing.join(', ')}`);
    if (FIX_MODE) {
      for (const key of missing) {
        if (key === 'cline.model.provider') settings[key] = 'openai';
        if (key === 'cline.model.baseUrl') settings[key] = ENDPOINT + '/v1';
        if (key === 'cline.model.modelName') settings[key] = 'oc/hy4-flash-free';
      }
      writeJson(SETTINGS_PATH, settings);
      ok('Claves faltantes añadidas a settings.json');
    }
  } else {
    ok('Todas las claves requeridas de Cline están presentes');
  }

  // No debe contener apiKey en texto plano (secreto)
  if ('cline.model.apiKey' in settings) {
    warn('cline.model.apiKey está expuesto en settings.json (secreto)');
    if (FIX_MODE) {
      delete settings['cline.model.apiKey'];
      writeJson(SETTINGS_PATH, settings);
      ok('cline.model.apiKey eliminado de settings.json (se lee de .env)');
    }
  } else {
    ok('cline.model.apiKey no está expuesto en settings.json (correcto)');
  }

  // Coherencia baseUrl con .env
  const env = readEnv();
  if (env.OPENAI_BASE_URL && settings['cline.model.baseUrl'] !== env.OPENAI_BASE_URL) {
    warn(`baseUrl (${settings['cline.model.baseUrl']}) difiere de OPENAI_BASE_URL en .env (${env.OPENAI_BASE_URL})`);
  } else if (env.OPENAI_BASE_URL) {
    ok('baseUrl coincide con OPENAI_BASE_URL del .env');
  }

  // Coherencia modelo con .env
  if (env.MODEL_NAME && settings['cline.model.modelName'] !== env.MODEL_NAME) {
    warn(`modelName (${settings['cline.model.modelName']}) difiere de MODEL_NAME en .env (${env.MODEL_NAME})`);
  } else if (env.MODEL_NAME) {
    ok('modelName coincide con MODEL_NAME del .env');
  }
}

async function checkEndpoint() {
  section('Endpoint local 9router / OpenAI-compatible');

  try {
    const res = await httpGet(MODELS_URL);
    if (res.status >= 200 && res.status < 300) {
      let models;
      try {
        models = JSON.parse(res.body);
      } catch (e) {
        error('El endpoint responde pero el cuerpo no es JSON válido');
        return;
      }

      const modelIds = Array.isArray(models.data)
        ? models.data.map((m) => m.id)
        : [];

      const settings = readJson(SETTINGS_PATH, {});
      const modelName = settings['cline.model.modelName'] || 'oc/hy4-flash-free';

      if (modelIds.length === 0) {
        warn('El endpoint no devolvió modelos');
      } else {
        ok(`Endpoint responde. Modelos disponibles: ${modelIds.length}`);
        if (modelIds.includes(modelName)) {
          ok(`El modelo configurado '${modelName}' está disponible`);
        } else {
          warn(`El modelo '${modelName}' NO está en la lista del endpoint`);
          if (!JSON_MODE) console.log(`      Modelos cercanos: ${modelIds.slice(0, 5).join(', ')}`);
        }
      }
    } else {
      error(`El endpoint respondió con status ${res.status}`);
    }
  } catch (e) {
    error(`No se puede conectar al endpoint ${ENDPOINT} (${e.message})`);
    if (!JSON_MODE) console.log(`      Asegúrate de que el enrutador local esté escuchando en ${ENDPOINT}`);
  }
}

async function checkMcp() {
  section('Servidores MCP (.vscode/mcp.json)');

  if (!fs.existsSync(MCP_PATH)) {
    warn('No existe .vscode/mcp.json');
    if (FIX_MODE) {
      writeJson(MCP_PATH, { servers: {} });
      ok('mcp.json creado (servers vacío)');
    }
    return;
  }

  const mcp = readJson(MCP_PATH, null);
  if (mcp === null || typeof mcp !== 'object') {
    error('mcp.json no es un objeto JSON válido');
    if (FIX_MODE) {
      writeJson(MCP_PATH, { servers: {} });
      ok('mcp.json reparado (servers vacío)');
    }
    return;
  }

  const servers = mcp.servers || {};
  const serverNames = Object.keys(servers);

  if (serverNames.length === 0) {
    ok('mcp.json válido pero sin servidores registrados (esperado al inicio)');
    return;
  }

  ok(`Se encontraron ${serverNames} servidor(es) MCP configurado(s)`);

  for (const [name, cfg] of Object.entries(servers)) {
    let status = 'ok';
    let detail = '';

    // Si tiene URL HTTP, hacer un ping simple
    if (cfg && cfg.url) {
      try {
        await httpGet(cfg.url.replace(/\/$/, '') + '/', 4000);
        detail = `HTTP ${cfg.url}`;
      } catch (e) {
        status = 'warn';
        detail = `HTTP ${cfg.url} no responde (${e.message})`;
      }
    }

    // Si tiene comando (stdio), verificar que el binario exista
    if (cfg && cfg.command) {
      try {
        execSync(`which ${cfg.command} 2>/dev/null || command -v ${cfg.command} 2>/dev/null`, {
          stdio: 'ignore',
          timeout: 3000,
        });
        detail = detail ? detail + ` | cmd: ${cfg.command}` : `cmd: ${cfg.command}`;
      } catch (e) {
        status = 'warn';
        detail = detail ? detail + ` | comando '${cfg.command}' no encontrado en PATH` : `comando '${cfg.command}' no encontrado`;
      }
    }

    if (status === 'ok') ok(`MCP '${name}': ${detail || 'configurado'}`);
    else warn(`MCP '${name}': ${detail}`);
  }
}

function checkExtensions() {
  section('Extensiones recomendadas (.vscode/extensions.json)');

  if (!fs.existsSync(EXTENSIONS_PATH)) {
    warn('No existe .vscode/extensions.json');
    if (FIX_MODE) {
      writeJson(EXTENSIONS_PATH, {
        recommendations: ['saiya.cline'],
        unwantedRecommendations: [],
      });
      ok('extensions.json creado con Cline recomendado');
    }
    return;
  }

  const ext = readJson(EXTENSIONS_PATH, null);
  if (!ext || !Array.isArray(ext.recommendations)) {
    warn('extensions.json no tiene un array recommendations válido');
    if (FIX_MODE) {
      writeJson(EXTENSIONS_PATH, {
        recommendations: ['saiya.cline'],
        unwantedRecommendations: [],
      });
      ok('extensions.json reparado');
    }
    return;
  }

  const recs = ext.recommendations;
  if (recs.length === 0) {
    warn('No hay extensiones recomendadas definidas');
  } else {
    ok(`${recs.length} extensión(es) recomendada(s): ${recs.join(', ')}`);
    if (!recs.includes('saoudrizwan.claude-dev')) {
      warn('Cline (saoudrizwan.claude-dev) no está en las recomendaciones');
      if (FIX_MODE) {
        recs.push('saoudrizwan.claude-dev');
        writeJson(EXTENSIONS_PATH, ext);
        ok('saoudrizwan.claude-dev añadido a las recomendaciones');
      }
    } else {
      ok('Cline (saoudrizwan.claude-dev) está recomendado');
    }
  }

  // Verificar si las extensiones están instaladas localmente en VSCodium
  const vscodeExtDir = path.join(os.homedir(), '.vscode-oss', 'extensions');
  if (!JSON_MODE && fs.existsSync(vscodeExtDir)) {
    const installed = fs.readdirSync(vscodeExtDir);
    for (const rec of recs) {
      const [pub, name] = rec.split('.');
      const folder = installed.find((d) => d.startsWith(`${pub}.${name}`));
      if (folder) ok(`Extensión instalada localmente: ${rec}`);
      else warn(`Extensión no instalada localmente: ${rec} (VSCodium la sugerirá al abrir el workspace)`);
    }
  } else if (!JSON_MODE) {
    log('No se pudo verificar el directorio de extensiones de VSCodium (se instalarán al abrir el workspace)');
  }
}

function readEnv() {
  if (!fs.existsSync(ENV_PATH)) return {};
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
  return env;
}

function checkEnv() {
  section('Variables de entorno (.env)');

  if (!fs.existsSync(ENV_PATH)) {
    warn('No existe .env (secreto, no se sube al repositorio)');
    if (fs.existsSync(ENV_EXAMPLE_PATH)) {
      ok(`Existe .env.example para copiar: cp ${ENV_EXAMPLE_PATH} .env`);
    }
    return;
  }

  const env = readEnv();
  const required = ['OPENAI_BASE_URL', 'OPENAI_API_KEY', 'MODEL_NAME'];
  let missing = required.filter((k) => !env[k] || env[k] === 'TU_API_KEY_AQUI');

  if (missing.length > 0) {
    warn(`Faltan o son placeholders en .env: ${missing.join(', ')}`);
  } else {
    ok('.env contiene las variables requeridas');
  }

  // Advertir si el .env tiene permisos abiertos (opcional en Linux)
  try {
    const stat = fs.statSync(ENV_PATH);
    const mode = (stat.mode & 0o777).toString(8).padStart(3, '0');
    if (parseInt(mode[1], 8) > 0 || parseInt(mode[2], 8) > 0) {
      warn(`.env tiene permisos ${mode} (demasiado abierto). Se recomienda chmod 600 .env`);
    } else {
      ok(`.env tiene permisos restrictivos (${mode})`);
    }
  } catch (e) {
    // ignorar
  }
}

async function checkClineSdk() {
  section('SDK de Cline (@cline/sdk)');

  const sdkPath = path.join(AGENT_DIR, 'node_modules', '@cline', 'sdk');
  if (fs.existsSync(sdkPath)) {
    try {
      await import('@cline/sdk');
      ok('@cline/sdk está instalado e importable');
    } catch (e) {
      warn(`@cline/sdk está en node_modules pero no se puede importar: ${e.message}`);
    }
  } else {
    warn('@cline/sdk no está instalado (npm install)');
  }
}

function printReport() {
  const okCount = results.filter((r) => r.status === 'ok').length;
  const warnCount = results.filter((r) => r.status === 'warn').length;
  const errCount = results.filter((r) => r.status === 'error').length;

  if (JSON_MODE) {
    console.log(
      JSON.stringify(
        {
          summary: { ok: okCount, warn: warnCount, error: errCount },
          results,
        },
        null,
        2
      )
    );
  } else {
    section('Resumen');
    const total = okCount + warnCount + errCount;
    console.log(`Total comprobaciones: ${total}`);
    console.log(`\x1b[32mOK:\x1b[0m      ${okCount}`);
    console.log(`\x1b[33mADVERTENCIAS:\x1b[0m ${warnCount}`);
    console.log(`\x1b[31mERRORES:\x1b[0m   ${errCount}`);

    if (errCount === 0 && warnCount === 0) {
      console.log('\n\x1b[32m✅ Todo en orden. El proyecto está listo para Cline y MCP.\x1b[0m');
    } else if (errCount === 0) {
      console.log('\n\x1b[33m⚠️  Hay advertencias pero no errores críticos. Revisa los puntos marcados.\x1b[0m');
    } else {
      console.log('\n\x1b[31m❌ Hay errores críticos. Ejecuta con --fix para intentar repararlos automáticamente.\x1b[0m');
    }
  }
}

async function main() {
  log('🔧 Agente de mantenimiento — VSCodium / Cline / MCP');
  log(`📁 Proyecto: ${WORKSPACE_ROOT}`);

  await checkClineSettings();
  await checkEndpoint();
  await checkMcp();
  checkExtensions();
  checkEnv();
  await checkClineSdk();

  printReport();
}

main().catch((err) => {
  error(`Excepción no controlada: ${err.message}`);
  process.exit(1);
});
