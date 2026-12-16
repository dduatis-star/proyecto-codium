#!/usr/bin/env bash
# setup.sh
# --------
# Script de inicialización para el proyecto my-agent.
# Ejecutar una vez tras clonar el repositorio:
#
#   chmod +x setup.sh
#   ./setup.sh
#
set -euo pipefail

AGENT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$AGENT_DIR"

echo "================================================"
echo "  Setup del proyecto my-agent (VSCodium/Cline)"
echo "================================================"
echo ""

# 1. Instalar dependencias de Node.js
echo "[1/4] Instalando dependencias de Node.js..."
if [ ! -d node_modules ]; then
  npm install
else
  echo "   node_modules ya existe, saltando npm install"
fi

# 2. Copiar .env si no existe
echo "[2/4] Configurando variables de entorno..."
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    cp .env.example .env
    echo "   .env creado desde .env.example"
    echo "   IMPORTANTE: edita .env y coloca tu OPENAI_API_KEY real"
  else
    echo "   ADVERTENCIA: no existe .env.example"
  fi
else
  echo "   .env ya existe, sin sobrescribir"
fi

# 3. Permisos restrictivos en .env (Linux/macOS)
if [ -f .env ]; then
  chmod 600 .env 2>/dev/null || true
  echo "   Permisos de .env ajustados a 600"
fi

# 4. Ejecutar agente de mantenimiento
echo "[3/4] Ejecutando agente de mantenimiento..."
node agent-maintenance.js || true

echo ""
echo "[4/4] Listo."
echo ""
echo "Siguiente paso:"
echo "  - Abre este proyecto en VSCodium / VS Code"
echo "  - Instala las extensiones sugeridas (saiya.cline, etc.)"
echo "  - Edita .env con tu API key real si aún no lo has hecho"
echo "  - Ejecuta 'npm run maintenance' cuando quieras verificar el estado"
echo ""
echo "================================================"
