(() => {
  // Volumes editáveis: use valores entre 0 (mudo) e 1 (volume máximo).
  const AUDIO_VOLUME = {
    backgroundMusic: 0.3,
    soundEffects: 0.8,
  };
  // Alcance máximo de cada disparo inimigo, em pixels.
  const ENEMY_SHOT_RANGE = 440;
  // Segurar Shift gasta turbo; soltar recarrega aos poucos.
  const TURBO_DRAIN_PER_SECOND = 0.42;
  const TURBO_RECHARGE_PER_SECOND = 0.18;
  const TURBO_SPEED_MULTIPLIER = 1.8;
  // Elementos da página usados pelo jogo e o contexto 2D do canvas.
  const canvas = document.querySelector("#game"),
    ctx = canvas.getContext("2d");
  const overlay = document.querySelector("#overlay"),
    startButton = document.querySelector("#start");
  const mainMenu = document.querySelector("#mainMenu"),
    stageMap = document.querySelector("#stageMap"),
    waveMap = document.querySelector("#waveMap"),
    roomMenu = document.querySelector("#roomMenu"),
    pauseMenu = document.querySelector("#pauseMenu"),
    pauseButton = document.querySelector("#pause");
  const scoreEl = document.querySelector("#score"),
    bestEl = document.querySelector("#best"),
    killsEl = document.querySelector("#kills"),
    connectionStatus = document.querySelector("#connectionStatus"),
    waveInfo = document.querySelector("#waveInfo");
  const roomStatus = document.querySelector("#roomStatus"),
    roomCodeInput = document.querySelector("#roomCode");
  const waveBanner = document.querySelector("#waveBanner");
  const backgroundMusic = document.querySelector("#backgroundMusic");
  const onlineEndMenu = document.querySelector("#onlineEndMenu");
  let w = 960,
    h = 540,
    dpr = 1,
    running = false,
    ended = false,
    paused = false,
    endReason = "lives",
    last = 0;
  // Estado geral: pontuação, tempo, surgimento dos inimigos e vidas.
  let score = 0,
    best = Number(localStorage.getItem("orbita-recorde") || 0),
    elapsed = 0,
    spawn = 0,
    shieldSpawn = 0,
    heartSpawn = 10,
    powerupSpawn = 12,
    shieldTime = 0,
    tripleShotTime = 0,
    turboFuel1 = 1,
    turboFuel2 = 1,
    turboActive1 = false,
    turboActive2 = false,
    shiftKeyHeld = false,
    rightMouseTurboHeld = false,
    wave = 1,
    bossWave = 0,
    savedWave = Math.max(
      1,
      Number(localStorage.getItem("orbita-onda-salva") || 1),
    ),
    waveBannerTime = 0,
    shownWave = 0,
    kills = 0,
    boss = null,
    shake = 0,
    lives = 3,
    lives2 = 3,
    borderLives = 3;
  // Objetos ativos na partida: naves, tiros, bônus e efeitos visuais.
  let enemies = [],
    bullets = [],
    enemyBullets = [],
    shields = [],
    hearts = [],
    powerups = [],
    particles = [],
    stars = [],
    keys = new Set(),
    pointer = null,
    fireCooldown = 0;
  let peer = null,
    roomConnection = null,
    multiplayer = false,
    isRoomHost = false,
    remoteKeys = [],
    lastSync = 0;
  // `peer` identifica este navegador no PeerJS. `roomConnection` liga os
  // dois navegadores; só o anfitrião calcula a partida. O convidado envia
  // teclas e recebe cópias do estado do jogo.
  let audio = null;
  const ship = { x: 480, y: 465, r: 15, speed: 460, tilt: 0 };
  const ship2 = { x: 660, y: 465, r: 15, speed: 460, tilt: 0 };
  let fireCooldown2 = 0;
  let masterGain = null;
  // Tenta tocar ao abrir. Se o navegador bloquear autoplay, inicia no primeiro toque/clique/tecla.
  backgroundMusic.volume = AUDIO_VOLUME.backgroundMusic;
  function startBackgroundMusic() {
    backgroundMusic
      .play()
      .then(() => {
        window.removeEventListener("pointerdown", startBackgroundMusic);
        window.removeEventListener("keydown", startBackgroundMusic);
      })
      .catch(() => {});
  }
  window.addEventListener("pointerdown", startBackgroundMusic);
  window.addEventListener("keydown", startBackgroundMusic);
  startBackgroundMusic();
  bestEl.textContent = String(best).padStart(4, "0");
  function resize() {
    // Mantém o canvas nítido em telas de diferentes tamanhos e densidades.
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    w = 960;
    h = 540;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    stars = Array.from({ length: 105 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.5 + 0.3,
      a: Math.random() * 0.7 + 0.15,
      s: Math.random() * 20 + 8,
    }));
  }
  window.addEventListener("resize", resize);
  resize();
  const rand = (a, b) => a + Math.random() * (b - a);
  // Shift muda w/a/s/d para maiúsculas; normalizar evita tecla presa ao soltá-lo.
  const normalizeKey = (key) => (key.length === 1 ? key.toLowerCase() : key);
  // Campos de texto precisam receber as teclas sem que o jogo as capture.
  const isTextEntryTarget = (target) =>
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable);
  function sound(type) {
    // Cria efeitos simples com Web Audio, sem precisar de arquivos externos.
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      masterGain ||= audio.createGain();
      masterGain.connect(audio.destination);
      masterGain.gain.value = AUDIO_VOLUME.soundEffects;
      if (audio.state === "suspended") audio.resume();
      const now = audio.currentTime,
        osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.connect(gain);
      gain.connect(masterGain);
      if (type === "shoot") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(760, now);
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.09);
        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.11);
      } else if (type === "hit") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.32);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.35);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(1250, now + 0.16);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      }
    } catch (_) {}
  }
  function reset() {
    // Reinicia todos os dados da rodada sem apagar o recorde salvo.
    score = 0;
    elapsed = 0;
    spawn = 0.8;
    shieldSpawn = 4;
    heartSpawn = 10;
    powerupSpawn = 12;
    shieldTime = 0;
    tripleShotTime = 0;
    turboFuel1 = 1;
    turboFuel2 = 1;
    turboActive1 = false;
    turboActive2 = false;
    wave = 1;
    bossWave = 0;
    kills = 0;
    boss = null;
    lives = 3;
    lives2 = 3;
    borderLives = 3;
    enemies = [];
    bullets = [];
    enemyBullets = [];
    shields = [];
    hearts = [];
    powerups = [];
    particles = [];
    fireCooldown = 0;
    ship.x = w / 2;
    ship.y = h - 75;
    ship.tilt = 0;
    ship2.x = w * 0.68;
    ship2.y = h - 75;
    ship2.tilt = 0;
    fireCooldown2 = 0;
    scoreEl.textContent = "0000";
    killsEl.textContent = "0";
    waveInfo.textContent = "Onda 1 · 0 abates";
  }
  function begin(startWave = 1) {
    reset();
    wave = startWave;
    bossWave = startWave - 1;
    elapsed = (startWave - 1) * 15;
    waveBannerTime = 2.8;
    waveInfo.textContent = `Onda ${wave} · ${kills} abates`;
    announceWave(wave);
    running = true;
    ended = false;
    paused = false;
    endReason = "lives";
    overlay.classList.add("hidden");
    overlay.classList.remove("map-open");
    onlineEndMenu.classList.add("hidden");
    mainMenu.classList.add("hidden");
    stageMap.classList.add("hidden");
    document.querySelector("#stats").classList.remove("hidden");
    document.querySelector("#controlGuide").classList.remove("hidden");
    document.querySelector("#mobileControls").classList.remove("hidden");
    waveInfo.hidden = false;
    pauseButton.classList.toggle("visible", !multiplayer);
    document.querySelector("#exitGame").hidden = multiplayer;
    document.querySelector("#leaveRoom").hidden = !multiplayer;
    pauseButton.textContent = "Pausar";
    last = performance.now();
    requestAnimationFrame(loop);
  }
  // Monta o caminho de ondas. Só ondas já alcançadas podem ser escolhidas.
  function showWaveMap(preserveSummary = false) {
    mainMenu.classList.add("hidden");
    roomMenu.classList.add("hidden");
    stageMap.classList.remove("hidden");
    overlay.classList.add("map-open");
    overlay.classList.remove("hidden");
    if (!preserveSummary) {
      document.querySelector("#eyebrow").textContent = "Selecione uma fase";
      document.querySelector("#title").textContent = "Mapa de ondas";
      document.querySelector("#message").textContent =
        `Ondas alcançadas: ${savedWave}. Escolha uma para começar.`;
    }
    waveMap.replaceChildren();
    const nodesPerRow = 7;
    const waveCount = Math.max(nodesPerRow * 2, savedWave + 4);
    const total = Math.ceil(waveCount / nodesPerRow) * nodesPerRow;
    const rows = total / nodesPerRow;
    for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
      const row = document.createElement("div");
      row.className = `wave-row${rowIndex % 2 ? " reverse" : ""}`;
      const firstWave = rowIndex * nodesPerRow + 1;
      const lastWave = firstWave + nodesPerRow - 1;
      for (let number = firstWave; number <= lastWave; number++) {
        const node = document.createElement("button");
        const unlocked = number <= savedWave;
        node.className = `wave-node${unlocked ? " unlocked" : " locked"}${number === savedWave ? " selected" : ""}`;
        node.textContent = String(number);
        node.setAttribute(
          "aria-label",
          `Onda ${number}${unlocked ? " disponível" : " bloqueada"}`,
        );
        node.disabled = !unlocked;
        if (unlocked) node.addEventListener("click", () => begin(number));
        row.append(node);
        if (number < lastWave) {
          const trace = document.createElement("span");
          trace.className = `wave-trace${number < savedWave ? " unlocked" : ""}`;
          trace.setAttribute("aria-hidden", "true");
          row.append(trace);
        }
      }
      waveMap.append(row);
      if (rowIndex < rows - 1) {
        const turn = document.createElement("span");
        turn.className = `wave-turn ${rowIndex % 2 ? "left" : "right"}${lastWave <= savedWave ? " unlocked" : ""}`;
        turn.setAttribute("aria-hidden", "true");
        waveMap.append(turn);
      }
    }
    waveMap.querySelector(".selected")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }
  function announceWave(number) {
    shownWave = number;
    // O aviso é opcional para tolerar HTML antigo ainda guardado no cache.
    if (!waveBanner) return;
    waveBanner.textContent =
      number % 3 === 0 ? `ONDA ${number} · CHEFE` : `ONDA ${number}`;
    waveBanner.classList.remove("show");
    void waveBanner.offsetWidth;
    waveBanner.classList.add("show");
  }
  // Pausar só existe no solo; no cooperativo ambos precisam seguir a mesma simulação.
  function togglePause() {
    if (multiplayer || ended) return;
    if (running) {
      running = false;
      paused = true;
      mainMenu.classList.add("hidden");
      roomMenu.classList.add("hidden");
      pauseMenu.classList.remove("hidden");
      overlay.classList.remove("hidden");
      pauseButton.textContent = "Continuar";
    } else if (paused) {
      paused = false;
      running = true;
      overlay.classList.add("hidden");
      pauseButton.textContent = "Pausar";
      last = performance.now();
      requestAnimationFrame(loop);
    }
  }
  // O anfitrião envia uma fotografia da partida a cada 80 ms. Ela contém
  // posições, vidas, tiros, inimigos e bônus para o convidado desenhar igual.
  function sendRoomState(now) {
    if (
      !multiplayer ||
      !isRoomHost ||
      !roomConnection ||
      !roomConnection.open ||
      now - lastSync < 80
    )
      return;
    lastSync = now;
    roomConnection.send({
      type: "state",
      multiplayer: true,
      running,
      ended,
      score,
      elapsed,
      lives,
      lives2,
      borderLives,
      kills,
      wave,
      bossWave,
      savedWave,
      waveBannerTime,
      boss,
      endReason,
      shieldTime,
      turboFuel1,
      turboFuel2,
      turboActive1,
      turboActive2,
      tripleShotTime,
      ship,
      ship2,
      enemies,
      bullets,
      enemyBullets,
      shields,
      hearts,
      powerups,
      particles,
      shake,
    });
  }
  // O convidado aplica a fotografia recebida; ele não simula inimigos por
  // conta própria, evitando que cada navegador tenha uma partida diferente.
  function receiveRoomState(state) {
    if (state.wave && state.wave !== shownWave) announceWave(state.wave);
    multiplayer = state.multiplayer !== false;
    running = state.running;
    ended = state.ended;
    score = state.score;
    elapsed = state.elapsed;
    lives = state.lives;
    lives2 = state.lives2 ?? 3;
    borderLives = state.borderLives;
    kills = state.kills || 0;
    wave = state.wave || 1;
    bossWave = state.bossWave || 0;
    savedWave = state.savedWave || savedWave;
    waveBannerTime = state.waveBannerTime || 0;
    boss = state.boss || null;
    shieldTime = state.shieldTime;
    turboFuel1 = state.turboFuel1 ?? 1;
    turboFuel2 = state.turboFuel2 ?? 1;
    turboActive1 = state.turboActive1 || false;
    turboActive2 = state.turboActive2 || false;
    tripleShotTime = state.tripleShotTime;
    Object.assign(ship, state.ship);
    if (state.ship2) Object.assign(ship2, state.ship2);
    enemies = state.enemies;
    bullets = state.bullets;
    enemyBullets = state.enemyBullets;
    shields = state.shields;
    hearts = state.hearts;
    powerups = state.powerups;
    particles = state.particles;
    shake = state.shake;
    scoreEl.textContent = String(Math.floor(score)).padStart(4, "0");
    killsEl.textContent = String(kills);
    waveInfo.textContent = `Onda ${wave} · ${kills} abates`;
    if (running) {
      overlay.classList.add("hidden");
      document.querySelector("#stats").classList.remove("hidden");
      document.querySelector("#controlGuide").classList.remove("hidden");
      document.querySelector("#mobileControls").classList.remove("hidden");
      waveInfo.hidden = false;
    } else if (ended && !overlay.classList.contains("hidden")) return;
    else if (ended) finish(state.endReason || "lives");
    draw();
  }
  // O convidado transmite somente as teclas pressionadas. A simulação e as
  // colisões continuam sendo calculadas no navegador do anfitrião.
  function sendRoomInput() {
    if (multiplayer && !isRoomHost && roomConnection?.open) {
      roomConnection.send({ type: "input", keys: [...keys] });
    }
  }
  function syncTurboInput() {
    if (shiftKeyHeld || rightMouseTurboHeld) keys.add("Shift");
    else keys.delete("Shift");
    sendRoomInput();
  }
  // Encerra o Peer e o canal antes de abrir outro lobby/sala nesta página.
  function closeOnlineRoom() {
    const oldConnection = roomConnection;
    const oldPeer = peer;
    roomConnection = null;
    peer = null;
    multiplayer = false;
    isRoomHost = false;
    remoteKeys = [];
    keys.clear();
    shiftKeyHeld = false;
    rightMouseTurboHeld = false;
    oldConnection?.close();
    oldPeer?.destroy();
  }
  function showRoomLobby(status = "") {
    running = false;
    ended = false;
    paused = false;
    closeOnlineRoom();
    connectionStatus.textContent = "";
    roomStatus.textContent = status;
    roomCodeInput.value = "";
    mainMenu.classList.add("hidden");
    stageMap.classList.add("hidden");
    roomMenu.classList.remove("hidden");
    pauseMenu.classList.add("hidden");
    onlineEndMenu.classList.add("hidden");
    overlay.classList.remove("map-open");
    overlay.classList.remove("hidden");
    pauseButton.classList.remove("visible");
    document.querySelector("#leaveRoom").hidden = true;
    document.querySelector("#stats").classList.add("hidden");
    document.querySelector("#controlGuide").classList.add("hidden");
    document.querySelector("#mobileControls").classList.add("hidden");
    waveInfo.hidden = true;
    document.querySelector("#eyebrow").textContent = "Cooperativo online";
    document.querySelector("#title").textContent = "Crie ou entre em uma sala";
    document.querySelector("#message").textContent =
      "Crie uma sala nova ou digite o código de outra sala.";
    draw();
  }
  // Liga o canal de dados WebRTC. PeerJS usa seu serviço para apresentar
  // os navegadores; depois disso, as mensagens do jogo vão diretamente entre eles.
  function setRoomConnection(connection, hostSide) {
    roomConnection = connection;
    connection.on("open", () => {
      roomStatus.textContent = hostSide
        ? "Jogador 2 conectado! Partida iniciando…"
        : "Você entrou como Jogador 2 (nave azul). Aguardando o anfitrião…";
      connectionStatus.textContent = hostSide
        ? "Cooperativo · anfitrião"
        : "Cooperativo · Jogador 2";
      document.querySelector("#leaveRoom").hidden = false;
      if (hostSide) begin();
    });
    connection.on("data", (message) => {
      if (roomConnection !== connection) return;
      if (hostSide && message?.type === "input")
        remoteKeys = message.keys || [];
      if (hostSide && message?.type === "rematch" && ended) begin();
      if (!hostSide && message?.type === "state") receiveRoomState(message);
    });
    connection.on("close", () => {
      if (roomConnection !== connection) return;
      connectionStatus.textContent = "Conexão encerrada";
      showRoomLobby("A conexão caiu. Crie outra sala ou entre em uma sala diferente.");
    });
  }
  // Criar sala: o código vira o identificador PeerJS do anfitrião.
  // Quem conhece o código pode pedir conexão; só aceitamos um convidado.
  document.querySelector("#createRoom").addEventListener("click", () => {
    if (!window.Peer) {
      roomStatus.textContent =
        "Não foi possível carregar a conexão online. Recarregue a página.";
      return;
    }
    const code = Math.random()
      .toString(36)
      .slice(2, 8)
      .padEnd(6, "0")
      .toUpperCase();
    peer = new Peer(`orbita-${code.toLowerCase()}`);
    multiplayer = true;
    isRoomHost = true;
    roomStatus.textContent = `Sala ${code} criada. Compartilhe o código e aguarde o outro jogador.`;
    document.querySelector("#leaveRoom").hidden = false;
    roomCodeInput.value = code;
    peer.on("connection", (connection) => {
      if (roomConnection) {
        connection.close();
        return;
      }
      setRoomConnection(connection, true);
    });
    peer.on("error", () => {
      roomStatus.textContent =
        "Não foi possível criar a sala. Tente outro código.";
    });
  });
  // Entrar: o convidado abre seu PeerJS e conecta ao identificador formado
  // pelo prefixo fixo `orbita-` mais o código informado na tela.
  document.querySelector("#joinRoom").addEventListener("click", () => {
    if (!window.Peer) {
      roomStatus.textContent =
        "Não foi possível carregar a conexão online. Recarregue a página.";
      return;
    }
    const code = roomCodeInput.value.trim().toLowerCase();
    if (!/^[a-z0-9]{6}$/.test(code)) {
      roomStatus.textContent = "Digite o código de seis caracteres.";
      return;
    }
    peer = new Peer();
    multiplayer = true;
    isRoomHost = false;
    roomStatus.textContent = "Conectando à sala…";
    document.querySelector("#leaveRoom").hidden = false;
    peer.on("open", () =>
      setRoomConnection(
        peer.connect(`orbita-${code}`, { reliable: true }),
        false,
      ),
    );
    peer.on("error", () => {
      roomStatus.textContent = "Sala não encontrada ou conexão indisponível.";
    });
  });
  document.querySelector("#openMultiplayer").addEventListener("click", () => {
    mainMenu.classList.add("hidden");
    roomMenu.classList.remove("hidden");
  });
  document.querySelector("#backMenu").addEventListener("click", () => {
    running = false;
    ended = false;
    closeOnlineRoom();
    roomStatus.textContent = "";
    document.querySelector("#leaveRoom").hidden = true;
    roomMenu.classList.add("hidden");
    mainMenu.classList.remove("hidden");
    document.querySelector("#eyebrow").textContent = "Missão pronta";
    document.querySelector("#title").textContent = "Escolha seu modo de jogo";
    document.querySelector("#message").textContent =
      "Pilote sua nave, derrote a esquadrilha inimiga e sobreviva pelo maior tempo possível.";
    document.querySelector("#controlGuide").classList.add("hidden");
    document.querySelector("#mobileControls").classList.add("hidden");
  });
  startButton.addEventListener("click", () => {
    closeOnlineRoom();
    showWaveMap();
  });
  document.querySelector("#backToModes").addEventListener("click", () => {
    stageMap.classList.add("hidden");
    overlay.classList.remove("map-open");
    mainMenu.classList.remove("hidden");
    startButton.textContent = "Singleplayer";
    document.querySelector("#eyebrow").textContent = "Missão pronta";
    document.querySelector("#title").textContent = "Escolha seu modo de jogo";
    document.querySelector("#message").textContent =
      "Pilote sua nave, derrote a esquadrilha inimiga e sobreviva pelo maior tempo possível.";
  });
  document.querySelector("#resume").addEventListener("click", togglePause);
  document.querySelector("#pause").addEventListener("click", togglePause);
  document.querySelector("#restart").addEventListener("click", () => {
    multiplayer = false;
    pauseMenu.classList.add("hidden");
    mainMenu.classList.remove("hidden");
    begin();
  });
  document.querySelector("#rematch").addEventListener("click", () => {
    if (!multiplayer || !roomConnection?.open || !ended) return;
    if (isRoomHost) begin();
    else roomConnection.send({ type: "rematch" });
  });
  document.querySelector("#exitGame").addEventListener("click", () => {
    running = false;
    paused = false;
    ended = false;
    multiplayer = false;
    pauseButton.classList.remove("visible");
    document.querySelector("#exitGame").hidden = true;
    pauseMenu.classList.add("hidden");
    onlineEndMenu.classList.add("hidden");
    roomMenu.classList.add("hidden");
    mainMenu.classList.remove("hidden");
    startButton.textContent = "Singleplayer";
    document.querySelector("#eyebrow").textContent = "Missão pronta";
    document.querySelector("#title").textContent = "Escolha seu modo de jogo";
    document.querySelector("#stats").classList.add("hidden");
    document.querySelector("#controlGuide").classList.add("hidden");
    document.querySelector("#mobileControls").classList.add("hidden");
    waveInfo.hidden = true;
    overlay.classList.remove("hidden");
  });
  function finish(reason = "lives") {
    // Mostra um motivo diferente caso as vidas acabem ou uma nave escape.
    running = false;
    ended = true;
    endReason = reason;
    paused = false;
    savedWave = Math.max(savedWave, wave);
    localStorage.setItem("orbita-onda-salva", String(savedWave));
    pauseButton.classList.remove("visible");
    sound("hit");
    shake = 12;
    burst(ship.x, ship.y, "#9c91ff", 24);
    if (Math.floor(score) > best) {
      best = Math.floor(score);
      localStorage.setItem("orbita-recorde", best);
      bestEl.textContent = String(best).padStart(4, "0");
    }
    document.querySelector("#eyebrow").textContent = "Fim de missão";
    document.querySelector("#title").textContent =
      reason === "breach"
        ? "A defesa da borda caiu!"
        : multiplayer
          ? "As naves foram destruídas!"
          : "Sua nave foi destruída!";
    document.querySelector("#message").textContent =
      reason === "breach"
        ? `A defesa da borda caiu. Pontos: ${Math.floor(score)} · abates: ${kills} · onda: ${wave} · tempo: ${elapsed.toFixed(1)} s.`
        : `Pontos: ${Math.floor(score)} · abates: ${kills} · onda: ${wave} · tempo: ${elapsed.toFixed(1)} s.`;
    if (!multiplayer) {
      mainMenu.classList.add("hidden");
      showWaveMap(true);
      onlineEndMenu.classList.add("hidden");
    } else {
      onlineEndMenu.classList.remove("hidden");
    }
    overlay.classList.remove("hidden");
    draw();
  }
  function burst(x, y, color, n) {
    // Gera partículas de explosão na posição recebida.
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        s = rand(45, 210);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: rand(1.5, 4),
        life: rand(0.3, 0.8),
        max: 0.8,
        color,
      });
    }
  }
  function enemy() {
    // Cria uma nave inimiga com velocidade, movimento lateral e tempo de tiro.
    enemies.push({
      x: rand(45, w - 45),
      y: -30,
      r: 19,
      vy: rand(35, 58) + Math.min(40, elapsed * 0.45),
      phase: rand(0, Math.PI * 2),
      drift: rand(20, 45),
      fireTimer: rand(1.4, 2.2),
    });
  }
  function update(dt) {
    // Atualiza a simulação. dt é o tempo desde o quadro anterior, em segundos.
    elapsed += dt;
    score += dt * 10;
    const nextWave = 1 + Math.floor(elapsed / 15);
    if (nextWave !== wave) {
      wave = nextWave;
      waveBannerTime = 2.8;
      announceWave(wave);
      if (wave > savedWave) {
        savedWave = wave;
        localStorage.setItem("orbita-onda-salva", String(savedWave));
      }
    }
    waveBannerTime = Math.max(0, waveBannerTime - dt);
    if (wave % 3 === 0 && bossWave !== wave) {
      bossWave = wave;
      boss = {
        x: w / 2,
        y: 88,
        r: 42,
        hp: 14 + wave,
        maxHp: 14 + wave,
        phase: 0,
        fireTimer: 1,
      };
    }
    if (boss) {
      boss.phase += dt;
      boss.x = w / 2 + Math.sin(boss.phase) * w * 0.3;
      boss.fireTimer -= dt;
      if (boss.fireTimer <= 0) {
        // O chefe só mira em pilotos que estão à frente dele na tela.
        const targets = [];
        if (lives > 0 && ship.y > boss.y) targets.push(ship);
        if (multiplayer && lives2 > 0 && ship2.y > boss.y) targets.push(ship2);
        for (const target of targets) {
          const dx = target.x - boss.x,
            dy = target.y - boss.y,
            len = Math.hypot(dx, dy) || 1;
          enemyBullets.push({
            x: boss.x,
            y: boss.y + 25,
            vx: (dx / len) * 210,
            vy: (dy / len) * 210,
            r: 6,
            range: ENEMY_SHOT_RANGE,
            traveled: 0,
          });
        }
        boss.fireTimer = 2.2;
      }
    }
    // Cada piloto gasta o próprio turbo enquanto segura Shift e recarrega ao soltar.
    const p1ShiftHeld = keys.has("Shift");
    const p2ShiftHeld = multiplayer && remoteKeys.includes("Shift");
    turboActive1 = lives > 0 && p1ShiftHeld && turboFuel1 > 0;
    turboActive2 = multiplayer && lives2 > 0 && p2ShiftHeld && turboFuel2 > 0;
    turboFuel1 = p1ShiftHeld
      ? Math.max(0, turboFuel1 - dt * TURBO_DRAIN_PER_SECOND)
      : Math.min(1, turboFuel1 + dt * TURBO_RECHARGE_PER_SECOND);
    turboFuel2 = p2ShiftHeld
      ? Math.max(0, turboFuel2 - dt * TURBO_DRAIN_PER_SECOND)
      : Math.min(1, turboFuel2 + dt * TURBO_RECHARGE_PER_SECOND);
    killsEl.textContent = String(kills);
    waveInfo.textContent = `Onda ${wave}${boss ? " · CHEFE" : ""} · ${kills} abates`;
    scoreEl.textContent = String(Math.floor(score)).padStart(4, "0");
    // A dificuldade aumenta gradualmente e eleva a quantidade de inimigos.
    // Multiplayer tem mais inimigos. P1 usa as teclas locais; P2 usa as
    // teclas recebidas do convidado. Cada piloto move e dispara sua nave.
    const difficulty = Math.min(1, elapsed / 65),
      maxEnemies = Math.min(
        8,
        2 +
          Math.floor(elapsed / 25) +
          (multiplayer ? 1 : 0) +
          Math.min(2, Math.floor(kills / 12)),
      );
    const p1x =
      (keys.has("ArrowLeft") || keys.has("a") || keys.has("A") ? -1 : 0) +
      (keys.has("ArrowRight") || keys.has("d") || keys.has("D") ? 1 : 0);
    const p1y =
      (keys.has("ArrowUp") || keys.has("w") || keys.has("W") ? -1 : 0) +
      (keys.has("ArrowDown") || keys.has("s") || keys.has("S") ? 1 : 0);
    const p2x =
      (remoteKeys.includes("ArrowLeft") ||
      remoteKeys.includes("a") ||
      remoteKeys.includes("A")
        ? -1
        : 0) +
      (remoteKeys.includes("ArrowRight") ||
      remoteKeys.includes("d") ||
      remoteKeys.includes("D")
        ? 1
        : 0);
    const p2y =
      (remoteKeys.includes("ArrowUp") ||
      remoteKeys.includes("w") ||
      remoteKeys.includes("W")
        ? -1
        : 0) +
      (remoteKeys.includes("ArrowDown") ||
      remoteKeys.includes("s") ||
      remoteKeys.includes("S")
        ? 1
        : 0);
    if (lives > 0) {
      const dir = p1x;
      ship.x = Math.max(
        25,
        Math.min(
          w - 25,
          ship.x +
            dir * ship.speed * dt * (turboActive1 ? TURBO_SPEED_MULTIPLIER : 1),
        ),
      );
      ship.y = Math.max(
        55,
        Math.min(
          h - 35,
          ship.y +
            p1y * ship.speed * dt * (turboActive1 ? TURBO_SPEED_MULTIPLIER : 1),
        ),
      );
      ship.tilt += (dir * 0.35 - ship.tilt) * Math.min(1, dt * 9);
    }
    if (multiplayer && lives2 > 0) {
      ship2.x = Math.max(
        25,
        Math.min(
          w - 25,
          ship2.x +
            p2x *
              ship2.speed *
              dt *
              (turboActive2 ? TURBO_SPEED_MULTIPLIER : 1),
        ),
      );
      ship2.y = Math.max(
        55,
        Math.min(
          h - 35,
          ship2.y +
            p2y *
              ship2.speed *
              dt *
              (turboActive2 ? TURBO_SPEED_MULTIPLIER : 1),
        ),
      );
      ship2.tilt += (p2x * 0.35 - ship2.tilt) * Math.min(1, dt * 9);
    }
    fireCooldown -= dt;
    shieldTime = Math.max(0, shieldTime - dt);
    tripleShotTime = Math.max(0, tripleShotTime - dt);
    // Segurar Espaço dispara repetidamente, respeitando o intervalo mínimo.
    if (
      lives > 0 &&
      (keys.has(" ") || keys.has("Spacebar")) &&
      fireCooldown <= 0
    ) {
      const shots =
        tripleShotTime > 0
          ? [
              { vx: 0, vy: -560 },
              { vx: -250, vy: -500 },
              { vx: 250, vy: -500 },
            ]
          : [{ vx: 0, vy: -560 }];
      for (const shot of shots)
        bullets.push({ x: ship.x, y: ship.y - 22, ...shot });
      fireCooldown = 0.5;
      sound("shoot");
    }
    fireCooldown2 -= dt;
    if (
      multiplayer &&
      lives2 > 0 &&
      remoteKeys.includes(" ") &&
      fireCooldown2 <= 0
    ) {
      const shots =
        tripleShotTime > 0
          ? [
              { vx: 0, vy: -560 },
              { vx: -250, vy: -500 },
              { vx: 250, vy: -500 },
            ]
          : [{ vx: 0, vy: -560 }];
      for (const shot of shots)
        bullets.push({ x: ship2.x, y: ship2.y - 22, owner: 2, ...shot });
      fireCooldown2 = 0.5;
      sound("shoot");
    }
    spawn -= dt;
    if (spawn <= 0) {
      if (enemies.length < maxEnemies) enemy();
      spawn =
        Math.max(0.55, 2.5 - difficulty * 1.75) *
        (multiplayer ? 0.9 : 1) *
        rand(0.9, 1.12);
    }
    shieldSpawn -= dt;
    if (shieldSpawn <= 0) {
      // O bônus cai pela tela; ao tocar nele, o escudo dura sete segundos.
      shields.push({
        x: rand(45, w - 45),
        y: -20,
        r: 9,
        vy: 85 + Math.min(20, elapsed * 0.3),
        phase: rand(0, 6),
      });
      shieldSpawn = rand(9, 13);
    }
    // Só cria corações quando o jogador perdeu pelo menos uma vida.
    if ((lives > 0 && lives < 3) || (multiplayer && lives2 > 0 && lives2 < 3)) {
      heartSpawn -= dt;
      if (heartSpawn <= 0) {
        hearts.push({
          x: rand(45, w - 45),
          y: -18,
          r: 12,
          vy: 85,
          phase: rand(0, 6),
        });
        heartSpawn = rand(12, 17);
      }
    }
    powerupSpawn -= dt;
    if (powerupSpawn <= 0) {
      powerups.push({
        x: rand(45, w - 45),
        y: -18,
        r: 12,
        vy: 82,
        phase: rand(0, 6),
      });
      powerupSpawn = rand(15, 21);
    }
    for (const e of enemies) {
      // Inimigos deslizam, miram no jogador e atiram em intervalos próprios.
      e.phase += dt;
      e.x += Math.sin(e.phase * 1.35) * e.drift * dt;
      e.y += e.vy * dt;
      e.x = Math.max(e.r + 4, Math.min(w - e.r - 4, e.x));
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        // Naves normais não atiram se todos os pilotos estiverem atrás delas.
        const targets = [];
        if (lives > 0 && ship.y > e.y) targets.push(ship);
        if (multiplayer && lives2 > 0 && ship2.y > e.y) targets.push(ship2);
        if (targets.length) {
          const target = targets.reduce((nearest, candidate) =>
            Math.hypot(candidate.x - e.x, candidate.y - e.y) <
            Math.hypot(nearest.x - e.x, nearest.y - e.y)
              ? candidate
              : nearest,
          );
          const dx = target.x - e.x,
            dy = target.y - e.y;
          const len = Math.hypot(dx, dy) || 1;
          const speed = 165 + Math.min(80, elapsed * 0.7);
          enemyBullets.push({
            x: e.x,
            y: e.y + e.r * 0.6,
            vx: (dx / len) * speed,
            vy: (dy / len) * speed,
            r: 5,
            range: ENEMY_SHOT_RANGE,
            traveled: 0,
          });
        }
        e.fireTimer = rand(2, 2.8) / (1 + difficulty * 0.16);
      }
      if (e.y > h) {
        // Cada nave que escapa consome uma vida da defesa da borda.
        e.escaped = true;
        borderLives -= 1;
        shake = 7;
        sound("hit");
        if (borderLives <= 0) {
          finish("breach");
          return;
        }
      }
    }
    enemies = enemies.filter((e) => !e.escaped);
    for (const b of bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    for (const b of bullets) {
      // Um tiro do jogador elimina a primeira nave inimiga que atingir.
      if (boss && Math.hypot(boss.x - b.x, boss.y - b.y) < boss.r + 4) {
        b.gone = true;
        boss.hp -= 1;
        if (boss.hp <= 0) {
          burst(boss.x, boss.y, "#ff8d9d", 36);
          boss = null;
          kills += 1;
          score += 500;
        }
        continue;
      }
      const hit = enemies.findIndex(
        (e) => Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4,
      );
      if (hit !== -1) {
        const e = enemies[hit];
        burst(e.x, e.y, "#ff8d9d", 18);
        enemies.splice(hit, 1);
        b.gone = true;
        score += 50;
        kills += 1;
        sound("hit");
      }
    }
    bullets = bullets.filter((b) => !b.gone && b.y > -20);
    enemies = enemies.filter((e) => e.y < h + e.r + 10);
    for (const b of enemyBullets) {
      // O escudo absorve tiros; sem escudo, cada acerto remove uma vida.
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.traveled = (b.traveled || 0) + Math.hypot(b.vx, b.vy) * dt;
      const hitP1 =
        lives > 0 &&
        !turboActive1 &&
        Math.hypot(b.x - ship.x, b.y - ship.y) <
          (shieldTime > 0 ? 34 : ship.r + b.r);
      const hitP2 =
        multiplayer &&
        lives2 > 0 &&
        !turboActive2 &&
        Math.hypot(b.x - ship2.x, b.y - ship2.y) <
          (shieldTime > 0 ? 34 : ship2.r + b.r);
      if (!b.gone && (hitP1 || hitP2)) {
        b.gone = true;
        if (shieldTime > 0) {
          burst(b.x, b.y, "#63f2d9", 8);
          sound("shield");
        } else {
          const hitShip = hitP2 ? ship2 : ship;
          if (hitP2) lives2 -= 1;
          else lives -= 1;
          shake = 7;
          burst(hitShip.x, hitShip.y, "#ff718d", 11);
          sound("hit");
          if (lives <= 0 && (!multiplayer || lives2 <= 0)) {
            finish();
            return;
          }
        }
      }
    }
    enemyBullets = enemyBullets.filter(
      (b) =>
        !b.gone &&
        b.traveled < (b.range || ENEMY_SHOT_RANGE) &&
        b.y < h + 20 &&
        b.x > -20 &&
        b.x < w + 20,
    );
    for (const c of shields) {
      c.y += c.vy * dt;
      c.phase += dt * 4;
      if (
        (lives > 0 &&
          Math.hypot(c.x - ship.x, c.y - ship.y) < c.r + ship.r + 3) ||
        (multiplayer &&
          lives2 > 0 &&
          Math.hypot(c.x - ship2.x, c.y - ship2.y) < c.r + ship2.r + 3)
      ) {
        shieldTime = 7;
        burst(c.x, c.y, "#5ff4dc", 16);
        sound("shield");
        c.got = true;
      }
    }
    shields = shields.filter((c) => !c.got && c.y < h + 20);
    for (const heart of hearts) {
      heart.y += heart.vy * dt;
      heart.phase += dt * 4;
      const nearP1 =
        lives > 0 &&
        Math.hypot(heart.x - ship.x, heart.y - ship.y) < heart.r + ship.r + 3;
      const nearP2 =
        multiplayer &&
        lives2 > 0 &&
        Math.hypot(heart.x - ship2.x, heart.y - ship2.y) <
          heart.r + ship2.r + 3;
      if (nearP1 || nearP2) {
        if (
          nearP2 &&
          lives2 > 0 &&
          lives2 < 3 &&
          (!nearP1 || lives2 <= lives)
        ) {
          lives2 += 1;
          burst(heart.x, heart.y, "#ff789c", 16);
          sound("shield");
        } else if (nearP1 && lives > 0 && lives < 3) {
          lives += 1;
          burst(heart.x, heart.y, "#ff789c", 16);
          sound("shield");
        } else if (nearP2 && lives2 > 0 && lives2 < 3) {
          lives2 += 1;
          burst(heart.x, heart.y, "#ff789c", 16);
          sound("shield");
        }
        if ((nearP1 && lives > 0) || (nearP2 && lives2 > 0)) heart.got = true;
      }
    }
    hearts = hearts.filter((heart) => !heart.got && heart.y < h + 20);
    for (const powerup of powerups) {
      powerup.y += powerup.vy * dt;
      powerup.phase += dt * 4;
      if (
        (lives > 0 &&
          Math.hypot(powerup.x - ship.x, powerup.y - ship.y) <
            powerup.r + ship.r + 3) ||
        (multiplayer &&
          lives2 > 0 &&
          Math.hypot(powerup.x - ship2.x, powerup.y - ship2.y) <
            powerup.r + ship2.r + 3)
      ) {
        tripleShotTime = 10;
        burst(powerup.x, powerup.y, "#c59cff", 18);
        sound("shield");
        powerup.got = true;
      }
    }
    powerups = powerups.filter((powerup) => !powerup.got && powerup.y < h + 20);
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    shake = Math.max(0, shake - dt * 30);
  }
  function draw() {
    // Desenha o cenário e todos os objetos ativos em cada quadro.
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    ctx.fillStyle = "#080a18";
    ctx.fillRect(-20, -20, w + 40, h + 40);
    for (const s of stars) {
      ctx.globalAlpha =
        s.a * (0.7 + 0.3 * Math.sin(performance.now() / 1000 + s.x));
      ctx.fillStyle = "#d8dbff";
      ctx.beginPath();
      ctx.arc(
        s.x,
        (s.y + (performance.now() / 1000) * s.s) % (h + 5),
        s.r,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // faint orbital lanes
    ctx.strokeStyle = "#9993ff0b";
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, 170 + i * 95, 65 + i * 58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const c of shields) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.phase * 0.25);
      ctx.shadowBlur = 20;
      ctx.shadowColor = "#62d8ff";
      ctx.fillStyle = "#8de8ff";
      ctx.beginPath();
      ctx.moveTo(0, -c.r);
      ctx.lineTo(c.r * 0.85, -c.r * 0.62);
      ctx.lineTo(c.r * 0.7, c.r * 0.38);
      ctx.quadraticCurveTo(0, c.r * 1.15, -c.r * 0.7, c.r * 0.38);
      ctx.lineTo(-c.r * 0.85, -c.r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#e5fbff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    for (const powerup of powerups) {
      ctx.save();
      ctx.translate(powerup.x, powerup.y);
      ctx.rotate(powerup.phase * 0.3);
      ctx.shadowBlur = 20;
      ctx.shadowColor = "#b887ff";
      ctx.fillStyle = "#c59cff";
      ctx.beginPath();
      ctx.arc(0, 0, powerup.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f4eaff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, 4);
      ctx.lineTo(0, -6);
      ctx.lineTo(0, 4);
      ctx.lineTo(7, -6);
      ctx.stroke();
      ctx.restore();
    }
    for (const heart of hearts) {
      ctx.save();
      ctx.translate(heart.x, heart.y);
      ctx.scale(
        1 + Math.sin(heart.phase) * 0.08,
        1 + Math.sin(heart.phase) * 0.08,
      );
      ctx.shadowBlur = 18;
      ctx.shadowColor = "#ff527e";
      ctx.fillStyle = "#ff789c";
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.bezierCurveTo(-17, 0, -11, -12, -4, -9);
      ctx.bezierCurveTo(-1, -8, 0, -5, 0, -3);
      ctx.bezierCurveTo(0, -5, 1, -8, 4, -9);
      ctx.bezierCurveTo(11, -12, 17, 0, 0, 10);
      ctx.fill();
      ctx.restore();
    }
    for (const e of enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(Math.sin(e.phase) * 0.08);
      ctx.shadowBlur = 16;
      ctx.shadowColor = "#ff718d";
      ctx.fillStyle = "#ff718d";
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.lineTo(18, -13);
      ctx.lineTo(6, -8);
      ctx.lineTo(0, -18);
      ctx.lineTo(-6, -8);
      ctx.lineTo(-18, -13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffe0e6";
      ctx.beginPath();
      ctx.ellipse(0, 2, 4, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (boss) {
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.shadowBlur = 28;
      ctx.shadowColor = "#ff315d";
      ctx.fillStyle = "#e94768";
      ctx.beginPath();
      ctx.moveTo(-boss.r, -18);
      ctx.lineTo(-boss.r * 0.55, -boss.r * 0.75);
      ctx.lineTo(0, -boss.r * 0.5);
      ctx.lineTo(boss.r * 0.55, -boss.r * 0.75);
      ctx.lineTo(boss.r, -18);
      ctx.lineTo(boss.r * 0.7, boss.r * 0.65);
      ctx.lineTo(0, boss.r);
      ctx.lineTo(-boss.r * 0.7, boss.r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillRect(-boss.r, -boss.r - 14, boss.r * 2, 6);
      ctx.fillStyle = "#ffb347";
      ctx.fillRect(
        -boss.r,
        -boss.r - 14,
        (boss.r * 2 * boss.hp) / boss.maxHp,
        6,
      );
      ctx.restore();
    }
    for (const b of bullets) {
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = "#63f2d9";
      ctx.strokeStyle = "#b7fff3";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.025, b.y - b.vy * 0.025);
      ctx.stroke();
      ctx.restore();
    }
    for (const b of enemyBullets) {
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = "#ff5878";
      ctx.fillStyle = "#ff9bac";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawLives();
    drawBorderLives();
    if (lives > 0) {
      if (turboActive1) drawTurboTrail(ship, "#8c82ff");
      drawShip(ship, "#aaa4ff", "#8c82ff");
    }
    if (multiplayer && lives2 > 0) {
      if (turboActive2) drawTurboTrail(ship2, "#51b9ff");
      drawShip(ship2, "#65d9ff", "#51b9ff");
    }
    if (shieldTime > 0) {
      if (lives > 0) drawShield(ship);
      if (multiplayer && lives2 > 0) drawShield(ship2);
    }
    if (lives > 0) drawTurboBar(ship, turboFuel1, "#8c82ff");
    if (multiplayer && lives2 > 0) drawTurboBar(ship2, turboFuel2, "#51b9ff");
    ctx.restore();
  }
  // Chama animada desenhada atrás da nave enquanto o Shift está pressionado.
  function drawTurboTrail(nave, cor) {
    const flicker = Math.sin(performance.now() / 34 + nave.x) * 4;
    ctx.save();
    ctx.translate(nave.x, nave.y);
    ctx.rotate(nave.tilt);
    ctx.globalAlpha = 0.82;
    ctx.shadowColor = cor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.moveTo(-8, 12);
    ctx.lineTo(0, 39 + flicker);
    ctx.lineTo(8, 12);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#e2fcff";
    ctx.beginPath();
    ctx.moveTo(-3, 13);
    ctx.lineTo(0, 27 + flicker * 0.55);
    ctx.lineTo(3, 13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Barra pequena logo abaixo de cada nave mostra a carga restante do turbo.
  function drawTurboBar(nave, carga, cor) {
    const largura = 46,
      altura = 5,
      x = nave.x - largura / 2,
      y = Math.min(nave.y + 31, h - altura - 2);
    ctx.save();
    ctx.fillStyle = "#080a18d9";
    ctx.beginPath();
    ctx.roundRect(x - 2, y - 2, largura + 4, altura + 4, 4);
    ctx.fill();
    ctx.fillStyle = "#ffffff30";
    ctx.beginPath();
    ctx.roundRect(x, y, largura, altura, 3);
    ctx.fill();
    if (carga > 0) {
      ctx.fillStyle = cor;
      ctx.shadowColor = cor;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.roundRect(x, y, largura * carga, altura, 3);
      ctx.fill();
    }
    ctx.restore();
  }
  function drawShield(nave) {
    // Campo luminoso ao redor da nave enquanto o bônus estiver ativo.
    const pulse = 0.72 + Math.sin(performance.now() / 100) * 0.12;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = "#72eaff";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#4bdcff";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(nave.x, nave.y, 29, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  function drawLives() {
    // Três barras representam as vidas restantes.
    ctx.save();
    ctx.fillStyle = "#c5c8e6";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("P1", 22, 28);
    for (let i = 0; i < 3; i++) {
      const x = 22 + i * 37;
      ctx.beginPath();
      ctx.roundRect(x, 38, 30, 8, 4);
      ctx.fillStyle = i < lives ? "#74f0d2" : "#ffffff22";
      ctx.shadowColor = i < lives ? "#55e6c2" : "transparent";
      ctx.shadowBlur = i < lives ? 10 : 0;
      ctx.fill();
    }
    if (multiplayer) {
      ctx.fillText("P2", 145, 28);
      for (let i = 0; i < 3; i++) {
        const x = 145 + i * 37;
        ctx.beginPath();
        ctx.roundRect(x, 38, 30, 8, 4);
        ctx.fillStyle = i < lives2 ? "#65d9ff" : "#ffffff22";
        ctx.shadowColor = i < lives2 ? "#51b9ff" : "transparent";
        ctx.shadowBlur = i < lives2 ? 10 : 0;
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawBorderLives() {
    ctx.save();
    ctx.fillStyle = "#c5c8e6";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("BORDA", w - 22, 28);
    for (let i = 0; i < 3; i++) {
      const x = w - 22 - (i + 1) * 37;
      ctx.beginPath();
      ctx.roundRect(x, 38, 30, 8, 4);
      ctx.fillStyle = i < borderLives ? "#ff8198" : "#ffffff22";
      ctx.shadowColor = i < borderLives ? "#ff5878" : "transparent";
      ctx.shadowBlur = i < borderLives ? 10 : 0;
      ctx.fill();
    }
    ctx.restore();
  }
  function drawShip(nave = ship, cor = "#aaa4ff", brilho = "#8c82ff") {
    // Desenha a nave do jogador e o brilho do motor.
    ctx.save();
    ctx.translate(nave.x, nave.y);
    ctx.rotate(nave.tilt);
    ctx.shadowBlur = 20;
    ctx.shadowColor = brilho;
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(16, 15);
    ctx.lineTo(0, 9);
    ctx.lineTo(-16, 15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#dcfaff";
    ctx.beginPath();
    ctx.ellipse(0, -3, 5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    if (running) {
      ctx.fillStyle = "#ffae72";
      ctx.beginPath();
      ctx.moveTo(-5, 13);
      ctx.lineTo(0, rand(21, 32));
      ctx.lineTo(5, 13);
      ctx.fill();
    }
    ctx.restore();
  }
  function loop(now) {
    // Ciclo principal: atualiza a partida, desenha e agenda o próximo quadro.
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.04);
    last = now;
    if (!multiplayer || isRoomHost) update(dt);
    draw();
    sendRoomState(now);
    if (running) requestAnimationFrame(loop);
  }
  window.addEventListener("keydown", (e) => {
    if (isTextEntryTarget(e.target)) return;
    const key = normalizeKey(e.key);
    // Teclado: setas ou WASD para mover e Espaço para atirar/iniciar.
    if (
      [
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        " ",
        "a",
        "d",
        "w",
        "s",
      ].includes(key)
    )
      e.preventDefault();
    if (key === "Escape" && !multiplayer && (running || paused)) {
      togglePause();
      return;
    }
    if (key === "Shift") {
      shiftKeyHeld = true;
      syncTurboInput();
    } else {
      keys.add(key);
      sendRoomInput();
    }
  });
  window.addEventListener("keyup", (e) => {
    const key = normalizeKey(e.key);
    if (key === "Shift") {
      shiftKeyHeld = false;
      syncTurboInput();
    } else {
      keys.delete(key);
      sendRoomInput();
    }
  });
  window.addEventListener("blur", () => {
    keys.clear();
    shiftKeyHeld = false;
    rightMouseTurboHeld = false;
    sendRoomInput();
  });
  canvas.addEventListener("pointerdown", (e) => {
    // Mouse só dispara. O toque na arena ainda direciona horizontalmente.
    if (e.pointerType === "mouse" && e.button === 0) {
      keys.add(" ");
      sendRoomInput();
    }
    if (e.pointerType === "mouse" && e.button === 2) {
      e.preventDefault();
      rightMouseTurboHeld = true;
      canvas.setPointerCapture(e.pointerId);
      syncTurboInput();
    }
    if (e.pointerType === "touch") {
      const r = canvas.getBoundingClientRect();
      pointer = ((e.clientX - r.left) / r.width) * w;
      canvas.setPointerCapture(e.pointerId);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" && e.buttons) {
      const r = canvas.getBoundingClientRect();
      pointer = ((e.clientX - r.left) / r.width) * w;
    } else if (e.pointerType === "mouse") {
      // Arrastar com botão esquerdo mantém o disparo, sem mover a nave.
      if (e.buttons & 1) keys.add(" ");
      else keys.delete(" ");
      sendRoomInput();
    }
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") pointer = null;
    if (e.pointerType === "mouse" && e.button === 0) {
      keys.delete(" ");
      sendRoomInput();
    }
    if (e.pointerType === "mouse" && e.button === 2) {
      rightMouseTurboHeld = false;
      syncTurboInput();
    }
  });
  canvas.addEventListener("pointercancel", () => {
    pointer = null;
    keys.delete(" ");
    rightMouseTurboHeld = false;
    syncTurboInput();
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  document.querySelectorAll("[data-dir]").forEach((b) => {
    // Botões de toque para mover para os lados.
    const key = b.dataset.dir === "-1" ? "ArrowLeft" : "ArrowRight";
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      keys.add(key);
      sendRoomInput();
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) =>
      b.addEventListener(ev, () => {
        keys.delete(key);
        sendRoomInput();
      }),
    );
  });
  document.querySelectorAll("[data-key]").forEach((b) => {
    // Botões de toque para avançar e recuar.
    const key = b.dataset.key;
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      keys.add(key);
      sendRoomInput();
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) =>
      b.addEventListener(ev, () => {
        keys.delete(key);
        sendRoomInput();
      }),
    );
  });
  const fireTouch = document.querySelector("#fireTouch");
  // Botão de toque mantém o disparo enquanto estiver pressionado.
  fireTouch.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    keys.add(" ");
    sendRoomInput();
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) =>
    fireTouch.addEventListener(ev, () => {
      keys.delete(" ");
      sendRoomInput();
    }),
  );
  document.querySelector("#leaveRoom").addEventListener("click", () => {
    connectionStatus.textContent = "";
    showRoomLobby("Você saiu da sala. Crie uma nova ou entre em outra.");
  });
  draw();
})();
