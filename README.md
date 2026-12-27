# Órbita

Jogo de nave em HTML, CSS e JavaScript. Abra `index.html` em um navegador para jogar sozinho. O modo cooperativo online está disponível na versão publicada no GitHub Pages.

## Como jogar

- **Mover:** setas do teclado ou `W`, `A`, `S`, `D`.
- **Atirar:** segure `Espaço` ou o botão esquerdo do mouse. Há um intervalo de 500 ms entre disparos.
- **Escudo:** colete o bônus azul para bloquear tiros inimigos por 7 segundos.
- **Tiro triplo:** colete o bônus roxo para atirar para frente e nas diagonais por 10 segundos.
- **Coração:** recupera uma vida perdida, até o máximo de três.
- **Naves inimigas:** cada uma é destruída com um tiro. Se escaparem pela borda inferior, removem vidas da defesa da borda.

Em telas sensíveis ao toque, use os botões direcionais e o botão de tiro exibidos abaixo do jogo.

## Cooperativo online

1. Abra a versão do jogo no GitHub Pages em dois navegadores ou dispositivos.
2. No primeiro, escolha **Criar sala** e compartilhe o código de seis caracteres.
3. No segundo, digite o código e escolha **Entrar na sala**.
4. O anfitrião controla a nave roxa; o convidado controla a azul. Cada piloto tem três vidas próprias.

Os dois precisam manter a página aberta e conectada. O modo usa PeerJS para ajudar os navegadores a se encontrarem; depois, controles e estado da partida são enviados diretamente entre eles. Algumas redes podem impedir a conexão direta.

## Como o multiplayer funciona

- O navegador do anfitrião executa a simulação: movimento dos inimigos, disparos, colisões, bônus e vidas.
- O convidado envia ao anfitrião as teclas que está pressionando.
- O anfitrião envia periodicamente uma cópia do estado da partida para o convidado desenhar na tela.
- Os dois jogadores compartilham a partida e a defesa da borda, mas cada nave tem suas próprias vidas.

## Arquivos

- `index.html` — estrutura e interface da página.
- `style.css` — aparência e layout.
- `game.js` — lógica do jogo, controles, desenho e multiplayer.
- `README.md` — estas instruções.
