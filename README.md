# Zoo code VSCodium — Configuración de referencia del proyecto

Este repositorio contiene la configuración base de **VSCodium / VS Code** y **Cline** para el proyecto `my-agent`. Sirve como referencia única para todas las extensiones, ajustes y servidores MCP que se vayan añadiendo al proyecto.

## Estructura

```
.
├── .gitignore               # Archivos y secretos que no se suben al repositorio
├── README.md                # Este archivo
└── my-agent/                # Proyecto / agente
    ├── .env                 # Variables de entorno (secreto, no subir)
    ├── package.json
    ├── package-lock.json
    └── .vscode/
        ├── settings.json    # Ajustes de Cline (sin secretos)
        ├── extensions.json  # Extensiones recomendadas para este proyecto
        └── mcp.json         # Servidores MCP configurables para Cline
```

## Configuración de Cline (`settings.json`)

- Proveedor: `openai` (compatible con endpoint local)
- Base URL: `http://localhost:20128/v1`
- Modelo: `oc/hy4-flash-free`
- Reasoning: activado (`thinkingEffort: high`)

> **Importante:** `cline.model.apiKey` no se almacena en este archivo. Se lee desde `.env` (`OPENAI_API_KEY`) y las variables de entorno del sistema. Nunca subas claves reales al repositorio.

## Extensiones recomendadas (`extensions.json`)

VSCodium / VS Code sugerirá instalar las extensiones listadas en `.vscode/extensions.json` al abrir el workspace. Actualmente incluye:
- `saiya.cline` — Cline (agente de IA)
- `ms-vscode.vscode-node-debug` — Depurador de Node.js
- `dbaeumer.vscode-eslint` — ESLint
- `esbenp.prettier-vscode` — Prettier

Puedes añadir o quitar extensiones editando `.vscode/extensions.json`.

## Servidores MCP (`mcp.json`)

Solo se incluye el MCP **imprescindible** para evitar servidores abiertos que consuman recursos innecesarios:

- **filesystem** (`@modelcontextprotocol/server-filesystem`) — permite a Cline leer y escribir archivos **solo dentro de `/my-agent`**. Es el mínimo necesario para que el agente de código opere sobre el repositorio.

No hay otros servidores MCP activos por defecto. Si necesitas otro (GitHub, Slack, PostgreSQL, etc.), agrégalo en `.vscode/mcp.json` y ejecuta `npm run maintenance` para validar que responde.

## Primer uso

```bash
# Clonar el repositorio
git clone <URL_DEL_REPOSITORIO>
cd <repositorio>

# Copiar el ejemplo de entorno y configurar tus claves
cp my-agent/.env.example my-agent/.env   # opcional, si creas el ejemplo

# Abrir en VSCodium / VS Code
code .
# o
codium .
```

## Añadir nuevas extensiones o MCP

1. Instala la extensión o servidor MCP en tu entorno local.
2. Regístralo en `.vscode/extensions.json` o `.vscode/mcp.json`.
3. Haz commit y push para que quede como referencia del proyecto.
