#!/usr/bin/env bash
# Oficina do Uno — Servidor Multiplayer 1-Click para Termux (Android)
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

export PORT="${PORT:-3000}"

# Instala atalho 1-click no Termux:Widget se solicitado
if [ "$1" = "--install-shortcut" ]; then
  SHORTCUT_DIR="$HOME/.shortcuts"
  mkdir -p "$SHORTCUT_DIR"
  cat > "$SHORTCUT_DIR/Oficina-do-Uno.sh" <<EOF
#!/usr/bin/env bash
cd "$SCRIPT_DIR" && bash termux-start.sh
EOF
  chmod +x "$SHORTCUT_DIR/Oficina-do-Uno.sh"
  echo "Atalho criado em: $SHORTCUT_DIR/Oficina-do-Uno.sh"
  echo "Adicione o widget Termux:Widget na tela inicial para ligar com 1 toque!"
  exit 0
fi

# Instala Node.js automaticamente no Termux se ainda nao existir
if ! command -v node >/dev/null 2>&1; then
  echo "[Termux] Node.js nao encontrado. Instalando nodejs-lts..."
  if command -v pkg >/dev/null 2>&1; then
    pkg update -y && pkg install -y nodejs-lts
  else
    echo "Erro: instale o Node.js 18+ e tente novamente."
    exit 1
  fi
fi

# Instala dependencias se necessario
if [ ! -d "node_modules/express" ] || [ ! -d "node_modules/ws" ]; then
  echo "[Termux] Instalando dependencias..."
  npm install --omit=dev
fi

# Mantem o servidor acordado com a tela apagada (se disponivel)
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
  trap 'termux-wake-unlock >/dev/null 2>&1 || true' EXIT INT TERM
fi

echo ""
echo "============================================"
echo "  OFICINA DO UNO — MULTIPLAYER (TERMUX)"
echo "============================================"
echo "  Neste celular: http://127.0.0.1:${PORT}"
echo "  Dica: ligue o Wi-Fi ou Roteador para"
echo "  seus amigos entrarem pelo IP abaixo."
echo "  (Ctrl+C para encerrar)"
echo "============================================"
echo ""

exec node server.js
