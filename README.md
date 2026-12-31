# Oficina do Uno

Jogo de mecânica e mundo aberto 3D para Android (WebView + Three.js) com multiplayer em tempo real (salas, carona, grupo, PvP e chat).

## Multiplayer com 1 clique no Termux (Android)

1. No Termux, dentro da pasta do projeto, execute:
   ```bash
   bash termux-start.sh
   ```
   O script instala o Node.js e dependências automaticamente (se faltarem), mantém o servidor ativo (`termux-wake-lock`) e mostra o endereço local/Wi-Fi para seus amigos entrarem na mesma rede ou roteador.

2. *(Opcional)* Para criar um ícone de **1 toque** na tela inicial com o app **Termux:Widget**:
   ```bash
   bash termux-start.sh --install-shortcut
   ```

3. No jogo, toque em **Online** e use **Conectar** / **Termux Local** ou compartilhe o link exibido (funciona também via `?server=IP:3000&room=minha-sala`).
