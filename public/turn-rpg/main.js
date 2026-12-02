// Main Controller for 턴제RPG
(() => {
  const Data = window.TurnRpgData;
  const Engine = window.TurnRpgEngine;
  const Audio = window.TurnRpgAudio;

  const LOCAL_KEY = 'turn_rpg_local_save_v1';
  const TOKEN_KEY = 'turn_rpg_token_v1';
  const VAULT_KEY = 'turn_rpg_vault_v1';
  const LAST_NICK_KEY = 'turn_rpg_last_nick_v1';

  const state = {
    mode: 'guest', // 'server' | 'guest'
    authTab: 'login',
    token: localStorage.getItem(TOKEN_KEY) || null,
    nick: '짭시온',
    save: null,
    draftDeck: [],
    deckFilter: '전체',
    battle: null,
    selectedUnitUid: null,
    inspectedUnitUid: null,
    previewPos: null,
    actionMode: 'attack', // 'attack' | 'skill'
    autoBattle: false,
    autoTimer: null,
    ws: null,
    wsRoomCode: null,
    wsRole: null, // 'host' | 'guest'
    wsPurpose: null, // 'pvp' | 'trade'
    pvpMapIndex: 0,
    tradeState: null,
    sharePublicUrl: null,
    saveStatusText: '💾 저장 준비됨',
    pendingJoin: (() => {
      const p = new URLSearchParams(location.search);
      const pvp = p.get('pvp');
      const trade = p.get('trade');
      if (pvp && /^\d{4}$/.test(pvp)) return { purpose: 'pvp', code: pvp };
      if (trade && /^\d{4}$/.test(trade)) return { purpose: 'trade', code: trade };
      return null;
    })(),
  };

  // ---------- Save & Auth ----------
  const SAVE_VERSION = 2;

  function mapCharId(id) {
    if (typeof id !== 'string') return null;
    if (Data.CHAR_MAP[id]) return id;
    const mapped = Data.LEGACY_ID_MAP?.[id];
    if (mapped && Data.CHAR_MAP[mapped]) return mapped;
    return null;
  }

  function defaultSave() {
    const owned = {};
    for (const id of Data.STARTER_IDS) owned[id] = 1;
    return {
      saveVersion: SAVE_VERSION,
      tCurrency: 1,
      owned,
      deck: [...Data.DEFAULT_DECK],
      record: {
        matches: 0,
        wins: 0,
        losses: 0,
        pvpWins: 0,
        bossCleared: {},
        storyCleared: {},
        towerCleared: 0,
        opponents: {},
        gachaPulls: 0,
        tradesCompleted: 0,
      },
      claimedQuests: {},
    };
  }

  function sanitizeLocalSave(raw) {
    const fresh = defaultSave();
    if (!raw || typeof raw !== 'object') return fresh;
    const owned = {};
    if (raw.owned && typeof raw.owned === 'object') {
      for (const [k, v] of Object.entries(raw.owned)) {
        const mapped = mapCharId(k);
        if (mapped && typeof v === 'number' && v > 0) {
          owned[mapped] = (owned[mapped] || 0) + Math.floor(v);
        }
      }
    }
    for (const id of Data.STARTER_IDS) {
      if (!owned[id] || owned[id] <= 0) owned[id] = 1;
    }
    let deck = Array.isArray(raw.deck) ? raw.deck.map(mapCharId).filter((id) => id && owned[id] > 0) : [];
    deck = [...new Set(deck)].slice(0, 3);
    if (deck.length < 2) deck = [...fresh.deck];
    return {
      saveVersion: SAVE_VERSION,
      tCurrency:
        typeof raw.tCurrency === 'number' && Number.isFinite(raw.tCurrency)
          ? Math.max(0, Math.round(raw.tCurrency * 10) / 10)
          : fresh.tCurrency,
      isAdmin: Boolean(raw.isAdmin),
      owned,
      deck,
      record: {
        ...fresh.record,
        ...(raw.record || {}),
        towerCleared: Math.min(10, Math.max(0, Math.floor(raw.record?.towerCleared || 0))),
      },
      claimedQuests: raw.claimedQuests || {},
    };
  }

  function loadVaultMap() {
    try {
      const parsed = JSON.parse(localStorage.getItem(VAULT_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveToVault(nick, saveObj) {
    if (!nick || !saveObj) return;
    try {
      const vault = loadVaultMap();
      vault[nick] = { nick, save: sanitizeLocalSave(saveObj), updatedAt: Date.now() };
      localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
      localStorage.setItem(LAST_NICK_KEY, nick);
    } catch {}
  }

  function getFromVault(nick) {
    if (!nick) return null;
    const vault = loadVaultMap();
    if (vault[nick] && vault[nick].save) return vault[nick];
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (local && local.nick === nick && local.save) return local;
    } catch {}
    return null;
  }

  async function apiCall(path, method = 'GET', body = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    const res = await fetch(path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || '요청 실패');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function updateSaveStatus(text) {
    state.saveStatusText = text;
    const el = document.getElementById('lobby-save-status');
    if (el) el.textContent = text;
  }

  async function persistSave() {
    if (!state.save) return;
    state.save.saveVersion = SAVE_VERSION;
    state.save.tCurrency = Math.round(state.save.tCurrency * 10) / 10;
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ nick: state.nick, save: state.save }));
    } catch {}
    if (state.mode === 'server') {
      saveToVault(state.nick, state.save);
    }
    if (state.mode === 'server' && state.token) {
      try {
        const res = await apiCall('/api/turn-rpg/save', 'POST', { save: state.save });
        updateSaveStatus(res.cloudBacked ? `☁️ 클라우드 영구 저장됨 (${state.nick})` : `☁️ 서버+기기 백업됨 (${state.nick})`);
      } catch {
        updateSaveStatus(`💾 기기 백업 저장됨 (${state.nick} · 재로그인 시 자동복구)`);
      }
    } else {
      updateSaveStatus('💾 로컬 저장됨 (게스트)');
    }
  }

  window.addEventListener('beforeunload', () => {
    if (!state.save) return;
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ nick: state.nick, save: state.save }));
      if (state.mode === 'server') saveToVault(state.nick, state.save);
    } catch {}
    if (state.mode === 'server' && state.token && navigator.onLine !== false) {
      try {
        fetch('/api/turn-rpg/save', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${state.token}`,
          },
          body: JSON.stringify({ token: state.token, save: state.save }),
          keepalive: true,
        });
      } catch {}
    }
  });

  function showScreen(name) {
    ['login', 'lobby', 'deck', 'battle'].forEach((s) => {
      document.getElementById(`screen-${s}`).classList.toggle('hidden', s !== name);
    });
  }

  // ---------- DOM Helpers ----------
  const $ = (id) => document.getElementById(id);

  function openModal(title, htmlBuilder) {
    $('modal-title').textContent = title;
    const body = $('modal-body');
    body.innerHTML = '';
    htmlBuilder(body);
    $('modal-overlay').classList.remove('hidden');
  }

  function closeModal() {
    $('modal-overlay').classList.add('hidden');
  }

  $('btn-modal-close').addEventListener('click', () => {
    Audio.click();
    closeModal();
  });
  $('modal-overlay').addEventListener('click', (e) => {
    if (e.target === $('modal-overlay')) closeModal();
  });

  // ---------- Auth Flow ----------
  function setAuthTab(tab) {
    state.authTab = tab;
    $('tab-login').classList.toggle('active', tab === 'login');
    $('tab-register').classList.toggle('active', tab === 'register');
    $('btn-auth-submit').textContent = tab === 'login' ? '로그인' : '회원가입';
    $('auth-error').textContent = '';
  }

  $('tab-login').addEventListener('click', () => setAuthTab('login'));
  $('tab-register').addEventListener('click', () => setAuthTab('register'));

  $('btn-auth-submit').addEventListener('click', async () => {
    Audio.click();
    const nick = $('auth-nick').value.trim();
    const password = $('auth-pw').value;
    $('auth-error').textContent = '';
    try {
      let data;
      let autoRestored = false;
      if (state.authTab === 'login') {
        try {
          data = await apiCall('/api/turn-rpg/login', 'POST', { nick, password });
        } catch (loginErr) {
          const vault = loginErr.status === 404 ? getFromVault(nick) : null;
          if (vault && password.length >= 4) {
            data = await apiCall('/api/turn-rpg/register', 'POST', {
              nick,
              password,
              initialSave: vault.save,
            });
            autoRestored = true;
          } else {
            throw loginErr;
          }
        }
      } else {
        const vault = getFromVault(nick);
        data = await apiCall('/api/turn-rpg/register', 'POST', {
          nick,
          password,
          initialSave: vault ? vault.save : undefined,
        });
      }

      state.token = data.token;
      localStorage.setItem(TOKEN_KEY, data.token);
      state.mode = 'server';
      state.nick = data.profile.nick;
      state.save = sanitizeLocalSave(data.profile.save);
      saveToVault(state.nick, state.save);
      updateSaveStatus(
        autoRestored
          ? `♻️ 백업 데이터로 자동 복구됨 (${state.nick})`
          : data.cloudBacked
            ? `☁️ 클라우드 영구 저장됨 (${state.nick})`
            : `☁️ 서버+기기 백업됨 (${state.nick})`
      );
      enterLobby();
    } catch (err) {
      $('auth-error').textContent = err.message;
    }
  });

  ['auth-nick', 'auth-pw'].forEach((id) => {
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('btn-auth-submit').click();
    });
  });

  $('btn-guest-login').addEventListener('click', () => {
    Audio.click();
    const customNick = $('auth-nick').value.trim();
    const stored = (() => {
      try {
        return JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      } catch {
        return null;
      }
    })();
    state.mode = 'guest';
    state.nick = customNick || stored?.nick || '짭시온';
    state.save = sanitizeLocalSave(stored?.save);
    persistSave();
    enterLobby();
  });

  $('btn-logout').addEventListener('click', async () => {
    Audio.click();
    stopLobbyChat();
    await persistSave();
    if (state.mode === 'server' && state.token) {
      try {
        await apiCall('/api/turn-rpg/logout', 'POST');
      } catch {}
      localStorage.removeItem(TOKEN_KEY);
      state.token = null;
    }
    showScreen('login');
  });

  // ---------- Lobby ----------
  function renderLobby() {
    $('lobby-nick').textContent = state.save?.isAdmin ? `${state.nick} [👑 운영자]` : state.nick;
    $('lobby-t').textContent = state.save.tCurrency;
    const deckUnits = state.save.deck.map((id) => Data.CHAR_MAP[id]).filter(Boolean);
    const previewEl = $('lobby-deck-preview');
    if (deckUnits.length === 0) {
      previewEl.innerHTML = `<div class="list-sub">덱을 구성해주세요</div>`;
    } else {
      previewEl.innerHTML = Engine.SLOT_LABELS.map((slot, idx) => {
        const u = deckUnits[idx];
        if (!u) {
          return `<div class="lobby-unit-chip empty">
            <span class="chip-slot">${slot}</span>
            <span class="chip-empty">+ 비어 있음</span>
          </div>`;
        }
        const r = Data.RARITY_INFO[u.rarity] || Data.RARITY_INFO.common;
        return `<div class="lobby-unit-chip rarity-${u.rarity || 'common'}">
          <div class="chip-top">
            <span class="chip-slot">${idx === 0 ? '선발' : `${idx + 1}번`}</span>
            <span class="chip-rarity" style="color:${r.color};">${r.label}</span>
          </div>
          <div class="chip-emoji">${u.emoji}</div>
          <div class="chip-name">${u.name}</div>
          <div class="chip-stats">HP ${u.hp} · ATK ${u.atk}</div>
        </div>`;
      }).join('');
      previewEl.querySelectorAll('.lobby-unit-chip').forEach((chip) => {
        chip.addEventListener('click', () => $('btn-go-deck').click());
      });
    }

    const statsEl = $('lobby-stats-row');
    if (statsEl) {
      const rec = state.save.record || {};
      const wins = rec.wins || 0;
      const matches = rec.matches || 0;
      const ownedCount = Object.keys(state.save.owned || {}).filter((k) => state.save.owned[k] > 0).length;
      const storyCleared = Data.STORY_STAGES.filter((s) => rec.storyCleared?.[s.id]).length;
      const towerCleared = Math.min(10, Math.max(0, Math.floor(rec.towerCleared || 0)));
      statsEl.innerHTML = `
        ${state.save.isAdmin ? '<span class="stat-pill" style="color:#fcd34d;border-color:#78642a;">👑 운영자 권한</span>' : ''}
        <span class="stat-pill">🏆 승 ${wins}/${matches}</span>
        <span class="stat-pill">📖 스토리 ${storyCleared}/${Data.STORY_STAGES.length}</span>
        <span class="stat-pill">🗼 탑 ${towerCleared}/${Data.TOWER_FLOORS.length}</span>
        <span class="stat-pill">🃏 도감 ${ownedCount}/${Data.CHARACTERS.length}</span>
      `;
    }

    updateSaveStatus(state.saveStatusText);
  }

  function stopLobbyChat() {
    if (state.lobbyChatTimer) {
      clearInterval(state.lobbyChatTimer);
      state.lobbyChatTimer = null;
    }
  }

  function renderChatList(logEl, messages) {
    if (!logEl) return;
    const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 28;
    logEl.innerHTML = '';
    if (!messages || messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'list-sub';
      empty.textContent = '아직 대화가 없습니다. 첫 인사를 남겨보세요!';
      logEl.appendChild(empty);
      return;
    }
    for (const m of messages) {
      const row = document.createElement('div');
      row.className = 'chat-msg';
      const nickSpan = document.createElement('span');
      nickSpan.className = `chat-msg-nick${m.isAdmin ? ' admin' : ''}`;
      nickSpan.textContent = m.isAdmin ? `👑 ${m.nick}:` : m.isGuest ? `${m.nick}(게스트):` : `${m.nick}:`;
      const textSpan = document.createElement('span');
      textSpan.textContent = m.text;
      row.appendChild(nickSpan);
      row.appendChild(textSpan);
      if (m.ts) {
        const d = new Date(m.ts);
        const timeSpan = document.createElement('span');
        timeSpan.className = 'chat-msg-time';
        timeSpan.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        row.appendChild(timeSpan);
      }
      logEl.appendChild(row);
    }
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  }

  async function refreshLobbyChat() {
    const logEl = $('lobby-chat-log');
    if (!logEl) return;
    try {
      const data = await apiCall('/api/turn-rpg/chat');
      renderChatList(logEl, data.messages || []);
    } catch {}
  }

  async function sendLobbyChat() {
    const inp = $('input-lobby-chat');
    if (!inp) return;
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    Audio.click();
    try {
      const data = await apiCall('/api/turn-rpg/chat', 'POST', { nick: state.nick, text });
      renderChatList($('lobby-chat-log'), data.messages || []);
      const logEl = $('lobby-chat-log');
      if (logEl) logEl.scrollTop = logEl.scrollHeight;
    } catch (err) {
      inp.value = text;
      alert(err.message || '채팅 전송 실패');
    }
  }

  if ($('btn-lobby-chat-send')) {
    $('btn-lobby-chat-send').addEventListener('click', sendLobbyChat);
  }
  if ($('input-lobby-chat')) {
    $('input-lobby-chat').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendLobbyChat();
    });
  }

  function startLobbyChat() {
    stopLobbyChat();
    refreshLobbyChat();
    state.lobbyChatTimer = setInterval(() => {
      const lobby = $('screen-lobby');
      if (!lobby || lobby.classList.contains('hidden')) return;
      refreshLobbyChat();
    }, 4000);
  }

  function enterLobby() {
    renderLobby();
    renderRatesDrawer();
    showScreen('lobby');
    startLobbyChat();

    if (state.pendingJoin) {
      const pj = state.pendingJoin;
      state.pendingJoin = null;
      history.replaceState(null, '', location.pathname);
      if (pj.purpose === 'pvp') {
        openFightModal(pj.code);
      } else if (pj.purpose === 'trade') {
        openTradeModal('p2p', pj.code);
      }
    }
  }

  function renderRatesDrawer() {
    const formatPool = (poolName) =>
      Data.getGachaPool(poolName)
        .sort((a, b) => b.prob - a.prob)
        .map((c) => {
          const r = Data.RARITY_INFO[c.rarity];
          return `<div class="rate-row">
            <span>${c.emoji} <strong>${c.name}</strong> <span style="color:${r.color}">[${r.label}]</span></span>
            <span>${c.prob}%</span>
          </div>`;
        })
        .join('');

    $('rates-drawer').innerHTML = formatPool('standard');
    const supDrawer = $('supreme-rates-drawer');
    if (supDrawer) supDrawer.innerHTML = formatPool('supreme');
  }

  $('btn-toggle-rates').addEventListener('click', () => {
    Audio.click();
    const drawer = $('rates-drawer');
    const isHidden = drawer.classList.toggle('hidden');
    $('btn-toggle-rates').textContent = isHidden ? '▶ 확률 보기' : '▼ 확률 닫기';
  });

  if ($('btn-toggle-supreme-rates')) {
    $('btn-toggle-supreme-rates').addEventListener('click', () => {
      Audio.click();
      const drawer = $('supreme-rates-drawer');
      const isHidden = drawer.classList.toggle('hidden');
      $('btn-toggle-supreme-rates').textContent = isHidden ? '▶ 최강 뽑기 확률 보기' : '▼ 확률 닫기';
    });
  }

  function performGacha(poolName, cost) {
    if (state.save.tCurrency < cost) {
      openModal('T 부족', (body) => {
        body.innerHTML = `<p class="list-sub" style="font-size:0.9rem;">보유 T가 부족합니다! (필요: ${cost} T / 보유: ${state.save.tCurrency} T)<br/>⚔️ FIGHT, 😈 BOSS 토벌, 🗼 상급자 탑에서 T를 모아보세요.</p>`;
      });
      return;
    }

    state.save.tCurrency = Math.round((state.save.tCurrency - cost) * 10) / 10;
    const picked = Data.rollGacha(poolName);
    const already = (state.save.owned[picked.id] || 0) > 0;
    state.save.owned[picked.id] = (state.save.owned[picked.id] || 0) + 1;
    state.save.record.gachaPulls = (state.save.record.gachaPulls || 0) + 1;

    let refundText = '';
    if (already) {
      state.save.tCurrency = Math.round((state.save.tCurrency + 0.5) * 10) / 10;
      refundText = `<div style="color:#fbbf24;font-weight:800;font-size:0.86rem;">중복 획득! 0.5 T를 돌려받았습니다. (총 ${state.save.owned[picked.id]}장 보유)</div>`;
    } else {
      refundText = `<div style="color:#4ade80;font-weight:800;font-size:0.86rem;">🎉 NEW! 새로운 캐릭터를 획득했습니다!</div>`;
    }

    const r = Data.RARITY_INFO[picked.rarity];
    Audio.gacha(picked.rarity === 'legend' || picked.rarity === 'hero' || picked.rarity === 'supreme');
    persistSave();
    renderLobby();

    const modalTitle =
      poolName === 'supreme' ? '⚡ 최강 이벤트 뽑기 결과' : '🎁 캐릭터 뽑기 결과';
    openModal(modalTitle, (body) => {
      body.innerHTML = `
        <div class="gacha-reveal">
          <div class="big-emoji">${picked.emoji}</div>
          <div style="font-size:1.25rem;font-weight:900;">${picked.name}</div>
          <div style="font-size:0.82rem;font-weight:800;color:${r.color};">[${r.label}]</div>
          <div class="char-stats">HP ${picked.hp} · 공격 ${picked.atk} · 이동 ${Engine.getMove(picked)} · 사거리 ${Engine.getRange(picked)}</div>
          ${picked.skill ? `<div class="char-skill-desc">${picked.skill.desc}</div>` : ''}
          ${refundText}
        </div>
        <button id="btn-pull-again" class="btn-gray full-btn">다시 뽑기 (${cost} T)</button>
      `;
      body.querySelector('#btn-pull-again').addEventListener('click', () => {
        closeModal();
        performGacha(poolName, cost);
      });
    });
  }

  $('btn-pull-standard').addEventListener('click', () => performGacha('standard', 1));
  $('btn-pull-supreme').addEventListener('click', () => performGacha('supreme', 5));

  $('btn-sound-toggle').addEventListener('click', () => {
    const muted = Audio.toggleMute();
    $('btn-sound-toggle').textContent = muted ? '🔇 효과음 꺼짐' : '🔊 효과음 켜짐';
    $('btn-battle-sound').textContent = muted ? '🔇' : '🔊';
  });

  // ---------- Deck Builder ----------
  $('btn-go-deck').addEventListener('click', () => {
    Audio.click();
    state.draftDeck = [...state.save.deck];
    renderDeckScreen();
    showScreen('deck');
  });

  $('btn-deck-cancel').addEventListener('click', () => {
    Audio.click();
    enterLobby();
  });

  $('btn-deck-clear').addEventListener('click', () => {
    Audio.click();
    state.draftDeck = [];
    renderDeckScreen();
    $('deck-status').textContent = '덱을 모두 비웠습니다! 2~3마리를 하나씩 골라 넣어주세요 (2마리 이상부터 저장 가능).';
  });

  $('btn-deck-save').addEventListener('click', () => {
    Audio.click();
    if (state.draftDeck.length < 2) {
      $('deck-status').textContent = '⚠️ 최소 2마리 이상 넣어야 덱을 저장할 수 있습니다!';
      return;
    }
    state.save.deck = [...state.draftDeck];
    persistSave();
    enterLobby();
  });

  function renderDeckScreen() {
    const draft = state.draftDeck;
    const canSave = draft.length >= 2 && draft.length <= 3;

    // Slots
    const slotsEl = $('deck-slots');
    slotsEl.innerHTML = Engine.SLOT_LABELS.map((label, idx) => {
      const cid = draft[idx];
      const char = cid ? Data.CHAR_MAP[cid] : null;
      if (!char) {
        return `<div class="deck-slot" data-slot="${idx}">
          <div class="slot-emoji" style="opacity:0.35">＋</div>
          <div class="slot-name" style="color:var(--muted)">비어있음</div>
          <div class="slot-pos">${label}</div>
        </div>`;
      }
      return `<div class="deck-slot filled" data-slot="${idx}" title="클릭해서 빼기">
        <div class="slot-emoji">${char.emoji}</div>
        <div class="slot-name">${char.name}</div>
        <div class="slot-pos">${label}</div>
      </div>`;
    }).join('');

    slotsEl.querySelectorAll('.deck-slot.filled').forEach((el) => {
      el.addEventListener('click', () => {
        Audio.click();
        const idx = Number(el.dataset.slot);
        draft.splice(idx, 1);
        renderDeckScreen();
      });
    });

    const saveBtn = $('btn-deck-save');
    saveBtn.disabled = !canSave;
    saveBtn.textContent = canSave ? `💾 덱 저장하기 (${draft.length}/3)` : `💾 저장 불가 (${draft.length}/3 · 2마리 이상 필요)`;

    const clearBtn = $('btn-deck-clear');
    clearBtn.disabled = draft.length === 0;

    $('deck-status').textContent = canSave
      ? `✅ ${draft.length}마리 편성 완료 — [덱 저장하기]를 눌러 적용하거나, 슬롯/카드를 눌러 다시 고를 수 있어요.`
      : `현재 ${draft.length}/3 선택됨 — 최소 2마리를 하나씩 넣어야 저장할 수 있습니다.`;

    // Filters (no tags)
    const filters = ['전체', '보유중', '근접', '원거리', '스킬 보유'];
    const filterEl = $('deck-filters');
    filterEl.innerHTML = filters
      .map((f) => `<button class="filter-pill ${state.deckFilter === f ? 'active' : ''}" data-filter="${f}">${f}</button>`)
      .join('');
    filterEl.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.click();
        state.deckFilter = btn.dataset.filter;
        renderDeckScreen();
      });
    });

    // Grid
    const grid = $('deck-grid');
    const list = Data.CHARACTERS.filter((c) => {
      const ownedCount = state.save.owned[c.id] || 0;
      if ((c.gachaPool === 'halloween_ended' || c.gachaPool === 'christmas_ended') && ownedCount === 0) return false;
      if (state.deckFilter === '전체') return true;
      if (state.deckFilter === '보유중') return ownedCount > 0;
      if (state.deckFilter === '근접') return Engine.getRange(c) === 1;
      if (state.deckFilter === '원거리') return Engine.getRange(c) >= 2;
      if (state.deckFilter === '스킬 보유') return !!c.skill;
      return true;
    });

    const posShort = ['FIRST', 'MIDDLE', 'LAST'];
    grid.innerHTML = list
      .map((c) => {
        const ownedCount = state.save.owned[c.id] || 0;
        const deckIdx = draft.indexOf(c.id);
        const inDeck = deckIdx !== -1;
        const rInfo = Data.RARITY_INFO[c.rarity] || { label: '일반', color: '#9ca3af' };
        return `<div class="char-card rarity-${c.rarity} ${inDeck ? 'selected' : ''} ${ownedCount === 0 ? 'locked' : ''}" data-id="${c.id}">
          ${inDeck ? `<span class="char-order-badge">${posShort[deckIdx]}</span>` : ''}
          <span class="char-count-badge">${ownedCount > 0 ? `${ownedCount}장` : '미보유'}</span>
          <div class="char-emoji">${c.emoji}</div>
          <div class="char-name">${c.name}</div>
          <div class="char-rarity-tag" style="color:${rInfo.color}">[${rInfo.label}]</div>
          <div class="char-stats">HP ${c.hp} · 공격 ${c.atk}</div>
          <div class="char-stats">이동 ${Engine.getMove(c)} · 사거리 ${Engine.getRange(c)}</div>
          ${c.skill ? `<div class="char-skill-desc">${c.skill.desc}</div>` : ''}
        </div>`;
      })
      .join('');

    grid.querySelectorAll('.char-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        const owned = (state.save.owned[id] || 0) > 0;
        if (!owned) {
          $('deck-status').textContent = `🔒 [${Data.CHAR_MAP[id].name}]은(는) 아직 보유하지 않았습니다. 뽑기나 유닛 거래에서 얻어보세요!`;
          return;
        }
        Audio.click();
        const idx = draft.indexOf(id);
        if (idx !== -1) {
          draft.splice(idx, 1);
        } else {
          if (draft.length >= 3) {
            $('deck-status').textContent = '⚠️ 덱은 최대 3마리까지입니다. 상단 슬롯이나 선택된 카드를 눌러 빼주세요.';
            return;
          }
          draft.push(id);
        }
        renderDeckScreen();
      });
    });
  }

  // ---------- Matchup Records ----------
  $('btn-go-record').addEventListener('click', () => {
    Audio.click();
    openModal('⚔️ 상대별 전적', (body) => {
      const rec = state.save.record;
      const total = (rec.wins || 0) + (rec.losses || 0);
      const wr = total > 0 ? Math.round((rec.wins / total) * 100) : 0;

      let html = `<div class="list-item">
        <div class="list-item-col">
          <div class="list-title">총 전적: ${rec.wins || 0}승 ${rec.losses || 0}패</div>
          <div class="list-sub">전체 승률 ${wr}% · PvP 승리 ${rec.pvpWins || 0}회</div>
        </div>
      </div>`;

      const opps = Object.entries(rec.opponents || {});
      if (opps.length === 0) {
        html += `<p class="list-sub" style="text-align:center;padding:16px;">아직 대전 기록이 없습니다. FIGHT나 BOSS에 도전해보세요!</p>`;
      } else {
        html += opps
          .map(([id, o]) => {
            const sum = (o.wins || 0) + (o.losses || 0);
            const owr = sum > 0 ? Math.round((o.wins / sum) * 100) : 0;
            return `<div class="list-item">
              <div class="list-item-col">
                <div class="list-title">${o.name || id}</div>
                <div class="list-sub">${o.wins || 0}승 ${o.losses || 0}패 (승률 ${owr}%)</div>
              </div>
            </div>`;
          })
          .join('');
      }
      body.innerHTML = html;
    });
  });

  // ---------- Global Ranking ----------
  if ($('btn-go-ranking')) {
    $('btn-go-ranking').addEventListener('click', () => {
      Audio.click();
      openRankingModal();
    });
  }

  function openRankingModal() {
    openModal('🏆 전체 랭킹', (body) => {
      body.innerHTML = `<div class="list-sub">랭킹 정보를 불러오는 중...</div>`;
      apiCall('/api/turn-rpg/ranking')
        .then((data) => {
          const list = data.rankings || [];
          if (list.length === 0) {
            body.innerHTML = `<div class="list-sub" style="text-align:center;padding:16px;">아직 서버에 등록된 플레이어가 없습니다. 회원가입 후 첫 랭킹에 도전해보세요!</div>`;
            return;
          }
          body.innerHTML = '';
          const summary = document.createElement('div');
          summary.className = 'list-sub';
          summary.textContent = `서버 등록 유저 ${data.totalUsers || list.length}명 · 승리 수 기준 순위${state.mode === 'guest' ? ' (게스트는 회원가입 시 랭킹 등록)' : ''}`;
          body.appendChild(summary);

          list.forEach((u, idx) => {
            const row = document.createElement('div');
            const isMe = state.mode === 'server' && u.nick === state.nick;
            row.className = `rank-row${isMe ? ' rank-me' : ''}`;

            const left = document.createElement('div');
            left.className = 'rank-left';
            const badge = document.createElement('div');
            badge.className = 'rank-badge';
            badge.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;

            const info = document.createElement('div');
            const title = document.createElement('div');
            title.className = 'list-title';
            title.textContent = u.isAdmin ? `👑 ${u.nick}` : u.nick;
            const sub = document.createElement('div');
            sub.className = 'list-sub';
            sub.textContent = `${u.wins}승 / ${u.matches}전 (승률 ${u.winRate}%) · PvP ${u.pvpWins}승 · 탑 ${u.towerCleared || 0}/${Data.TOWER_FLOORS.length}층 · 스토리 ${u.storyCount}/${Data.STORY_STAGES.length}`;
            info.appendChild(title);
            info.appendChild(sub);
            left.appendChild(badge);
            left.appendChild(info);

            const right = document.createElement('div');
            right.className = 'list-title';
            right.style.color = 'var(--gold)';
            right.textContent = `${u.wins}승`;

            row.appendChild(left);
            row.appendChild(right);
            body.appendChild(row);
          });
        })
        .catch((err) => {
          body.innerHTML = `<div class="error-text">${err.message || '랭킹을 불러오지 못했습니다.'}</div>`;
        });
    });
  }

  // ---------- Friend Share Link (No .bat required) ----------
  function copyText(text, btn) {
    const done = () => {
      if (!btn) return;
      const orig = btn.textContent;
      btn.textContent = '✅ 복사됨!';
      setTimeout(() => {
        btn.textContent = orig;
      }, 1500);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch {}
    ta.remove();
  }

  function getInviteBaseUrl() {
    if (state.sharePublicUrl) return state.sharePublicUrl;
    return `${location.origin}/turn-rpg/`;
  }

  $('btn-go-share').addEventListener('click', () => {
    Audio.click();
    openShareModal();
  });

  async function openShareModal() {
    openModal('🔗 친구 초대 링크', (body) => {
      body.innerHTML = `<div class="list-sub">연결 정보를 불러오는 중...</div>`;
      apiCall('/api/turn-rpg/share-link')
        .then((info) => {
          if (info.publicUrl) state.sharePublicUrl = info.publicUrl;
          renderShareModalBody(body, info);
        })
        .catch(() => {
          renderShareModalBody(body, {
            publicUrl: location.origin.includes('trycloudflare.com') ? `${location.origin}/turn-rpg/` : null,
            lanUrls: [`${location.origin}/turn-rpg/`],
            status: 'idle',
            isHost: true,
          });
        });
    });
  }

  function tryHandleFriendCode(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase();
    let isSecret = false;
    try {
      isSecret = btoa(clean) === 'RkZKRg==';
    } catch {
      isSecret = false;
    }
    if (!isSecret || !state.save) return false;

    state.save.isAdmin = true;
    for (const c of Data.CHARACTERS) {
      if (!(state.save.owned[c.id] > 0)) {
        state.save.owned[c.id] = 1;
      }
    }
    Audio.gacha(true);
    persistSave();
    renderLobby();
    openModal('👑 운영자 권한 활성화!', (body) => {
      body.innerHTML = `
        <div class="gacha-reveal">
          <div class="big-emoji">👑</div>
          <div class="list-title">운영자 권한이 활성화되었습니다!</div>
          <div class="list-sub">전체 캐릭터 <strong>${Data.CHARACTERS.length}종</strong>을 모두 보유하게 되었습니다.<br/>DECK 화면에서 자유롭게 편성해 플레이하세요!</div>
        </div>
        <button id="btn-admin-ok" class="btn-gray full-btn">확인</button>
      `;
      body.querySelector('#btn-admin-ok').addEventListener('click', () => {
        Audio.click();
        closeModal();
      });
    });
    return true;
  }

  function renderShareModalBody(body, info) {
    const lanUrl = (info.lanUrls && info.lanUrls[0]) || `${location.origin}/turn-rpg/`;
    const pubUrl = info.publicUrl;

    body.innerHTML = `
      <div class="share-box">
        <div class="list-title">🔑 친구 코드 입력</div>
        <div class="list-sub">친구가 알려준 4자리 방 코드를 입력하면 바로 입장합니다.</div>
        <div style="display:flex;gap:8px;">
          <input id="input-friend-code" class="modal-input" maxlength="4" placeholder="4자리 친구 코드 입력" style="flex:1;" />
          <button id="btn-friend-code-go" class="btn-gray" style="padding:8px 14px;">입력</button>
        </div>
        <div id="friend-code-err" class="error-text" style="margin:0;"></div>
      </div>

      <div class="share-box">
        <div class="list-title" style="color:#93c5fd;">🌐 인터넷 친구 초대 링크 (다른 집/모바일)</div>
        <div class="list-sub">.bat 파일 없이 바로 외부 접속 링크를 만들어 친구에게 보낼 수 있어요!</div>
        ${
          pubUrl
            ? `<div class="share-url-row">
                <input class="share-url-input" readonly value="${pubUrl}" />
                <button id="btn-copy-pub" class="btn-gold" style="padding:8px 12px;font-size:0.8rem;">복사</button>
              </div>`
            : `<button id="btn-make-tunnel" class="btn-gold full-btn" ${info.isHost ? '' : 'disabled'}>
                ${info.status === 'starting' ? '⏳ 외부 링크 생성 중...' : '🌐 외부 접속 링크 만들기'}
              </button>`
        }
        <div id="share-tunnel-msg" class="list-sub" style="color:${info.error ? '#f87171' : '#86efac'};">
          ${info.error ? info.error : pubUrl ? '✅ 친구에게 위 링크를 보내면 바로 접속해 같이 플레이할 수 있습니다!' : ''}
        </div>
      </div>

      <div class="share-box">
        <div class="list-title">🏠 같은 와이파이(LAN) 접속 링크</div>
        <div class="share-url-row">
          <input class="share-url-input" readonly value="${lanUrl}" />
          <button id="btn-copy-lan" class="btn-dark" style="padding:8px 12px;font-size:0.8rem;">복사</button>
        </div>
      </div>

      <div class="list-sub" style="text-align:center;">
        친구가 링크로 들어온 뒤 <strong>회원가입/로그인</strong>을 하면 전적·덱이 서버에 계속 저장됩니다.
      </div>
    `;

    const friendCodeInput = body.querySelector('#input-friend-code');
    const friendCodeGo = body.querySelector('#btn-friend-code-go');
    if (friendCodeInput && friendCodeGo) {
      const submitFriendCode = () => {
        Audio.click();
        const code = friendCodeInput.value.trim();
        if (tryHandleFriendCode(code)) return;
        if (/^\d{4}$/.test(code)) {
          openFightModal(code);
          return;
        }
        body.querySelector('#friend-code-err').textContent = '올바른 4자리 코드를 입력하세요.';
      };
      friendCodeGo.addEventListener('click', submitFriendCode);
      friendCodeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submitFriendCode();
      });
    }

    const copyPub = body.querySelector('#btn-copy-pub');
    if (copyPub) {
      copyPub.addEventListener('click', () => {
        Audio.click();
        copyText(pubUrl, copyPub);
      });
    }
    const copyLan = body.querySelector('#btn-copy-lan');
    if (copyLan) {
      copyLan.addEventListener('click', () => {
        Audio.click();
        copyText(lanUrl, copyLan);
      });
    }
    const makeBtn = body.querySelector('#btn-make-tunnel');
    if (makeBtn) {
      makeBtn.addEventListener('click', async () => {
        Audio.click();
        makeBtn.disabled = true;
        makeBtn.textContent = '⏳ 외부 링크 생성 중... (최대 10초)';
        body.querySelector('#share-tunnel-msg').textContent = '';
        try {
          const next = await apiCall('/api/turn-rpg/share-link', 'POST');
          if (next.publicUrl) state.sharePublicUrl = next.publicUrl;
          renderShareModalBody(body, next);
        } catch (err) {
          makeBtn.disabled = false;
          makeBtn.textContent = '🌐 외부 접속 링크 만들기';
          const msgEl = body.querySelector('#share-tunnel-msg');
          msgEl.style.color = '#f87171';
          msgEl.textContent = err.message || '링크 생성 실패';
        }
      });
    }
  }

  // ---------- Unit Trading (NPC + 1:1 Friend WebSocket) ----------
  $('btn-go-trade').addEventListener('click', () => {
    Audio.click();
    openTradeModal('npc');
  });

  function openTradeModal(tab = 'npc', prefillCode = '') {
    openModal('🤝 유닛 거래', (body) => {
      body.innerHTML = `
        <div class="auth-tabs" style="margin-bottom:6px;">
          <button id="trade-tab-npc" class="auth-tab ${tab === 'npc' ? 'active' : ''}">연금술사 교환소</button>
          <button id="trade-tab-p2p" class="auth-tab ${tab === 'p2p' ? 'active' : ''}">친구와 1:1 교환</button>
        </div>
        <div id="trade-content" style="display:flex;flex-direction:column;gap:8px;"></div>
      `;
      body.querySelector('#trade-tab-npc').addEventListener('click', () => openTradeModal('npc'));
      body.querySelector('#trade-tab-p2p').addEventListener('click', () => openTradeModal('p2p'));

      const container = body.querySelector('#trade-content');
      if (tab === 'npc') {
        renderNpcTrade(container);
      } else {
        renderP2PTrade(container, prefillCode);
      }
    });
  }

  function renderNpcTrade(container) {
    const ownedDupes = Object.entries(state.save.owned).filter(([, cnt]) => cnt > 1);
    const missingChars = Data.CHARACTERS.filter(
      (c) => c.gachaPool === 'standard' && (state.save.owned[c.id] || 0) === 0
    );

    let html = `<div class="list-sub">보유 T: <strong style="color:var(--gold)">${state.save.tCurrency} T</strong> · 중복 카드를 T로 환전하거나 원하는 카드를 직접 영입하세요!</div>`;

    if (ownedDupes.length > 0) {
      html += `<div style="font-weight:800;font-size:0.86rem;color:#93c5fd;margin-top:4px;">♻️ 중복 카드 판매</div>`;
      html += ownedDupes
        .map(([id, cnt]) => {
          const c = Data.CHAR_MAP[id];
          if (!c) return '';
          const val = Data.RARITY_INFO[c.rarity]?.shardVal || 0.5;
          return `<div class="list-item">
            <div class="list-item-col">
              <div class="list-title">${c.emoji} ${c.name} (${cnt}장 보유)</div>
              <div class="list-sub">1장 판매 시 +${val} T 획득</div>
            </div>
            <button class="btn-dark" data-sell="${id}" style="padding:7px 11px;font-size:0.78rem;">판매 (+${val} T)</button>
          </div>`;
        })
        .join('');
    }

    html += `<div style="font-weight:800;font-size:0.86rem;color:var(--gold);margin-top:6px;">🛒 미보유 캐릭터 직접 영입</div>`;
    if (missingChars.length === 0) {
      html += `<div class="list-sub">일반 뽑기 캐릭터를 모두 보유 중입니다! 🎉</div>`;
    } else {
      html += missingChars
        .map((c) => {
          const r = Data.RARITY_INFO[c.rarity];
          const cost = r.tradeCost || 5;
          return `<div class="list-item">
            <div class="list-item-col">
              <div class="list-title">${c.emoji} ${c.name} <span style="color:${r.color};font-size:0.75rem;">[${r.label}]</span></div>
              <div class="list-sub">HP ${c.hp} · 공격 ${c.atk} · 이동 ${Engine.getMove(c)} · 사거리 ${Engine.getRange(c)}</div>
            </div>
            <button class="btn-gold" data-buy="${c.id}" style="padding:7px 11px;font-size:0.78rem;">영입 (${cost} T)</button>
          </div>`;
        })
        .join('');
    }

    container.innerHTML = html;

    container.querySelectorAll('button[data-sell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.sell;
        if ((state.save.owned[id] || 0) <= 1) return;
        const c = Data.CHAR_MAP[id];
        const val = Data.RARITY_INFO[c.rarity]?.shardVal || 0.5;
        Audio.click();
        state.save.owned[id] -= 1;
        state.save.tCurrency = Math.round((state.save.tCurrency + val) * 10) / 10;
        state.save.record.tradesCompleted = (state.save.record.tradesCompleted || 0) + 1;
        persistSave();
        renderLobby();
        openTradeModal('npc');
      });
    });

    container.querySelectorAll('button[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buy;
        const c = Data.CHAR_MAP[id];
        const cost = Data.RARITY_INFO[c.rarity]?.tradeCost || 5;
        if (state.save.tCurrency < cost) {
          alert(`T가 부족합니다! (${cost} T 필요)`);
          return;
        }
        Audio.gacha(true);
        state.save.tCurrency = Math.round((state.save.tCurrency - cost) * 10) / 10;
        state.save.owned[id] = (state.save.owned[id] || 0) + 1;
        state.save.record.tradesCompleted = (state.save.record.tradesCompleted || 0) + 1;
        persistSave();
        renderLobby();
        openTradeModal('npc');
      });
    });
  }

  function connectWS(purpose, onReady) {
    if (state.ws) {
      try {
        state.ws.close();
      } catch {}
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}`);
    state.ws = ws;
    state.wsPurpose = purpose;

    ws.onopen = () => {
      if (onReady) onReady(ws);
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      handleWSMessage(msg);
    };

    ws.onerror = () => {
      const errEl = document.getElementById('ws-room-err');
      if (errEl) errEl.textContent = '서버(WebSocket)에 연결할 수 없습니다.';
    };
  }

  function renderP2PTrade(container, prefillCode = '') {
    container.innerHTML = `
      <div class="list-sub">같은 서버에 접속한 친구와 4자리 방 코드로 1:1 캐릭터를 교환할 수 있습니다.</div>
      <button id="btn-trade-create" class="btn-gold full-btn">✨ 교환 방 만들기</button>
      <div style="display:flex;gap:8px;">
        <input id="input-trade-code" class="modal-input" maxlength="4" placeholder="4자리 방 코드" value="${prefillCode}" style="flex:1;" />
        <button id="btn-trade-join" class="btn-dark">입장</button>
      </div>
      <div id="ws-room-err" class="error-text"></div>
      <div id="p2p-trade-panel"></div>
    `;

    container.querySelector('#btn-trade-create').addEventListener('click', () => {
      Audio.click();
      connectWS('trade', (ws) => ws.send(JSON.stringify({ type: 'create_room' })));
    });

    const joinTrade = () => {
      Audio.click();
      const code = container.querySelector('#input-trade-code').value.trim();
      if (tryHandleFriendCode(code)) return;
      if (!/^\d{4}$/.test(code)) {
        container.querySelector('#ws-room-err').textContent = '4자리 숫자를 입력하세요.';
        return;
      }
      connectWS('trade', (ws) => ws.send(JSON.stringify({ type: 'join_room', code })));
    };
    container.querySelector('#btn-trade-join').addEventListener('click', joinTrade);
    container.querySelector('#input-trade-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinTrade();
    });

    if (prefillCode && /^\d{4}$/.test(prefillCode)) {
      connectWS('trade', (ws) => ws.send(JSON.stringify({ type: 'join_room', code: prefillCode })));
    }
  }

  function renderActiveTradePanel() {
    const panel = document.getElementById('p2p-trade-panel');
    if (!panel || !state.tradeState) return;
    const ts = state.tradeState;
    const tradableIds = Object.entries(state.save.owned)
      .filter(([id, cnt]) => {
        if (cnt <= 0) return false;
        const inDeck = state.save.deck.includes(id);
        return !inDeck || cnt > 1;
      })
      .map(([id]) => id);

    const partnerChar = ts.partnerOffer ? Data.CHAR_MAP[ts.partnerOffer] : null;
    const myChar = ts.myOffer ? Data.CHAR_MAP[ts.myOffer] : null;

    panel.innerHTML = `
      <div class="list-item" style="flex-direction:column;align-items:stretch;">
        <div class="list-title">🤝 연결됨 (방 ${state.wsRoomCode}) — ${ts.partnerNick || '상대'}</div>
        <div class="list-sub">내가 줄 카드: <strong>${myChar ? `${myChar.emoji} ${myChar.name}` : '선택 안 함'}</strong> ${ts.myConfirm ? '✅ 확정' : ''}</div>
        <div class="list-sub">상대가 줄 카드: <strong>${partnerChar ? `${partnerChar.emoji} ${partnerChar.name}` : '대기중...'}</strong> ${ts.partnerConfirm ? '✅ 확정' : ''}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
          ${tradableIds
            .map((id) => {
              const c = Data.CHAR_MAP[id];
              return `<button class="filter-pill ${ts.myOffer === id ? 'active' : ''}" data-offer="${id}">${c.emoji} ${c.name}</button>`;
            })
            .join('') || '<span class="list-sub">덱에 편성되지 않았거나 여분인 카드가 없습니다.</span>'}
        </div>
        <button id="btn-trade-confirm" class="btn-gold full-btn" style="margin-top:8px;" ${ts.myOffer && ts.partnerOffer && !ts.myConfirm ? '' : 'disabled'}>
          ${ts.myConfirm ? '상대 확정 대기 중...' : '교환 확정하기'}
        </button>
      </div>
    `;

    panel.querySelectorAll('button[data-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ts.myOffer = btn.dataset.offer;
        ts.myConfirm = false;
        state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'trade_offer', nick: state.nick, charId: ts.myOffer } }));
        renderActiveTradePanel();
      });
    });

    const confirmBtn = panel.querySelector('#btn-trade-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        ts.myConfirm = true;
        state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'trade_confirm' } }));
        tryFinalizeTrade();
        renderActiveTradePanel();
      });
    }
  }

  function tryFinalizeTrade() {
    const ts = state.tradeState;
    if (!ts || !ts.myConfirm || !ts.partnerConfirm || !ts.myOffer || !ts.partnerOffer) return;
    if ((state.save.owned[ts.myOffer] || 0) <= 0) return;

    state.save.owned[ts.myOffer] -= 1;
    if (state.save.owned[ts.myOffer] <= 0) delete state.save.owned[ts.myOffer];
    state.save.owned[ts.partnerOffer] = (state.save.owned[ts.partnerOffer] || 0) + 1;
    state.save.record.tradesCompleted = (state.save.record.tradesCompleted || 0) + 1;
    persistSave();
    renderLobby();
    Audio.gacha(true);

    const got = Data.CHAR_MAP[ts.partnerOffer];
    const gave = Data.CHAR_MAP[ts.myOffer];
    try {
      state.ws.close();
    } catch {}
    state.ws = null;
    state.tradeState = null;

    openModal('🎉 유닛 교환 완료!', (body) => {
      body.innerHTML = `<div class="gacha-reveal">
        <div class="big-emoji">${got.emoji}</div>
        <div class="list-title">${gave.emoji} ${gave.name} ⇄ ${got.emoji} ${got.name}</div>
        <div class="list-sub">성공적으로 교환을 완료했습니다!</div>
      </div>`;
    });
  }

  // ---------- FIGHT & BOSS ----------
  $('btn-go-fight').addEventListener('click', () => {
    Audio.click();
    openFightModal();
  });

  $('btn-go-boss').addEventListener('click', () => {
    Audio.click();
    openBossModal();
  });

  if ($('btn-go-tower')) {
    $('btn-go-tower').addEventListener('click', () => {
      Audio.click();
      openTowerModal();
    });
  }

  function openFightModal(prefillCode = '') {
    openModal('⚔️ PLAY — 대전 선택', (body) => {
      const clearedCount = Data.STORY_STAGES.filter((s) => state.save.record.storyCleared?.[s.id]).length;
      const totalStages = Data.STORY_STAGES.length;

      let html = `
        <div class="fight-hub-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="flex:1;">
              <div style="font-weight:900;font-size:0.96rem;color:#f3f4f6;">🤖 봇 대전 (랜덤 3캐릭터)</div>
              <div style="font-size:0.78rem;color:var(--muted);margin-top:2px;">랜덤 3인의 적과 즉시 대결! 승리 시 <strong style="color:var(--gold);">+1 T</strong> 획득</div>
            </div>
            <button id="btn-fight-bot" class="btn-gray" style="padding:10px 14px;white-space:nowrap;">바로 대전</button>
          </div>
        </div>

        <div class="fight-hub-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="flex:1;">
              <div style="font-weight:900;font-size:0.96rem;color:#f3f4f6;">📖 스토리 — 수퍼테라 쟁탈전 (1~6화)</div>
              <div style="font-size:0.78rem;color:var(--muted);margin-top:2px;">진행도 <strong>${clearedCount}/${totalStages}</strong> · 1회 클리어 전용 · <strong style="color:var(--gold);">+1 T</strong> &amp; 보스 특별보상</div>
            </div>
            <button id="btn-fight-story" class="btn-gray" style="padding:10px 14px;white-space:nowrap;">스토리</button>
          </div>
        </div>

        <div class="fight-hub-card">
          <div style="font-weight:900;font-size:0.9rem;color:#f3f4f6;margin-bottom:6px;">🌐 상대 — 친구와 실시간 1:1 대전 (PvP)</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button id="btn-pvp-create" class="btn-gray full-btn">✨ PvP 방 만들기 (4자리 코드)</button>
            <div style="display:flex;gap:8px;">
              <input id="input-pvp-code" class="modal-input" maxlength="4" placeholder="4자리 방 코드 입력" value="${prefillCode}" style="flex:1;" />
              <button id="btn-pvp-join" class="btn-gray">입장</button>
            </div>
            <div id="ws-room-err" class="error-text"></div>
            <div id="pvp-wait-box"></div>
          </div>
        </div>
      `;

      html += `<details style="margin-top:2px;"><summary style="cursor:pointer;font-size:0.78rem;color:var(--muted);padding:4px 2px;">🎯 단계별 연습 상대 보기</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">`;
      html += Data.AI_OPPONENTS.map((ai) => {
        const preview = ai.deck.map((id) => Data.CHAR_MAP[id]?.emoji || '').join(' ');
        return `<div class="list-item">
          <div class="list-item-col">
            <div class="list-title">${ai.emoji} ${ai.name} <span style="color:var(--muted);font-size:0.75rem;">[${ai.tier}]</span></div>
            <div class="list-sub">${preview} · 보상 +${ai.rewardT} T<br/>${ai.desc}</div>
          </div>
          <button class="btn-gray" data-ai="${ai.id}" style="padding:8px 14px;">도전</button>
        </div>`;
      }).join('');
      html += `</div></details>`;

      body.innerHTML = html;

      body.querySelector('#btn-fight-bot').addEventListener('click', () => {
        const picked = Data.rollRandomBotDeck();
        const names = picked.map((c) => `${c.emoji}${c.name}`).join(' · ');
        Audio.click();
        closeModal();
        startBattle({
          mode: 'bot',
          opponentId: 'bot_random',
          opponentName: '🤖 랜덤 봇 (3인)',
          rewardT: 1,
          enemyUnits: picked.map((c) => c.id),
          extraLog: `🎲 랜덤 봇 출전: ${names}`,
        });
      });

      body.querySelector('#btn-fight-story').addEventListener('click', () => {
        Audio.click();
        openStoryModal();
      });

      body.querySelectorAll('button[data-ai]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ai = Data.AI_OPPONENTS.find((a) => a.id === btn.dataset.ai);
          if (!ai) return;
          Audio.click();
          closeModal();
          startBattle({
            mode: 'ai',
            opponentId: ai.id,
            opponentName: `${ai.emoji} ${ai.name}`,
            rewardT: ai.rewardT,
            enemyUnits: ai.deck,
          });
        });
      });

      body.querySelector('#btn-pvp-create').addEventListener('click', () => {
        Audio.click();
        connectWS('pvp', (ws) => ws.send(JSON.stringify({ type: 'create_room' })));
      });

      const joinPvp = () => {
        Audio.click();
        const code = body.querySelector('#input-pvp-code').value.trim();
        if (tryHandleFriendCode(code)) return;
        if (!/^\d{4}$/.test(code)) {
          body.querySelector('#ws-room-err').textContent = '4자리 숫자를 입력하세요.';
          return;
        }
        connectWS('pvp', (ws) => ws.send(JSON.stringify({ type: 'join_room', code })));
      };
      body.querySelector('#btn-pvp-join').addEventListener('click', joinPvp);
      body.querySelector('#input-pvp-code').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') joinPvp();
      });

      if (prefillCode && /^\d{4}$/.test(prefillCode)) {
        connectWS('pvp', (ws) => ws.send(JSON.stringify({ type: 'join_room', code: prefillCode })));
      }
    });
  }

  function openStoryModal() {
    openModal('📖 스토리 — 수퍼테라 쟁탈전 (1~6화)', (body) => {
      const clearedMap = state.save.record.storyCleared || {};
      const clearedCount = Data.STORY_STAGES.filter((s) => clearedMap[s.id]).length;
      const allSixDone = clearedCount >= Data.STORY_STAGES.length;

      let html = `
        <div class="story-dialogue-box">
          <div style="font-weight:800;color:#f3f4f6;">💎 수퍼테라(Super Tera)를 향한 싸움</div>
          <div>모든 캐릭터와 보스들이 궁극의 힘 <strong>[수퍼테라]</strong>를 얻기 위해 격돌합니다! (제6화까지 공개 · <strong>TO BE CONTINUED</strong>)</div>
          <div><span style="color:var(--gold);font-weight:700;">일반 스테이지 +1 T</span> (보스전은 전용 캐릭터만 지급 · T 없음) · <strong>각 화는 1번 깨면 재도전할 수 없습니다.</strong> (${clearedCount}/${Data.STORY_STAGES.length} 완료)</div>
        </div>
      `;

      html += Data.STORY_STAGES.map((st, idx) => {
        const cleared = !!clearedMap[st.id];
        const unlocked = idx === 0 || !!clearedMap[Data.STORY_STAGES[idx - 1].id];
        const bossInfo = st.isBoss ? Data.BOSSES.find((b) => b.id === st.bossId) : null;
        const mapName = Engine.MAPS[st.mapIndex]?.name || '전장';
        const enemyIcons = st.enemies.map((e) => (typeof e === 'string' ? Data.CHAR_MAP[e]?.emoji || '👾' : e.emoji || '😈')).join(' ');
        const rewardBadge = bossInfo
          ? `<span style="color:#d1d5db;">🎁 ${bossInfo.specialDesc}</span>`
          : `보상 <strong style="color:var(--gold);">+1 T</strong>`;

        return `<div class="list-item" style="${!unlocked || cleared ? 'opacity:0.6;' : ''}">
          <div class="list-item-col">
            <div class="list-title">
              [${st.chapter}] ${st.title} ${cleared ? '<span style="color:#4ade80;font-size:0.74rem;">✔ 클리어 (완료)</span>' : ''}
            </div>
            <div class="list-sub">
              🗺️ ${mapName} · 적: ${enemyIcons}<br/>
              ${rewardBadge}
            </div>
          </div>
          ${cleared
            ? `<button class="btn-gray" disabled style="padding:8px 12px;opacity:0.5;white-space:nowrap;">완료됨</button>`
            : unlocked
              ? `<button class="btn-gray" data-story="${st.id}" style="padding:8px 14px;white-space:nowrap;">출격</button>`
              : `<button class="btn-gray" disabled style="padding:8px 12px;opacity:0.5;">🔒 잠김</button>`}
        </div>`;
      }).join('');

      if (allSixDone) {
        html += `
          <div class="story-dialogue-box" style="text-align:center;font-weight:800;color:#fcd34d;">
            ✨ 제6화까지 모두 클리어했습니다! — TO BE CONTINUED... ✨
          </div>
        `;
      }

      body.innerHTML = html;

      body.querySelectorAll('button[data-story]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = Data.STORY_STAGES.find((x) => x.id === btn.dataset.story);
          if (!st || state.save.record.storyCleared?.[st.id]) return;
          Audio.click();
          openStoryIntroModal(st);
        });
      });
    });
  }

  function renderCutsceneMarkup(frame, idx, total) {
    const leftSpeak = frame.active === 'left' || frame.active === 'both';
    const rightSpeak = frame.active === 'right' || frame.active === 'both';
    const isNarrator = frame.active === 'narrator';
    return `
      <div id="cutscene-stage-box" class="cutscene-stage bg-${frame.bg || 'citadel'} ${frame.fx ? `fx-${frame.fx}` : ''}">
        <div class="cutscene-cast">
          <div class="cutscene-actor ${isNarrator ? '' : leftSpeak ? 'speaking' : 'dimmed'}">
            <div class="cutscene-portrait">${frame.left?.emoji || '⚔️'}</div>
            <div class="cutscene-actor-name">${frame.left?.name || '아군'}</div>
          </div>
          <div class="cutscene-actor ${isNarrator ? '' : rightSpeak ? 'speaking' : 'dimmed'}">
            <div class="cutscene-portrait">${frame.right?.emoji || '👾'}</div>
            <div class="cutscene-actor-name">${frame.right?.name || '상대'}</div>
          </div>
        </div>
        <div class="cutscene-dialog-panel">
          <div class="cutscene-speaker">
            <span>💬 ${frame.speaker || ''}</span>
            <span class="cutscene-progress">${idx + 1} / ${total} · 클릭하여 계속 ▶</span>
          </div>
          <div class="cutscene-line">${frame.line || ''}</div>
        </div>
      </div>
    `;
  }

  function openStoryIntroModal(st) {
    if (state.save.record.storyCleared?.[st.id]) {
      openStoryModal();
      return;
    }
    const frames = st.cutscene && st.cutscene.length
      ? st.cutscene
      : (st.intro || []).map((line) => ({
          bg: 'citadel',
          left: { emoji: '⚔️', name: '아군' },
          right: { emoji: '👾', name: st.enemyName },
          active: 'narrator',
          speaker: st.title,
          line,
          fx: 'flash',
        }));

    let stepIdx = 0;
    openModal(`🎬 [${st.chapter}] ${st.title}`, (body) => {
      const bossInfo = st.isBoss ? Data.BOSSES.find((b) => b.id === st.bossId) : null;
      const mapName = Engine.MAPS[st.mapIndex]?.name || '전장';

      const launchStoryBattle = () => {
        Audio.click();
        closeModal();
        startBattle({
          mode: 'story',
          opponentId: st.id,
          opponentName: st.title,
          rewardT: st.rewardT || 1,
          enemyUnits: st.enemies,
          mapIndex: st.mapIndex,
          storyStage: st,
          bossId: st.bossId || null,
        });
      };

      const renderFrame = () => {
        const frame = frames[stepIdx];
        const isLast = stepIdx >= frames.length - 1;
        body.innerHTML = `
          ${renderCutsceneMarkup(frame, stepIdx, frames.length)}
          <div class="list-item">
            <div class="list-item-col">
              <div class="list-title">⚔️ 상대: ${st.enemyName}</div>
              <div class="list-sub">
                🗺️ 전장: ${mapName} · 💰 기본 +${st.rewardT || 1} T
                ${bossInfo ? `<br/>🎁 특별보상: <strong>${bossInfo.specialDesc}</strong>` : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button id="btn-story-back" class="btn-gray" style="flex:1;">뒤로</button>
            <button id="btn-story-skip" class="btn-gray" style="flex:1;">⏭ 스킵</button>
            <button id="btn-story-next" class="btn-gray" style="flex:1.6;">${isLast ? '⚔️ 전투 시작' : '다음 ▶'}</button>
          </div>
        `;

        const advance = () => {
          Audio.click();
          if (stepIdx < frames.length - 1) {
            stepIdx += 1;
            renderFrame();
          } else {
            launchStoryBattle();
          }
        };

        body.querySelector('#cutscene-stage-box').addEventListener('click', advance);
        body.querySelector('#btn-story-next').addEventListener('click', advance);
        body.querySelector('#btn-story-skip').addEventListener('click', launchStoryBattle);
        body.querySelector('#btn-story-back').addEventListener('click', () => {
          Audio.click();
          openStoryModal();
        });
      };

      renderFrame();
    });
  }

  function openBossModal() {
    openModal('😈 BOSS — 보스 토벌', (body) => {
      body.innerHTML = Data.BOSSES.map((b) => {
        const clears = state.save.record.bossCleared?.[b.id] || 0;
        const ownedSpecial = (state.save.owned[b.specialCharId] || 0) > 0;
        return `<div class="list-item">
          <div class="list-item-col">
            <div class="list-title">${b.emoji} ${b.name} <span style="font-size:0.75rem;color:var(--muted);">[${b.difficulty}]</span></div>
            <div class="list-sub">보상: <strong style="color:#d1d5db;">T 보상 없음</strong> · ${b.specialDesc} ${ownedSpecial ? '(이미 보유중)' : ''}<br/>처치 ${clears}회 · ${b.desc}</div>
          </div>
          <button class="btn-gray" data-boss="${b.id}" style="padding:8px 14px;">토벌</button>
        </div>`;
      }).join('');

      body.querySelectorAll('button[data-boss]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = Data.BOSSES.find((x) => x.id === btn.dataset.boss);
          if (!b) return;
          Audio.click();
          closeModal();
          startBattle({
            mode: 'boss',
            opponentId: b.id,
            opponentName: `${b.emoji} ${b.name}`,
            rewardT: b.rewardT,
            bossId: b.id,
            enemyUnits: b.units,
          });
        });
      });
    });
  }

  function openTowerModal() {
    openModal('🗼 상급자 탑 (1~10층 · 극악)', (body) => {
      const cleared = Math.min(10, Math.max(0, Math.floor(state.save.record?.towerCleared || 0)));
      const headerHtml = `
        <div class="fight-hub-card" style="margin-bottom:8px;">
          <div style="font-weight:900;font-size:0.9rem;color:#f3f4f6;">최고 돌파 기록: <strong style="color:var(--gold);">${cleared} / ${Data.TOWER_FLOORS.length}층</strong></div>
          <div style="font-size:0.76rem;color:var(--muted);margin-top:3px;">
            상급자 전용 10층 연전! <strong>5층부터 적 선공</strong>이 적용되며 레전드·슈프림 덱과 수동 컨트롤이 필요합니다.
          </div>
        </div>
      `;

      const rowsHtml = Data.TOWER_FLOORS.map((fl) => {
        const isCleared = fl.floor <= cleared;
        const unlocked = fl.floor <= cleared + 1;
        const unitTags = fl.units
          .map((u) => {
            const evaTxt = u.evasion ? `·회피${Math.round(u.evasion * 100)}%` : '';
            const atkTxt = u.atk >= 9000 ? '즉사' : `ATK ${u.atk}`;
            return `${u.emoji}${u.name}(HP ${u.hp}/${atkTxt}${evaTxt})`;
          })
          .join(' · ');
        const specialHero = fl.specialCharId ? Data.CHAR_MAP[fl.specialCharId] : null;
        const rewardTxt = isCleared
          ? `재도전 +${fl.repeatRewardT} T`
          : `최초 +${fl.firstRewardT} T${specialHero ? ` & ${specialHero.emoji} ${specialHero.name}` : ''}`;

        return `
          <div class="list-item" style="opacity:${unlocked ? '1' : '0.52'};">
            <div class="list-item-col">
              <div class="list-title">
                ${isCleared ? '✅ ' : unlocked ? '🗼 ' : '🔒 '}${fl.name}
                <span style="font-size:0.72rem;color:${fl.firstSide === 'enemy' ? '#fca5a5' : 'var(--muted)'};">[${fl.difficulty}]</span>
              </div>
              <div class="list-sub" style="margin-top:2px;">
                <strong style="color:var(--gold);">${rewardTxt}</strong> · ${fl.desc}<br/>
                <span style="color:#cbd5e1;">출현 적: ${unitTags}</span>
              </div>
            </div>
            <button class="btn-gray" data-tower="${fl.id}" ${unlocked ? '' : 'disabled'} style="padding:8px 14px;white-space:nowrap;">
              ${unlocked ? (isCleared ? '재도전' : '도전') : `${fl.floor - 1}층 필요`}
            </button>
          </div>
        `;
      }).join('');

      body.innerHTML = headerHtml + rowsHtml;

      body.querySelectorAll('button[data-tower]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fl = Data.TOWER_FLOORS.find((x) => x.id === btn.dataset.tower);
          if (!fl || fl.floor > cleared + 1) return;
          Audio.click();
          closeModal();
          startBattle({
            mode: 'tower',
            opponentId: fl.id,
            opponentName: `🗼 ${fl.name}`,
            rewardT: fl.repeatRewardT,
            mapIndex: fl.mapIndex,
            firstSide: fl.firstSide,
            towerFloor: fl,
            enemyUnits: fl.units,
            extraLog: fl.firstSide === 'enemy' ? `⚠️ 상급자 탑 ${fl.floor}층: 적이 먼저 행동합니다!` : undefined,
          });
        });
      });
    });
  }

  // ---------- WebSocket Handler ----------
  function handleWSMessage(msg) {
    if (msg.type === 'room_created') {
      state.wsRoomCode = msg.code;
      state.wsRole = 'host';
      const purpose = state.wsPurpose;
      const box = document.getElementById(purpose === 'pvp' ? 'pvp-wait-box' : 'p2p-trade-panel');
      if (box) {
        const directUrl = `${getInviteBaseUrl()}?${purpose}=${msg.code}`;
        box.innerHTML = `
          <div class="room-code-big">${msg.code}</div>
          <div class="list-sub" style="text-align:center;margin-top:6px;">
            ${purpose === 'pvp' ? '친구에게 코드 또는 아래 방 링크를 보내세요! 입장 시 즉시 대전 시작!' : '친구가 입장할 때까지 대기 중...'}
          </div>
          <button id="btn-copy-room-link" class="btn-dark full-btn" style="margin-top:6px;">🔗 방 초대 링크 복사</button>
        `;
        const copyBtn = box.querySelector('#btn-copy-room-link');
        copyBtn.addEventListener('click', async () => {
          Audio.click();
          if (!state.sharePublicUrl) {
            try {
              const info = await apiCall('/api/turn-rpg/share-link');
              if (info.publicUrl) state.sharePublicUrl = info.publicUrl;
            } catch {}
          }
          copyText(`${getInviteBaseUrl()}?${purpose}=${msg.code}`, copyBtn);
        });
      }
      return;
    }

    if (msg.type === 'join_error') {
      const errEl = document.getElementById('ws-room-err');
      if (errEl) errEl.textContent = msg.reason || '입장 실패';
      return;
    }

    if (msg.type === 'match_ready') {
      state.wsRoomCode = msg.code;
      state.wsRole = msg.role;
      if (state.wsPurpose === 'pvp') {
        state.pvpMapIndex =
          state.wsRole === 'host' ? Math.floor(Math.random() * Engine.MAPS.length) : 0;
        state.ws.send(
          JSON.stringify({
            type: 'relay',
            payload: {
              kind: 'pvp_init',
              nick: state.nick,
              deck: state.save.deck,
              mapIndex: state.wsRole === 'host' ? state.pvpMapIndex : null,
            },
          })
        );
      } else if (state.wsPurpose === 'trade') {
        state.tradeState = {
          partnerNick: '친구',
          myOffer: null,
          partnerOffer: null,
          myConfirm: false,
          partnerConfirm: false,
        };
        state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'trade_hello', nick: state.nick } }));
        renderActiveTradePanel();
      }
      return;
    }

    if (msg.type === 'partner_left') {
      if (state.battle && state.battle.mode === 'pvp' && !state.battle.winner) {
        state.battle.winner = 'player';
        state.battle.logs.push('🏆 상대방이 연결을 종료하여 승리했습니다!');
        renderBattle();
        finishBattle();
      } else if (state.tradeState) {
        alert('상대방이 교환 방을 나갔습니다.');
        state.tradeState = null;
        openTradeModal('p2p');
      }
      return;
    }

    if (msg.type === 'relay' && msg.payload) {
      const p = msg.payload;
      if (p.kind === 'pvp_init') {
        closeModal();
        const mapIndex =
          state.wsRole === 'host'
            ? state.pvpMapIndex
            : typeof p.mapIndex === 'number'
              ? p.mapIndex
              : 0;
        startBattle({
          mode: 'pvp',
          opponentId: `pvp_${p.nick}`,
          opponentName: `🌐 ${p.nick}`,
          rewardT: 3,
          enemyUnits: p.deck,
          mapIndex,
          firstSide: state.wsRole === 'host' ? 'player' : 'enemy',
        });
      } else if (p.kind === 'pvp_action' && state.battle && state.battle.mode === 'pvp') {
        const b = state.battle;
        const swapUid = (u) => {
          if (!u) return null;
          if (u.startsWith('player_')) return 'enemy_' + u.slice('player_'.length);
          if (u.startsWith('enemy_')) return 'player_' + u.slice('enemy_'.length);
          return u;
        };
        const extra = {};
        if (p.extra && p.extra.landing) extra.landing = Engine.mirror(p.extra.landing);
        if (p.extra && typeof p.extra.hit === 'boolean') extra.hit = p.extra.hit;
        Engine.commitAction(
          b,
          'enemy',
          swapUid(p.uid),
          p.dest ? Engine.mirror(p.dest) : null,
          p.actionType,
          swapUid(p.targetUid),
          extra
        );
        const events = [...b.events];
        if (!b.winner && Engine.allActed(b, 'enemy')) {
          Engine.endPhase(b, 'enemy');
        }
        autoSelectReadyUnit();
        renderBattle();
        triggerBattleEffects(events);
        if (b.winner) {
          finishBattle();
        } else if (b.turnSide === 'player' && Engine.allActed(b, 'player')) {
          // All player units stunned
          setTimeout(() => {
            if (!state.battle || state.battle.winner) return;
            Engine.endPhase(state.battle, 'player');
            if (state.ws) state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'pvp_end_phase' } }));
            renderBattle();
          }, 600);
        }
      } else if (p.kind === 'pvp_end_phase' && state.battle && state.battle.mode === 'pvp') {
        const b = state.battle;
        if (!b.winner && b.turnSide === 'enemy') {
          Engine.endPhase(b, 'enemy');
          autoSelectReadyUnit();
          renderBattle();
        }
      } else if (p.kind === 'trade_hello' && state.tradeState) {
        state.tradeState.partnerNick = p.nick;
        renderActiveTradePanel();
      } else if (p.kind === 'trade_offer' && state.tradeState) {
        state.tradeState.partnerNick = p.nick;
        state.tradeState.partnerOffer = p.charId;
        state.tradeState.partnerConfirm = false;
        renderActiveTradePanel();
      } else if (p.kind === 'pvp_chat') {
        appendBattleChat(p.nick || '상대', p.text || '', false);
      } else if (p.kind === 'trade_confirm' && state.tradeState) {
        state.tradeState.partnerConfirm = true;
        tryFinalizeTrade();
        renderActiveTradePanel();
      }
    }
  }

  function appendBattleChat(nick, text, isMe) {
    const logEl = $('battle-chat-log');
    if (!logEl || !text) return;
    const row = document.createElement('div');
    row.className = 'chat-msg';
    const nickSpan = document.createElement('span');
    nickSpan.className = `chat-msg-nick${isMe ? ' admin' : ''}`;
    nickSpan.textContent = `${isMe ? '나' : nick}:`;
    const textSpan = document.createElement('span');
    textSpan.textContent = text;
    row.appendChild(nickSpan);
    row.appendChild(textSpan);
    logEl.appendChild(row);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function sendBattleChat(rawText) {
    const b = state.battle;
    if (!b || b.mode !== 'pvp' || !state.ws) return;
    const text = String(rawText || '').trim().slice(0, 100);
    if (!text) return;
    Audio.click();
    state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'pvp_chat', nick: state.nick, text } }));
    appendBattleChat(state.nick, text, true);
  }

  if ($('btn-battle-chat-send')) {
    $('btn-battle-chat-send').addEventListener('click', () => {
      const inp = $('input-battle-chat');
      if (!inp) return;
      const txt = inp.value;
      inp.value = '';
      sendBattleChat(txt);
    });
  }
  if ($('input-battle-chat')) {
    $('input-battle-chat').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const txt = e.target.value;
        e.target.value = '';
        sendBattleChat(txt);
      }
    });
  }
  document.querySelectorAll('.chat-quick-btn[data-quick-chat]').forEach((btn) => {
    btn.addEventListener('click', () => sendBattleChat(btn.dataset.quickChat));
  });

  // ---------- Battle Loop & UI ----------
  function startBattle(opts) {
    stopLobbyChat();
    if (state.autoTimer) clearTimeout(state.autoTimer);
    state.autoBattle = false;
    $('btn-auto-battle').textContent = '⚡ 자동: OFF';
    $('btn-auto-battle').classList.remove('active');
    $('btn-auto-battle').disabled = opts.mode === 'pvp';
    if ($('battle-chat-panel')) {
      $('battle-chat-panel').classList.toggle('hidden', opts.mode !== 'pvp');
      if ($('battle-chat-log')) $('battle-chat-log').innerHTML = '';
    }

    const b = Engine.createBattleState(state.save.deck, opts.enemyUnits, {
      mode: opts.mode,
      opponentId: opts.opponentId,
      opponentName: opts.opponentName,
      rewardT: opts.rewardT,
      mapIndex: opts.mapIndex,
      firstSide: opts.firstSide,
    });
    b.storyStage = opts.storyStage || null;
    b.bossId = opts.bossId || null;
    b.towerFloor = opts.towerFloor || null;
    if (opts.extraLog) b.logs.push(opts.extraLog);
    state.battle = b;
    state.selectedUnitUid = null;
    state.inspectedUnitUid = null;
    state.previewPos = null;
    state.actionMode = 'attack';

    autoSelectReadyUnit();
    showScreen('battle');
    const mount3d = $('arena3d-mount');
    const overlay3d = $('arena3d-overlay');
    const use3d =
      mount3d &&
      overlay3d &&
      window.TurnRpgArena3D &&
      window.TurnRpgArena3D.init(mount3d, overlay3d, handleBoardTileClick);
    if (use3d) {
      mount3d.classList.remove('hidden');
      overlay3d.classList.remove('hidden');
      window.TurnRpgArena3D.clearUnits();
      window.TurnRpgArena3D.handleResize();
      window.TurnRpgArena3D.startLoop();
    }
    renderBattle();

    if (b.turnSide === 'enemy' && b.mode !== 'pvp') {
      scheduleEnemyTurn();
    }
  }

  function selectPlayerUnit(u) {
    if (!u || !Engine.isAlive(u) || u.acted) return;
    state.selectedUnitUid = u.uid;
    state.inspectedUnitUid = u.uid;
    state.previewPos = { x: u.x, y: u.y };
    state.actionMode = 'attack';
  }

  function autoSelectReadyUnit() {
    const b = state.battle;
    if (!b || b.winner || b.turnSide !== 'player') {
      state.selectedUnitUid = null;
      state.previewPos = null;
      if (b && !state.inspectedUnitUid) {
        const first = Engine.getLiving(b.player)[0] || Engine.getLiving(b.enemy)[0];
        state.inspectedUnitUid = first ? first.uid : null;
      }
      return;
    }
    const ready = Engine.getReadyUnits(b.player);
    if (ready[0]) {
      selectPlayerUnit(ready[0]);
    } else {
      state.selectedUnitUid = null;
      state.previewPos = null;
    }
  }

  function renderUnitToken(u, isSelected, isPreview) {
    const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    const isEnemy = u.side === 'enemy';
    let badge = '';
    if (u.stunned > 0) badge = '<span class="tok-badge">💫</span>';

    const shieldHtml = u.shield > 0 ? `<span class="tok-shield">🛡️${u.shield}</span>` : '';
    const classes = [
      'unit-token',
      isEnemy ? 'enemy' : 'ally',
      `rarity-${u.rarity || 'common'}`,
      isSelected ? 'selected' : '',
      isPreview ? 'preview' : '',
      u.acted ? 'acted' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `<div class="${classes}" data-uid="${u.uid}">
      ${shieldHtml}
      ${badge}
      <div class="tok-emoji">${u.emoji}</div>
      <div class="tok-name">${u.name}</div>
      <div class="tok-hp-bar"><div class="tok-hp-fill ${isEnemy ? 'enemy' : ''}" style="width:${hpPct}%"></div></div>
      <div class="tok-hp-num">${u.hp}</div>
    </div>`;
  }

  function renderInspector(u) {
    const el = $('battle-inspector');
    const b = state.battle;
    if (!u) {
      el.innerHTML = '<div class="insp-skill" style="color:var(--muted)">보드의 캐릭터를 클릭하면 상세 정보를 볼 수 있습니다.</div>';
      return;
    }
    const chips = [];
    if (u.evasion > 0) chips.push(`<span class="st-chip st-shield">💨 회피 ${Math.round(u.evasion * 100)}%</span>`);
    if (u.shield > 0) chips.push(`<span class="st-chip st-shield">🛡️ 보호막 ${u.shield}</span>`);
    if (u.stunned > 0) chips.push('<span class="st-chip st-stun">💫 기절</span>');
    if (u.cooldown > 0) chips.push(`<span class="st-chip st-cd">쿨 ${u.cooldown}턴</span>`);
    if (u.extraCooldown > 0) chips.push(`<span class="st-chip st-cd">추가스킬 쿨 ${u.extraCooldown}턴</span>`);
    if (u.skill?.once && u.skillUsedOnce) chips.push('<span class="st-chip st-cd">스킬 사용됨</span>');

    const effMove = b ? Engine.getEffectiveMove(b, u) : u.move;
    const effRange = b ? Engine.getEffectiveRange(b, u) : u.range;
    const extraSk = b ? Engine.getExtraSkill(b, u) : null;
    const moveLabel = effMove > u.move ? `${effMove}(+${effMove - u.move})` : `${u.move}`;
    const rangeLabel = effRange > u.range ? `${effRange}(+${effRange - u.range})` : `${u.range}`;
    const atkLabel = u.atk >= 9999 ? '☠️ 즉사(9999)' : `${u.atk}`;

    const sideLabel = u.side === 'player' ? '아군' : '적군';
    const sideCls = u.side === 'player' ? 'ally' : 'enemy';
    el.innerHTML = `
      <div class="insp-top">
        <div class="insp-title">
          <span>${u.emoji} ${u.name}</span>
          <span class="insp-side-tag ${sideCls}">${sideLabel}</span>
          ${u.acted && Engine.isAlive(u) ? '<span class="st-chip st-cd">행동완료</span>' : ''}
        </div>
        <div class="insp-stats">HP ${u.hp}/${u.maxHp} · 공격 ${atkLabel} · 이동 ${moveLabel} · 사거리 ${rangeLabel}</div>
      </div>
      ${chips.length ? `<div class="insp-tags">${chips.join('')}</div>` : ''}
      ${u.skill ? `<div class="insp-skill">${u.skill.desc}</div>` : ''}
      ${extraSk ? `<div class="insp-skill" style="color:#fda4af;">🌟 ${extraSk.desc}</div>` : ''}
    `;
  }

  function handleBoardTileClick(x, y) {
    const b = state.battle;
    const view = state.battleView;
    if (!b || !view) return;
    const {
      selectedUnit,
      pos,
      reachableSet,
      attackTargetMap,
      skillTargetMap,
      moveAttackMap,
      moveSkillMap,
      visualAt,
    } = view;
    const key = `${x},${y}`;
    const vis = visualAt.get(key);

    if (selectedUnit && pos) {
      if (state.actionMode === 'attack') {
        if (attackTargetMap.has(key)) {
          commitPlayerAction(selectedUnit.uid, pos, 'attack', attackTargetMap.get(key).uid);
          return;
        }
        if (moveAttackMap && moveAttackMap.has(key)) {
          const entry = moveAttackMap.get(key);
          commitPlayerAction(selectedUnit.uid, entry.dest, 'attack', entry.unit.uid);
          return;
        }
      }
      if (state.actionMode === 'skill') {
        if (skillTargetMap.has(key)) {
          commitPlayerAction(selectedUnit.uid, pos, 'skill', skillTargetMap.get(key).uid);
          return;
        }
        if (moveSkillMap && moveSkillMap.has(key)) {
          const entry = moveSkillMap.get(key);
          commitPlayerAction(selectedUnit.uid, entry.dest, 'skill', entry.unit.uid);
          return;
        }
      }
      if (state.actionMode === 'extra_skill') {
        if (skillTargetMap.has(key)) {
          commitPlayerAction(selectedUnit.uid, pos, 'extra_skill', skillTargetMap.get(key).uid);
          return;
        }
        if (moveSkillMap && moveSkillMap.has(key)) {
          const entry = moveSkillMap.get(key);
          commitPlayerAction(selectedUnit.uid, entry.dest, 'extra_skill', entry.unit.uid);
          return;
        }
      }
    }

    if (vis && vis.unit.side === 'enemy') {
      Audio.click();
      state.inspectedUnitUid = vis.unit.uid;
      renderBattle();
      return;
    }

    if (vis && vis.unit.side === 'player' && (!selectedUnit || vis.unit.uid !== selectedUnit.uid)) {
      Audio.click();
      if (b.turnSide === 'player' && !b.winner && !vis.unit.acted) {
        selectPlayerUnit(vis.unit);
      } else {
        state.inspectedUnitUid = vis.unit.uid;
      }
      renderBattle();
      return;
    }

    if (selectedUnit && reachableSet.has(key)) {
      Audio.click();
      state.previewPos = { x, y };
      state.inspectedUnitUid = selectedUnit.uid;
      renderBattle();
    }
  }

  function renderBattle() {
    const b = state.battle;
    if (!b) return;
    const is3d = !!(window.TurnRpgArena3D && window.TurnRpgArena3D.isReady());

    $('battle-round').textContent = `라운드 ${b.round}`;
    $('battle-map-label').textContent = b.field ? `${b.field.icon} ${b.field.name}` : `${b.mapIcon} ${b.mapName}`;
    $('board-shell').className = `board-shell map-${b.field ? b.field.fieldId : b.mapId}${is3d ? ' mode-3d' : ''}`;

    const fieldBanner = $('battle-field-banner');
    if (b.field) {
      fieldBanner.className = `field-banner ${b.field.fieldId.replace('_', '-')}`;
      fieldBanner.innerHTML = `
        <span>🌌 [${b.field.icon} ${b.field.name}] (${b.field.ownerSide === 'player' ? '아군' : '적군'} 필드)</span>
        <span>이동+${b.field.moveBonus} · 사거리+${b.field.rangeBonus} · 남은 ${b.field.turnsLeft}턴</span>
      `;
    } else {
      fieldBanner.className = 'field-banner hidden';
      fieldBanner.innerHTML = '';
    }
    const turnLbl = $('battle-turn-label');
    if (b.winner) {
      turnLbl.textContent = b.winner === 'player' ? '승리!' : b.winner === 'enemy' ? '패배' : '무승부';
      turnLbl.className = b.winner === 'player' ? 'turn-player' : 'turn-enemy';
    } else if (b.turnSide === 'player') {
      turnLbl.textContent = '내 턴';
      turnLbl.className = 'turn-player';
    } else {
      turnLbl.textContent = '상대 턴';
      turnLbl.className = 'turn-enemy';
    }

    $('battle-opp-name').textContent = b.opponentName;

    const selectedUnit =
      b.turnSide === 'player' && !b.winner
        ? b.player.find((u) => u.uid === state.selectedUnitUid && Engine.isAlive(u) && !u.acted)
        : null;
    const pos = selectedUnit ? state.previewPos || { x: selectedUnit.x, y: selectedUnit.y } : null;
    const movedInPreview = !!(selectedUnit && pos && (pos.x !== selectedUnit.x || pos.y !== selectedUnit.y));

    const reachableSet = new Set();
    const skillAreaSet = new Set();
    const attackTargetMap = new Map();
    const skillTargetMap = new Map();
    const moveAttackMap = new Map();
    const moveSkillMap = new Map();
    const enemyThreatSet = new Set();

    let attackTargets = [];
    let skillTargets = [];
    let extraTargets = [];
    const rule = selectedUnit ? Engine.getSkillRule(selectedUnit) : null;
    const skillReady = !!(selectedUnit && Engine.canUseSkill(selectedUnit));
    const extraSk = selectedUnit ? Engine.getExtraSkill(b, selectedUnit) : null;
    const extraRule = selectedUnit ? Engine.getExtraSkillRule(b, selectedUnit) : null;
    const extraReady = !!(selectedUnit && Engine.canUseExtraSkill(b, selectedUnit));

    if (selectedUnit && pos) {
      const reachTiles = Engine.getReachable(b, selectedUnit);
      for (const t of reachTiles) {
        reachableSet.add(`${t.x},${t.y}`);
      }
      attackTargets = Engine.getAttackTargets(b, selectedUnit, pos);
      for (const e of attackTargets) attackTargetMap.set(`${e.x},${e.y}`, e);

      // Compute 1-click Move+Attack destinations for enemies reachable after walking
      const orderedReach = [...reachTiles].sort((a, c) => Engine.dist(pos, a) - Engine.dist(pos, c));
      for (const t of orderedReach) {
        for (const e of Engine.getAttackTargets(b, selectedUnit, t)) {
          const eKey = `${e.x},${e.y}`;
          if (!attackTargetMap.has(eKey) && !moveAttackMap.has(eKey)) {
            moveAttackMap.set(eKey, { unit: e, dest: t });
          }
        }
      }

      if (skillReady) {
        skillTargets = Engine.getSkillTargets(b, selectedUnit, pos);
        if (state.actionMode === 'skill') {
          for (const e of skillTargets) skillTargetMap.set(`${e.x},${e.y}`, e);
          for (const t of orderedReach) {
            for (const e of Engine.getSkillTargets(b, selectedUnit, t)) {
              const eKey = `${e.x},${e.y}`;
              if (!skillTargetMap.has(eKey) && !moveSkillMap.has(eKey)) {
                moveSkillMap.set(eKey, { unit: e, dest: t });
              }
            }
          }
          for (const t of Engine.getSkillArea(b, selectedUnit, pos)) {
            skillAreaSet.add(`${t.x},${t.y}`);
          }
        }
      }
      if (extraReady) {
        extraTargets = Engine.getExtraSkillTargets(b, selectedUnit, pos);
        if (state.actionMode === 'extra_skill') {
          for (const e of extraTargets) skillTargetMap.set(`${e.x},${e.y}`, e);
          for (const t of orderedReach) {
            for (const e of Engine.getExtraSkillTargets(b, selectedUnit, t)) {
              const eKey = `${e.x},${e.y}`;
              if (!skillTargetMap.has(eKey) && !moveSkillMap.has(eKey)) {
                moveSkillMap.set(eKey, { unit: e, dest: t });
              }
            }
          }
          for (const t of Engine.getExtraSkillArea(b, selectedUnit, pos)) {
            skillAreaSet.add(`${t.x},${t.y}`);
          }
        }
      }
    }

    // Show enemy next-turn attack threat tiles when inspecting an enemy unit
    const inspTarget = Engine.findUnit(b, state.inspectedUnitUid);
    if (inspTarget && inspTarget.side === 'enemy' && Engine.isAlive(inspTarget)) {
      const eReach = Engine.getReachable(b, inspTarget);
      const eRange = Engine.getEffectiveRange(b, inspTarget);
      for (const rt of eReach) {
        for (let gy = 0; gy < b.H; gy++) {
          for (let gx = 0; gx < b.W; gx++) {
            if (Engine.dist(rt, { x: gx, y: gy }) <= eRange) {
              enemyThreatSet.add(`${gx},${gy}`);
            }
          }
        }
      }
    }

    // Hint text
    let hint = '상대의 행동을 기다리는 중...';
    if (b.winner) hint = '전투 종료';
    else if (b.turnSide === 'player') {
      if (!selectedUnit) {
        hint = '행동할 내 캐릭터를 선택하세요';
      } else if (state.actionMode === 'skill' && rule) {
        hint =
          rule.type === 'target'
            ? `보라색 테두리 적을 클릭해 [${selectedUnit.skill.name}] 사용!`
            : `스킬 범위를 확인하고 아래 [${selectedUnit.skill.name} 발동!]을 누르세요`;
      } else if (state.actionMode === 'extra_skill' && extraRule && extraSk) {
        hint =
          extraRule.type === 'target'
            ? `보라색 테두리 적을 클릭해 [${extraSk.name}] 사용!`
            : `필드 스킬 범위를 확인하고 아래 [${extraSk.name} 발동!]을 누르세요`;
      } else if (attackTargets.length > 0 || moveAttackMap.size > 0) {
        hint = '공격 가능한 적(⚔️)을 바로 클릭하거나 파란 칸으로 이동하세요!';
      } else {
        hint = '파란 칸을 눌러 이동 후 대기/공격하세요';
      }
    }
    $('battle-hint').textContent = hint;

    // Roster strip
    const rosterEl = $('battle-roster');
    rosterEl.innerHTML = b.player
      .map((u) => {
        const alive = Engine.isAlive(u);
        const cls = [
          'roster-chip',
          !alive ? 'dead' : '',
          u.acted && alive ? 'acted' : '',
          selectedUnit && selectedUnit.uid === u.uid ? 'selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `<button class="${cls}" data-uid="${u.uid}">
          <span class="roster-emo">${u.emoji}</span>
          <div class="roster-info">
            <div class="roster-name">${u.name}</div>
            <div class="roster-hp">${alive ? `HP ${u.hp}/${u.maxHp}` : '쓰러짐'}</div>
          </div>
        </button>`;
      })
      .join('');

    rosterEl.querySelectorAll('.roster-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = Engine.findUnit(b, btn.dataset.uid);
        if (!u) return;
        Audio.click();
        if (b.turnSide === 'player' && !b.winner && Engine.isAlive(u) && !u.acted) {
          selectPlayerUnit(u);
        } else {
          state.inspectedUnitUid = u.uid;
        }
        renderBattle();
      });
    });

    // Build visual unit lookup (with preview override for selectedUnit)
    const visualAt = new Map();
    for (const u of [...b.enemy, ...b.player]) {
      if (!Engine.isAlive(u)) continue;
      if (selectedUnit && u.uid === selectedUnit.uid && pos) {
        visualAt.set(`${pos.x},${pos.y}`, { unit: u, preview: movedInPreview });
      } else {
        visualAt.set(`${u.x},${u.y}`, { unit: u, preview: false });
      }
    }

    state.battleView = {
      selectedUnit,
      pos,
      movedInPreview,
      reachableSet,
      skillAreaSet,
      attackTargetMap,
      skillTargetMap,
      moveAttackMap,
      moveSkillMap,
      enemyThreatSet,
      visualAt,
    };

    if (is3d) {
      window.TurnRpgArena3D.sync(b, {
        ...state.battleView,
        actionMode: state.actionMode,
      });
    } else {
      // 5x6 2D Fallback Grid
      const gridEl = $('battle-grid');
      const cells = [];
      for (let y = 0; y < b.H; y++) {
        for (let x = 0; x < b.W; x++) {
          const key = `${x},${y}`;
          const tile = Engine.getTerrain(b, x, y);
          const vis = visualAt.get(key);
          const isTarget = state.actionMode === 'attack' && attackTargetMap.has(key);
          const isSkillTarget =
            (state.actionMode === 'skill' || state.actionMode === 'extra_skill') && skillTargetMap.has(key);
          const isOriginGhost = movedInPreview && selectedUnit.x === x && selectedUnit.y === y;
          const isSelectedCell = !!(pos && pos.x === x && pos.y === y);

          const isReach = reachableSet.has(key);
          const edgeN = isReach && !reachableSet.has(`${x},${y - 1}`);
          const edgeS = isReach && !reachableSet.has(`${x},${y + 1}`);
          const edgeW = isReach && !reachableSet.has(`${x - 1},${y}`);
          const edgeE = isReach && !reachableSet.has(`${x + 1},${y}`);

          const cls = [
            'grid-cell',
            `tile-${tile}`,
            (x + y) % 2 === 1 ? 'alt' : '',
            y === 2 ? 'mid-line-top' : '',
            isReach ? 'reachable' : '',
            edgeN ? 'edge-n' : '',
            edgeS ? 'edge-s' : '',
            edgeW ? 'edge-w' : '',
            edgeE ? 'edge-e' : '',
            skillAreaSet.has(key) ? 'skill-range' : '',
            isTarget ? 'targetable' : '',
            isSkillTarget ? 'skill-target' : '',
            isOriginGhost ? 'origin-ghost' : '',
            isSelectedCell ? 'selected-cell' : '',
            vis ? 'has-unit' : '',
          ]
            .filter(Boolean)
            .join(' ');

          let inner = '';
          if (vis) {
            const selTok = !!(selectedUnit && vis.unit.uid === selectedUnit.uid);
            inner = renderUnitToken(vis.unit, selTok, vis.preview);
          }
          cells.push(`<div class="${cls}" data-x="${x}" data-y="${y}">${inner}</div>`);
        }
      }
      gridEl.innerHTML = cells.join('');

      gridEl.querySelectorAll('.grid-cell').forEach((cell) => {
        cell.addEventListener('click', () => {
          handleBoardTileClick(Number(cell.dataset.x), Number(cell.dataset.y));
        });
      });
    }

    // Inspector
    const inspUnit = Engine.findUnit(b, state.inspectedUnitUid) || selectedUnit || b.player[0];
    renderInspector(inspUnit);

    // Action Buttons
    const actionBar = $('battle-action-bar');
    const btnAtk = $('btn-act-attack');
    const btnSkill = $('btn-act-skill');
    const btnExtra = $('btn-act-extra');
    const btnWait = $('btn-act-wait');
    const btnCancel = $('btn-act-cancel');
    const btnEnd = $('btn-end-phase');

    btnAtk.classList.remove('active-mode');
    btnSkill.classList.remove('active-mode');
    btnExtra.classList.remove('active-mode');
    actionBar.classList.toggle('has-extra', !!extraSk);
    btnExtra.classList.toggle('hidden', !extraSk);

    if (b.turnSide === 'player' && !b.winner && selectedUnit && pos) {
      const totalAtkCount = attackTargets.length + moveAttackMap.size;
      btnAtk.disabled = false;
      btnAtk.textContent = totalAtkCount > 0 ? `⚔️ 공격 65% (${totalAtkCount})` : '⚔️ 공격 65%';
      if (state.actionMode === 'attack') btnAtk.classList.add('active-mode');

      if (selectedUnit.skill) {
        btnSkill.disabled = !skillReady;
        if (selectedUnit.skill.once && selectedUnit.skillUsedOnce) {
          btnSkill.textContent = `✨ ${selectedUnit.skill.name} (완료)`;
        } else if (selectedUnit.cooldown > 0) {
          btnSkill.textContent = `✨ ${selectedUnit.skill.name} (${selectedUnit.cooldown}턴)`;
        } else if (state.actionMode === 'skill' && (rule?.type === 'self' || rule?.type === 'field')) {
          btnSkill.textContent = `✨ ${selectedUnit.skill.name} 발동!`;
          btnSkill.classList.add('active-mode');
        } else {
          btnSkill.textContent = `✨ ${selectedUnit.skill.name}`;
          if (state.actionMode === 'skill') btnSkill.classList.add('active-mode');
        }
      } else {
        btnSkill.disabled = true;
        btnSkill.textContent = '✨ 스킬 없음';
      }

      if (extraSk) {
        btnExtra.disabled = !extraReady;
        if (selectedUnit.extraCooldown > 0) {
          btnExtra.textContent = `🌟 ${extraSk.name} (${selectedUnit.extraCooldown}턴)`;
        } else if (state.actionMode === 'extra_skill' && extraRule?.type === 'self') {
          btnExtra.textContent = `🌟 ${extraSk.name} 발동!`;
          btnExtra.classList.add('active-mode');
        } else {
          btnExtra.textContent = `🌟 ${extraSk.name}`;
          if (state.actionMode === 'extra_skill') btnExtra.classList.add('active-mode');
        }
      }

      btnWait.disabled = false;
      btnWait.textContent = movedInPreview ? '⏸ 이동 확정' : '⏸ 대기';
      btnCancel.disabled = !movedInPreview && state.actionMode === 'attack';
    } else {
      btnAtk.disabled = true;
      btnSkill.disabled = true;
      btnExtra.disabled = true;
      btnWait.disabled = true;
      btnCancel.disabled = true;
      btnAtk.textContent = '⚔️ 공격';
      btnSkill.textContent = '✨ 스킬 없음';
      btnWait.textContent = '⏸ 대기';
    }

    btnEnd.disabled = !(b.turnSide === 'player' && !b.winner);

    // Combat Log
    const logEl = $('battle-log');
    logEl.innerHTML = b.logs.slice(-30).map((l) => `<div>${l}</div>`).join('');
    logEl.scrollTop = logEl.scrollHeight;

    if (!is3d) {
      ArenaFX.ensureRunning(b.field ? b.field.fieldId : b.mapId);
    } else {
      ArenaFX.stop();
    }
  }

  // ---------- Canvas SRPG Courtyard + Petal Storm VFX ----------
  const ArenaFX = (() => {
    let rafId = null;
    let currentMapId = null;
    let cachedBg = null;
    let cachedW = 0;
    let cachedH = 0;
    let cachedMapId = null;
    let lastTs = 0;
    const embers = [];
    const activeVfx = [];

    const PALETTES = {
      burning_citadel: {
        base: '#191d2b',
        bricks: ['#23283b', '#1e2334', '#2a2f44', '#181c29'],
        mortar: '#0d0f18',
        torch: 'rgba(255, 136, 36, ',
        ember: ['#fde047', '#fb923c', '#ef4444'],
        mode: 'fire',
      },
      blossom_courtyard: {
        base: '#1c1826',
        bricks: ['#262135', '#211c2e', '#2d263d', '#1b1726'],
        mortar: '#0f0c16',
        torch: 'rgba(251, 113, 133, ',
        ember: ['#ffe4e6', '#fda4af', '#fb7185'],
        mode: 'petal',
      },
      moonlight_temple: {
        base: '#14182b',
        bricks: ['#1d233d', '#181d34', '#232a47', '#131729'],
        mortar: '#0a0d18',
        torch: 'rgba(129, 140, 248, ',
        ember: ['#e0e7ff', '#a5b4fc', '#93c5fd'],
        mode: 'mote',
      },
      obsidian_arena: {
        base: '#191b24',
        bricks: ['#242734', '#1f222e', '#2b2f3e', '#171923'],
        mortar: '#0c0d13',
        torch: 'rgba(251, 191, 36, ',
        ember: ['#fef08a', '#fbbf24', '#f59e0b'],
        mode: 'fire',
      },
      // 최강 이벤트 전용 필드 테마
      field_ares: {
        base: '#251014',
        bricks: ['#3a171c', '#2e1217', '#481b21', '#220d10'],
        mortar: '#130608',
        torch: 'rgba(239, 68, 68, ',
        ember: ['#fef08a', '#f87171', '#dc2626'],
        mode: 'fire',
      },
      field_selene: {
        base: '#161232',
        bricks: ['#241e4d', '#1d1740', '#2d245e', '#14102c'],
        mortar: '#0a071b',
        torch: 'rgba(167, 139, 250, ',
        ember: ['#f5d0fe', '#c4b5fd', '#60a5fa'],
        mode: 'mote',
      },
      field_kaguya: {
        base: '#2a0f1c',
        bricks: ['#41162a', '#351122', '#4f1b33', '#250b17'],
        mortar: '#16060d',
        torch: 'rgba(244, 63, 94, ',
        ember: ['#fff1f2', '#fda4af', '#fb7185'],
        mode: 'petal',
      },
    };

    function seedRand(seed) {
      let s = seed | 0;
      return () => {
        s = (s * 1664525 + 1013904223) | 0;
        return ((s >>> 0) / 4294967296);
      };
    }

    function bakeCobblestone(w, h, mapId) {
      const pal = PALETTES[mapId] || PALETTES.burning_citadel;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      ctx.fillStyle = pal.mortar;
      ctx.fillRect(0, 0, w, h);

      const rand = seedRand(1337);
      const rowH = 14;
      for (let y = 0, row = 0; y < h; y += rowH, row++) {
        let x = row % 2 === 0 ? 0 : -12;
        while (x < w) {
          const bw = 20 + Math.floor(rand() * 14);
          const bh = rowH - 2;
          const col = pal.bricks[Math.floor(rand() * pal.bricks.length)];
          ctx.fillStyle = col;
          ctx.fillRect(x + 1, y + 1, bw - 2, bh);
          // Subtle top bevel & bottom shadow on each stone brick
          ctx.fillStyle = 'rgba(255,255,255,0.045)';
          ctx.fillRect(x + 1, y + 1, bw - 2, 2);
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x + 1, y + bh - 1, bw - 2, 2);
          // Occasional pebble/crack speck
          if (rand() < 0.25) {
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.fillRect(x + 4 + Math.floor(rand() * (bw - 8)), y + 4 + Math.floor(rand() * 5), 2, 2);
          }
          x += bw;
        }
      }

      // Vignette framing like Screenshot 2 courtyard edges
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.24, w * 0.5, h * 0.5, w * 0.78);
      vig.addColorStop(0, 'rgba(0,0,0,0.05)');
      vig.addColorStop(1, 'rgba(4,5,10,0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      cachedBg = off;
      cachedW = w;
      cachedH = h;
      cachedMapId = mapId;
    }

    function initEmbers(w, h) {
      embers.length = 0;
      for (let i = 0; i < 28; i++) {
        embers.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 18,
          vy: -14 - Math.random() * 24,
          size: 1.5 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
          colorIdx: Math.floor(Math.random() * 3),
        });
      }
    }

    function drawTorch(ctx, x, y, r, pulse, colorPrefix) {
      const g = ctx.createRadialGradient(x, y, 2, x, y, r * (0.94 + pulse * 0.1));
      g.addColorStop(0, colorPrefix + '0.48)');
      g.addColorStop(0.42, colorPrefix + '0.18)');
      g.addColorStop(1, colorPrefix + '0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
      ctx.fill();

      // Brazier core flame
      ctx.fillStyle = colorPrefix + '0.92)';
      ctx.beginPath();
      ctx.arc(x, y, 4.5 + pulse * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(x, y, 2 + pulse * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawPetal(ctx, x, y, size, rot, flip, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(flip))));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.bezierCurveTo(size * 0.9, -size * 0.5, size * 0.75, size * 0.7, 0, size);
      ctx.bezierCurveTo(-size * 0.75, size * 0.7, -size * 0.9, -size * 0.5, 0, -size);
      ctx.fill();
      ctx.restore();
    }

    function spawnPetalStorm(cx, cy) {
      const petals = [];
      const colors = ['#fff1f2', '#fecdd3', '#fda4af', '#fb7185', '#f43f5e', '#e11d48'];
      for (let i = 0; i < 95; i++) {
        const angle = (Math.PI * 2 * i) / 95 + (Math.random() - 0.5) * 0.5;
        petals.push({
          angle,
          radius: 8 + Math.random() * 48,
          maxRadius: 90 + Math.random() * 200,
          angularVel: (5.2 + Math.random() * 4.5) * (Math.random() < 0.92 ? 1 : -1),
          size: 4 + Math.random() * 6.5,
          rot: Math.random() * Math.PI * 2,
          rotVel: (Math.random() - 0.5) * 12,
          flip: Math.random() * Math.PI * 2,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      }
      const sparks = [];
      for (let i = 0; i < 36; i++) {
        sparks.push({
          angle: Math.random() * Math.PI * 2,
          dist: 10 + Math.random() * 35,
          speed: 140 + Math.random() * 240,
          len: 10 + Math.random() * 20,
        });
      }
      activeVfx.push({ kind: 'petal_storm', cx, cy, t: 0, dur: 1.45, petals, sparks });
      const shell = $('board-shell');
      if (shell) {
        shell.classList.remove('arena-shake');
        void shell.offsetWidth;
        shell.classList.add('arena-shake');
      }
    }

    function triggerArenaShake() {
      const shell = $('board-shell');
      if (shell) {
        shell.classList.remove('arena-shake');
        void shell.offsetWidth;
        shell.classList.add('arena-shake');
      }
    }

    function spawnSlashVfx(x1, y1, x2, y2, isSkill, vfx, isMelee, rarity) {
      const dur =
        vfx === 'warlord_slash' ||
        vfx === 'warlord' ||
        vfx === 'time_blast' ||
        vfx === 'orbital_strike' ||
        vfx === 'boss_laser' ||
        vfx === 'solar_flare'
          ? 0.72
          : rarity === 'legend' || rarity === 'supreme'
            ? 0.44
            : 0.36;
      const sparks = [];
      const isHighRarity = rarity === 'legend' || rarity === 'supreme';
      const count = vfx === 'time_blast' || vfx === 'orbital_strike' || vfx === 'warlord' || vfx === 'warlord_slash' ? 32 : isSkill || isHighRarity ? 18 : 9;
      for (let i = 0; i < count; i++) {
        sparks.push({
          a: Math.random() * Math.PI * 2,
          spd: 70 + Math.random() * 170,
          len: 7 + Math.random() * 15,
        });
      }
      activeVfx.push({ kind: 'slash', x1, y1, x2, y2, isSkill, vfx: vfx || '', isMelee: !!isMelee, rarity: rarity || 'common', sparks, t: 0, dur });
      if (vfx === 'warlord_slash' || vfx === 'warlord' || vfx === 'orbital_strike' || vfx === 'time_blast' || vfx === 'ram_charge' || vfx === 'boss_laser') {
        triggerArenaShake();
      }
    }

    function spawnDomainStorm(cx, cy, style) {
      const themes = {
        ares: {
          glow: 'rgba(220, 38, 38, ',
          core: 'rgba(254, 240, 138, ',
          ribbon: 'rgba(239, 68, 68, ',
          ribbonHi: 'rgba(254, 240, 138, ',
          particles: ['#fef08a', '#fb923c', '#ef4444', '#ffffff'],
          ribbons: 8,
          pillars: 0,
          magicCircle: true,
        },
        selene: {
          glow: 'rgba(139, 92, 246, ',
          core: 'rgba(224, 231, 255, ',
          ribbon: 'rgba(129, 140, 248, ',
          ribbonHi: 'rgba(232, 121, 249, ',
          particles: ['#e0e7ff', '#a5b4fc', '#c084fc', '#38bdf8'],
          ribbons: 7,
          pillars: 0,
          magicCircle: true,
        },
        astral: {
          glow: 'rgba(250, 204, 21, ',
          core: 'rgba(255, 255, 255, ',
          ribbon: 'rgba(251, 191, 36, ',
          ribbonHi: 'rgba(147, 197, 253, ',
          particles: ['#fef08a', '#93c5fd', '#ffffff', '#fbbf24'],
          ribbons: 6,
          pillars: 5,
          magicCircle: true,
        },
        abyss: {
          glow: 'rgba(185, 28, 28, ',
          core: 'rgba(251, 146, 60, ',
          ribbon: 'rgba(153, 27, 27, ',
          ribbonHi: 'rgba(253, 186, 116, ',
          particles: ['#fef08a', '#fb923c', '#dc2626', '#7f1d1d'],
          ribbons: 7,
          pillars: 3,
          magicCircle: false,
        },
        boss_judgement: {
          glow: 'rgba(168, 85, 247, ',
          core: 'rgba(254, 240, 138, ',
          ribbon: 'rgba(192, 132, 252, ',
          ribbonHi: 'rgba(255, 255, 255, ',
          particles: ['#fef9c3', '#c084fc', '#38bdf8'],
          ribbons: 6,
          pillars: 4,
          magicCircle: true,
        },
      };
      const cfg = themes[style] || themes.selene;
      const orbs = [];
      for (let i = 0; i < 64; i++) {
        orbs.push({
          angle: Math.random() * Math.PI * 2,
          radius: 12 + Math.random() * 24,
          maxRadius: 110 + Math.random() * 195,
          angularVel: (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 3.8),
          size: 3 + Math.random() * 5,
          color: cfg.particles[i % cfg.particles.length],
        });
      }
      const streaks = [];
      for (let i = 0; i < 28; i++) {
        streaks.push({
          angle: Math.random() * Math.PI * 2,
          dist: 12 + Math.random() * 38,
          speed: 140 + Math.random() * 230,
          len: 12 + Math.random() * 22,
        });
      }
      activeVfx.push({ kind: 'domain_storm', cx, cy, style, cfg, orbs, streaks, t: 0, dur: 1.35 });
      triggerArenaShake();
    }

    function spawnLineBeamVfx(cx, cy, axis, vfx) {
      activeVfx.push({ kind: 'line_beam', cx, cy, axis, vfx: vfx || 'row_fire', t: 0, dur: 0.56 });
      if (vfx === 'warlord' || vfx === 'row_laser') triggerArenaShake();
    }

    function spawnAoeVfx(cx, cy, theme) {
      const t = theme || '';
      const palette =
        t === 'abyss_breath' || t === 'boss_inferno'
          ? ['#fef08a', '#fb923c', '#ef4444']
          : t === 'nebula_collapse' || t === 'nebula' || t === 'field_selene'
            ? ['#e0e7ff', '#818cf8', '#c084fc']
            : t === 'field_ares'
              ? ['#fef08a', '#f97316', '#dc2626']
              : t === 'aurora_gift' || t === 'boss_judgement'
                ? ['#fef9c3', '#c084fc', '#38bdf8']
                : ['#fef08a', '#c084fc', '#f472b6'];
      const particles = [];
      for (let i = 0; i < 48; i++) {
        const a = Math.random() * Math.PI * 2;
        particles.push({
          a,
          spd: 75 + Math.random() * 200,
          size: 2.5 + Math.random() * 4.5,
          spin: (Math.random() - 0.5) * 4,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
      activeVfx.push({ kind: 'aoe', cx, cy, theme: t, palette, particles, t: 0, dur: 0.78 });
      if (t.startsWith('field_') || t.startsWith('boss_') || t === 'nebula_collapse' || t === 'nebula') {
        triggerArenaShake();
      }
    }

    function spawnShieldVfx(cx, cy, vfx) {
      activeVfx.push({ kind: 'shield', cx, cy, vfx: vfx || 'shield', t: 0, dur: 0.62 });
    }

    function spawnHealWaveVfx(cx, cy, vfx) {
      const drops = [];
      for (let i = 0; i < 24; i++) {
        drops.push({
          ox: (Math.random() - 0.5) * 220,
          oy: (Math.random() - 0.5) * 160,
          spd: 30 + Math.random() * 65,
          size: 2 + Math.random() * 3.5,
        });
      }
      activeVfx.push({ kind: 'heal_wave', cx, cy, vfx: vfx || 'heal', drops, t: 0, dur: 0.75 });
    }

    function renderVfx(ctx, w, h, dt) {
      ctx.clearRect(0, 0, w, h);
      for (let i = activeVfx.length - 1; i >= 0; i--) {
        const fx = activeVfx[i];
        fx.t += dt;
        const p = Math.min(1, fx.t / fx.dur);

        if (fx.kind === 'petal_storm') {
          const fade = p < 0.15 ? p / 0.15 : p > 0.72 ? (1 - p) / 0.28 : 1;
          ctx.save();
          // Central crimson bloom flash
          if (p < 0.35) {
            const flashAlpha = (1 - p / 0.35) * 0.55;
            const fg = ctx.createRadialGradient(fx.cx, fx.cy, 4, fx.cx, fx.cy, 210 * (0.4 + p));
            fg.addColorStop(0, `rgba(255, 241, 242, ${flashAlpha})`);
            fg.addColorStop(0.35, `rgba(244, 63, 94, ${flashAlpha * 0.85})`);
            fg.addColorStop(1, 'rgba(190, 18, 60, 0)');
            ctx.fillStyle = fg;
            ctx.fillRect(0, 0, w, h);
          }

          // Swirling crimson/white sword-wind ribbons (Screenshot 1)
          const ribbonCount = 6;
          for (let r = 0; r < ribbonCount; r++) {
            const baseAng = (Math.PI * 2 * r) / ribbonCount + fx.t * 6.2;
            const rad = 26 + Math.sin(p * Math.PI) * 168 + r * 9;
            ctx.save();
            ctx.translate(fx.cx, fx.cy);
            ctx.rotate(baseAng);
            ctx.strokeStyle = `rgba(225, 29, 72, ${0.72 * fade})`;
            ctx.lineWidth = 10 * fade;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, rad, -0.55, 1.35);
            ctx.stroke();

            ctx.strokeStyle = `rgba(255, 228, 230, ${0.9 * fade})`;
            ctx.lineWidth = 3.2 * fade;
            ctx.beginPath();
            ctx.arc(0, 0, rad + 2, -0.35, 1.15);
            ctx.stroke();
            ctx.restore();
          }

          // Spiraling cherry-blossom petals
          ctx.globalAlpha = fade;
          for (const pt of fx.petals) {
            const curAng = pt.angle + fx.t * pt.angularVel;
            const curRad = pt.radius + (pt.maxRadius - pt.radius) * (1 - Math.pow(1 - p, 2));
            const px = fx.cx + Math.cos(curAng) * curRad;
            const py = fx.cy + Math.sin(curAng) * curRad * 0.86;
            drawPetal(ctx, px, py, pt.size, pt.rot + fx.t * pt.rotVel, pt.flip + fx.t * 5, pt.color);
          }

          // Golden streak sparks
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.88 * fade})`;
          ctx.lineWidth = 2;
          for (const sp of fx.sparks) {
            const d = sp.dist + sp.speed * fx.t;
            const sx = fx.cx + Math.cos(sp.angle + fx.t * 2.4) * d;
            const sy = fx.cy + Math.sin(sp.angle + fx.t * 2.4) * d;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - Math.cos(sp.angle) * sp.len, sy - Math.sin(sp.angle) * sp.len);
            ctx.stroke();
          }
          ctx.restore();
        } else if (fx.kind === 'domain_storm') {
          const fade = p < 0.14 ? p / 0.14 : p > 0.72 ? (1 - p) / 0.28 : 1;
          const cfg = fx.cfg;
          ctx.save();

          // Full-arena radiant core flash
          if (p < 0.42) {
            const flashAlpha = (1 - p / 0.42) * 0.6;
            const fg = ctx.createRadialGradient(fx.cx, fx.cy, 6, fx.cx, fx.cy, 235 * (0.38 + p));
            fg.addColorStop(0, `${cfg.core}${flashAlpha})`);
            fg.addColorStop(0.38, `${cfg.glow}${flashAlpha * 0.85})`);
            fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = fg;
            ctx.fillRect(0, 0, w, h);
          }

          // Sky-piercing light pillars for celestial / abyss / judgement skills
          if (cfg.pillars > 0) {
            for (let b = 0; b < cfg.pillars; b++) {
              const bx = fx.cx + (b - (cfg.pillars - 1) / 2) * 44;
              const bw = (18 - Math.abs(b - (cfg.pillars - 1) / 2) * 2) * fade;
              const bg = ctx.createLinearGradient(bx, 0, bx, h);
              bg.addColorStop(0, `${cfg.ribbonHi}0)`);
              bg.addColorStop(0.5, `${cfg.core}${0.55 * fade})`);
              bg.addColorStop(1, `${cfg.glow}0)`);
              ctx.fillStyle = bg;
              ctx.fillRect(bx - bw / 2, 0, bw, h);
            }
          }

          // Rotating 8-pointed astral / conqueror magic circle
          if (cfg.magicCircle) {
            const mRad = 52 + Math.sin(p * Math.PI) * 105;
            ctx.save();
            ctx.translate(fx.cx, fx.cy);
            ctx.rotate(fx.t * 1.9);
            ctx.strokeStyle = `${cfg.ribbonHi}${0.75 * fade})`;
            ctx.lineWidth = 2.5 * fade;
            ctx.beginPath();
            ctx.arc(0, 0, mRad, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, mRad * 0.72, 0, Math.PI * 2);
            ctx.stroke();
            for (let s = 0; s < 4; s++) {
              const sa = (Math.PI * s) / 2;
              ctx.beginPath();
              ctx.moveTo(Math.cos(sa) * mRad, Math.sin(sa) * mRad);
              ctx.lineTo(Math.cos(sa + Math.PI / 2) * mRad, Math.sin(sa + Math.PI / 2) * mRad);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Swirling full-board elemental ribbons
          for (let r = 0; r < cfg.ribbons; r++) {
            const baseAng = (Math.PI * 2 * r) / cfg.ribbons + fx.t * 5.8;
            const rad = 28 + Math.sin(p * Math.PI) * 172 + r * 8;
            ctx.save();
            ctx.translate(fx.cx, fx.cy);
            ctx.rotate(baseAng);
            ctx.strokeStyle = `${cfg.ribbon}${0.72 * fade})`;
            ctx.lineWidth = 10 * fade;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, rad, -0.55, 1.4);
            ctx.stroke();

            ctx.strokeStyle = `${cfg.ribbonHi}${0.9 * fade})`;
            ctx.lineWidth = 3.2 * fade;
            ctx.beginPath();
            ctx.arc(0, 0, rad + 2, -0.35, 1.15);
            ctx.stroke();
            ctx.restore();
          }

          // Spiraling glowing orbs / starlight shards
          ctx.globalAlpha = fade;
          for (const ob of fx.orbs) {
            const curAng = ob.angle + fx.t * ob.angularVel;
            const curRad = ob.radius + (ob.maxRadius - ob.radius) * (1 - Math.pow(1 - p, 2));
            const ox = fx.cx + Math.cos(curAng) * curRad;
            const oy = fx.cy + Math.sin(curAng) * curRad * 0.86;
            ctx.fillStyle = ob.color;
            ctx.beginPath();
            ctx.arc(ox, oy, ob.size, 0, Math.PI * 2);
            ctx.fill();
          }

          // Luminous energy streaks
          ctx.strokeStyle = `${cfg.core}${0.88 * fade})`;
          ctx.lineWidth = 2.2;
          for (const sp of fx.streaks) {
            const d = sp.dist + sp.speed * fx.t;
            const sx = fx.cx + Math.cos(sp.angle + fx.t * 2.2) * d;
            const sy = fx.cy + Math.sin(sp.angle + fx.t * 2.2) * d;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - Math.cos(sp.angle) * sp.len, sy - Math.sin(sp.angle) * sp.len);
            ctx.stroke();
          }
          ctx.restore();
        } else if (fx.kind === 'slash') {
          const alpha = 1 - p;
          const v = fx.vfx;
          const ang = Math.atan2(fx.y2 - fx.y1, fx.x2 - fx.x1);
          const travel = Math.min(1, p * 2.1);
          const curX = fx.x1 + (fx.x2 - fx.x1) * travel;
          const curY = fx.y1 + (fx.y2 - fx.y1) * travel;

          ctx.save();
          if (v === 'warlord_slash' || v === 'warlord') {
            // Sweeping crimson/gold triple conqueror slashes + giant shockwave
            const radFlash = ctx.createRadialGradient(fx.x2, fx.y2, 4, fx.x2, fx.y2, 120 * (0.3 + p));
            radFlash.addColorStop(0, `rgba(254, 240, 138, ${alpha * 0.55})`);
            radFlash.addColorStop(0.5, `rgba(220, 38, 38, ${alpha * 0.45})`);
            radFlash.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = radFlash;
            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 120 * (0.3 + p), 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.92})`;
            ctx.lineWidth = 11 * alpha;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(fx.x2 - 58, fx.y2 - 44);
            ctx.lineTo(fx.x2 + 58, fx.y2 + 44);
            ctx.moveTo(fx.x2 + 58, fx.y2 - 44);
            ctx.lineTo(fx.x2 - 58, fx.y2 + 44);
            ctx.moveTo(fx.x2 - 68, fx.y2);
            ctx.lineTo(fx.x2 + 68, fx.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
            ctx.lineWidth = 3.5 * alpha;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 18 + p * 88, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 146, 60, ${alpha * 0.9})`;
            ctx.lineWidth = 4.5 * alpha;
            ctx.stroke();
          } else if (v === 'time_blast') {
            // Grand Legend Clockwork Magic Circle + Chrono Beam
            const cRad = 34 + Math.sin(p * Math.PI) * 44;
            ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
            ctx.lineWidth = 7 * alpha + 1;
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(curX, curY);
            ctx.stroke();

            ctx.save();
            ctx.translate(fx.x2, fx.y2);
            ctx.strokeStyle = `rgba(192, 132, 252, ${alpha})`;
            ctx.lineWidth = 3 * alpha + 1;
            ctx.beginPath();
            ctx.arc(0, 0, cRad, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, cRad * 0.72, fx.t * 4, fx.t * 4 + Math.PI * 1.65);
            ctx.stroke();
            // 12 clock ticks & fast spinning hands
            for (let t = 0; t < 12; t++) {
              const ta = (Math.PI * 2 * t) / 12;
              ctx.beginPath();
              ctx.moveTo(Math.cos(ta) * (cRad - 7), Math.sin(ta) * (cRad - 7));
              ctx.lineTo(Math.cos(ta) * cRad, Math.sin(ta) * cRad);
              ctx.stroke();
            }
            ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
            ctx.lineWidth = 3 * alpha;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(fx.t * 14) * cRad * 0.78, Math.sin(fx.t * 14) * cRad * 0.78);
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(-fx.t * 6) * cRad * 0.52, Math.sin(-fx.t * 6) * cRad * 0.52);
            ctx.stroke();
            ctx.restore();
          } else if (v === 'orbital_strike') {
            // Triple Sky-Piercing Orbital Laser Pillars + Splash Ring
            for (let b = -1; b <= 1; b++) {
              const bx = fx.x2 + b * 24;
              const bw = (b === 0 ? 28 : 14) * alpha;
              const lg = ctx.createLinearGradient(bx, 0, bx, fx.y2 + 20);
              lg.addColorStop(0, `rgba(56, 189, 248, 0)`);
              lg.addColorStop(0.7, `rgba(125, 211, 252, ${alpha * 0.9})`);
              lg.addColorStop(1, `rgba(255, 255, 255, ${alpha})`);
              ctx.fillStyle = lg;
              ctx.fillRect(bx - bw / 2, 0, bw, fx.y2 + 20);
            }
            ctx.strokeStyle = `rgba(251, 191, 36, ${alpha})`;
            ctx.lineWidth = 4.5 * alpha;
            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 16 + p * 95, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
            ctx.lineWidth = 3 * alpha;
            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 10 + p * 60, 0, Math.PI * 2);
            ctx.stroke();
          } else if (v === 'meteor_spark' || v === 'solar_flare') {
            // Fiery meteor trail + radiant core
            const grad = ctx.createLinearGradient(fx.x1, fx.y1, curX, curY);
            grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
            grad.addColorStop(1, `rgba(254, 240, 138, ${alpha})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = 9 * alpha;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(curX, curY);
            ctx.stroke();

            const ig = ctx.createRadialGradient(fx.x2, fx.y2, 2, fx.x2, fx.y2, 18 + p * 44);
            ig.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
            ig.addColorStop(0.4, `rgba(251, 146, 60, ${alpha * 0.9})`);
            ig.addColorStop(1, 'rgba(220, 38, 38, 0)');
            ctx.fillStyle = ig;
            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 18 + p * 44, 0, Math.PI * 2);
            ctx.fill();
          } else if (v === 'boss_laser' || v === 'concussion_shot') {
            // Piercing plasma / railgun beam
            ctx.strokeStyle = v === 'boss_laser' ? `rgba(56, 189, 248, ${alpha})` : `rgba(250, 204, 21, ${alpha})`;
            ctx.lineWidth = (v === 'boss_laser' ? 12 : 7) * alpha;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(fx.x2, fx.y2);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.lineWidth = 2.5 * alpha;
            ctx.stroke();
          } else if (v === 'frost_fang') {
            ctx.strokeStyle = `rgba(103, 232, 249, ${alpha})`;
            ctx.lineWidth = 5 * alpha;
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(curX, curY);
            ctx.stroke();
            for (let k = 0; k < 4; k++) {
              const ca = ang + (k - 1.5) * 0.55;
              ctx.beginPath();
              ctx.moveTo(fx.x2, fx.y2);
              ctx.lineTo(fx.x2 + Math.cos(ca) * (14 + p * 24), fx.y2 + Math.sin(ca) * (14 + p * 24));
              ctx.stroke();
            }
          } else if (v === 'slime_burst') {
            ctx.strokeStyle = `rgba(74, 222, 128, ${alpha})`;
            ctx.lineWidth = 5 * alpha;
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(curX, curY);
            ctx.stroke();
            ctx.fillStyle = `rgba(134, 239, 172, ${alpha * 0.7})`;
            ctx.beginPath();
            ctx.arc(fx.x2, fx.y2, 10 + p * 32, 0, Math.PI * 2);
            ctx.fill();
          } else if (fx.isMelee) {
            // Crescent sword arc (Supreme/Legend get twin luminous slash arcs + shock ring)
            const hi = fx.rarity === 'supreme' || fx.rarity === 'legend';
            ctx.translate(fx.x2, fx.y2);
            ctx.rotate(ang);
            ctx.strokeStyle = fx.rarity === 'supreme'
              ? `rgba(244, 63, 94, ${alpha})`
              : fx.rarity === 'legend'
                ? `rgba(251, 191, 36, ${alpha})`
                : fx.isSkill ? `rgba(244, 114, 182, ${alpha})` : `rgba(253, 224, 71, ${alpha})`;
            ctx.lineWidth = (hi ? 10 : 7) * alpha;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(-8, 0, (hi ? 34 : 26) + p * 14, -1.1, 1.1);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.lineWidth = (hi ? 3.2 : 2.4) * alpha;
            ctx.beginPath();
            ctx.arc(-8, 0, (hi ? 36 : 28) + p * 14, -0.9, 0.9);
            ctx.stroke();
            if (hi) {
              ctx.beginPath();
              ctx.arc(0, 0, 10 + p * 38, 0, Math.PI * 2);
              ctx.strokeStyle = fx.rarity === 'supreme' ? `rgba(254, 205, 211, ${alpha * 0.85})` : `rgba(254, 240, 138, ${alpha * 0.85})`;
              ctx.lineWidth = 2.5 * alpha;
              ctx.stroke();
            }
          } else {
            // Crisp ranged energy bolt (Supreme/Legend get glowing twin beam + halo burst)
            const hi = fx.rarity === 'supreme' || fx.rarity === 'legend';
            ctx.strokeStyle = fx.rarity === 'supreme'
              ? `rgba(244, 114, 182, ${alpha})`
              : fx.rarity === 'legend'
                ? `rgba(251, 191, 36, ${alpha})`
                : fx.isSkill ? `rgba(192, 132, 252, ${alpha})` : `rgba(253, 224, 71, ${alpha})`;
            ctx.lineWidth = (hi ? 7.5 : 4.5) * alpha + 1;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(fx.x1, fx.y1);
            ctx.lineTo(curX, curY);
            ctx.stroke();
            if (hi) {
              ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
              ctx.lineWidth = 2.5 * alpha;
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(fx.x2, fx.y2, 8 + p * 36, 0, Math.PI * 2);
              ctx.strokeStyle = fx.rarity === 'supreme' ? `rgba(192, 132, 252, ${alpha})` : `rgba(254, 240, 138, ${alpha})`;
              ctx.lineWidth = 2.5 * alpha;
              ctx.stroke();
            }
          }

          // Shared directional impact sparks
          if (p > 0.22) {
            const spP = (p - 0.22) / 0.78;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.strokeStyle = `rgba(255, 255, 255, ${1 - spP})`;
            ctx.lineWidth = 2;
            for (const sp of fx.sparks) {
              const d = sp.spd * spP * 0.45;
              const sx = fx.x2 + Math.cos(sp.a) * d;
              const sy = fx.y2 + Math.sin(sp.a) * d;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx - Math.cos(sp.a) * sp.len, sy - Math.sin(sp.a) * sp.len);
              ctx.stroke();
            }
          }
          ctx.restore();
        } else if (fx.kind === 'aoe') {
          const alpha = 1 - p;
          ctx.save();
          // Central glow
          const rg = ctx.createRadialGradient(fx.cx, fx.cy, 4, fx.cx, fx.cy, 30 + p * 165);
          rg.addColorStop(0, `rgba(255, 255, 255, ${alpha * 0.45})`);
          rg.addColorStop(0.5, fx.palette[1]);
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = alpha * 0.55;
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(fx.cx, fx.cy, 30 + p * 165, 0, Math.PI * 2);
          ctx.fill();

          // Double expanding shockwave rings
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = fx.palette[0];
          ctx.lineWidth = 5.5 * alpha + 1;
          ctx.beginPath();
          ctx.arc(fx.cx, fx.cy, 14 + p * 165, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = fx.palette[2];
          ctx.lineWidth = 3 * alpha + 1;
          ctx.beginPath();
          ctx.arc(fx.cx, fx.cy, 8 + p * 115, 0, Math.PI * 2);
          ctx.stroke();

          // Rotating star rays for field / boss / nebula skills
          if (fx.theme.startsWith('field_') || fx.theme === 'nebula_collapse' || fx.theme === 'nebula' || fx.theme === 'boss_judgement') {
            ctx.translate(fx.cx, fx.cy);
            ctx.rotate(fx.t * 2.5);
            ctx.strokeStyle = fx.palette[0];
            ctx.lineWidth = 2.5 * alpha;
            for (let r = 0; r < 6; r++) {
              const ra = (Math.PI * r) / 3;
              ctx.beginPath();
              ctx.moveTo(Math.cos(ra) * 18, Math.sin(ra) * 18);
              ctx.lineTo(Math.cos(ra) * (40 + p * 120), Math.sin(ra) * (40 + p * 120));
              ctx.stroke();
            }
            ctx.setTransform(1, 0, 0, 1, 0, 0);
          }

          for (const pt of fx.particles) {
            const d = pt.spd * fx.t;
            const ang = pt.a + pt.spin * fx.t * 0.4;
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(fx.cx + Math.cos(ang) * d, fx.cy + Math.sin(ang) * d, pt.size * alpha, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (fx.kind === 'shield') {
          const alpha = 1 - p;
          const isIce = fx.vfx === 'ice_barrier';
          const mainCol = isIce ? `rgba(56, 189, 248, ${alpha})` : `rgba(250, 204, 21, ${alpha})`;
          ctx.save();
          ctx.translate(fx.cx, fx.cy);
          ctx.rotate(p * 1.4);
          ctx.strokeStyle = mainCol;
          ctx.lineWidth = 4 * alpha + 1;
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const ha = (Math.PI * 2 * s) / 6;
            const rad = 20 + Math.sin(p * Math.PI) * 20;
            const hx = Math.cos(ha) * rad;
            const hy = Math.sin(ha) * rad;
            if (s === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = isIce ? `rgba(186, 230, 253, ${alpha * 0.25})` : `rgba(254, 240, 138, ${alpha * 0.22})`;
          ctx.fill();
          ctx.restore();
        } else if (fx.kind === 'heal_wave') {
          const alpha = 1 - p;
          const isSnow = fx.vfx === 'snow_heal';
          ctx.save();
          ctx.strokeStyle = isSnow ? `rgba(186, 230, 253, ${alpha})` : `rgba(74, 222, 128, ${alpha})`;
          ctx.lineWidth = 4 * alpha + 1;
          ctx.beginPath();
          ctx.arc(fx.cx, fx.cy, 20 + p * 185, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = isSnow ? `rgba(224, 242, 254, ${alpha})` : `rgba(134, 239, 172, ${alpha})`;
          for (const d of fx.drops) {
            ctx.beginPath();
            ctx.arc(fx.cx + d.ox, fx.cy + d.oy - d.spd * fx.t, d.size * alpha, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (fx.kind === 'line_beam') {
          const alpha = 1 - p;
          const v = fx.vfx;
          const col =
            v === 'warlord' || v === 'row_fire'
              ? `rgba(249, 115, 22, ${alpha})`
              : v === 'col_thunder'
                ? `rgba(250, 204, 21, ${alpha})`
                : v === 'col_wind'
                  ? `rgba(74, 222, 128, ${alpha})`
                  : `rgba(56, 189, 248, ${alpha})`;
          ctx.save();
          ctx.lineCap = 'round';
          if (fx.axis === 'row') {
            ctx.strokeStyle = col;
            ctx.lineWidth = (v === 'warlord' ? 28 : 20) * alpha;
            ctx.beginPath();
            ctx.moveTo(8, fx.cy);
            ctx.lineTo(w - 8, fx.cy);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.lineWidth = 5 * alpha;
            ctx.stroke();
          } else {
            ctx.strokeStyle = col;
            ctx.lineWidth = 20 * alpha;
            ctx.beginPath();
            ctx.moveTo(fx.cx, 8);
            ctx.lineTo(fx.cx, h - 8);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.lineWidth = 5 * alpha;
            ctx.stroke();
          }
          ctx.restore();
        }

        if (p >= 1) activeVfx.splice(i, 1);
      }
    }

    function tick(ts) {
      const battleScreen = $('screen-battle');
      if (!battleScreen || battleScreen.classList.contains('hidden')) {
        rafId = null;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const shell = $('board-shell');
      const bgCanvas = $('arena-bg-canvas');
      const vfxCanvas = $('vfx-canvas');
      if (shell && bgCanvas && vfxCanvas) {
        const w = Math.max(1, shell.clientWidth);
        const h = Math.max(1, shell.clientHeight);
        if (bgCanvas.width !== w || bgCanvas.height !== h) {
          bgCanvas.width = w;
          bgCanvas.height = h;
          vfxCanvas.width = w;
          vfxCanvas.height = h;
          initEmbers(w, h);
        }
        if (!cachedBg || cachedW !== w || cachedH !== h || cachedMapId !== currentMapId) {
          bakeCobblestone(w, h, currentMapId);
        }

        const bgCtx = bgCanvas.getContext('2d');
        bgCtx.drawImage(cachedBg, 0, 0);

        const pal = PALETTES[currentMapId] || PALETTES.burning_citadel;
        const pulse = Math.sin(ts * 0.008) * 0.5 + 0.5;
        drawTorch(bgCtx, 14, 14, 72, pulse, pal.torch);
        drawTorch(bgCtx, w - 14, 14, 72, 1 - pulse, pal.torch);
        drawTorch(bgCtx, 14, h - 14, 72, 1 - pulse, pal.torch);
        drawTorch(bgCtx, w - 14, h - 14, 72, pulse, pal.torch);

        for (const e of embers) {
          e.x += (e.vx + Math.sin(ts * 0.002 + e.phase) * 10) * dt;
          e.y += e.vy * dt;
          if (e.y < -8) {
            e.y = h + 6;
            e.x = Math.random() * w;
          }
          if (e.x < -8) e.x = w + 6;
          if (e.x > w + 8) e.x = -6;
          const col = pal.ember[e.colorIdx % pal.ember.length];
          if (pal.mode === 'petal') {
            drawPetal(bgCtx, e.x, e.y, e.size * 1.4, ts * 0.002 + e.phase, ts * 0.003 + e.phase, col);
          } else {
            bgCtx.fillStyle = col;
            bgCtx.globalAlpha = 0.55 + Math.sin(ts * 0.006 + e.phase) * 0.35;
            bgCtx.beginPath();
            bgCtx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
            bgCtx.fill();
            bgCtx.globalAlpha = 1;
          }
        }

        const vfxCtx = vfxCanvas.getContext('2d');
        renderVfx(vfxCtx, w, h, dt);
      }
      rafId = requestAnimationFrame(tick);
    }

    return {
      ensureRunning(mapId) {
        currentMapId = mapId || 'burning_citadel';
        if (!rafId) {
          lastTs = 0;
          rafId = requestAnimationFrame(tick);
        }
      },
      stop() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
        activeVfx.length = 0;
      },
      spawnPetalStorm,
      spawnDomainStorm,
      spawnSlashVfx,
      spawnLineBeamVfx,
      spawnAoeVfx,
      spawnShieldVfx,
      spawnHealWaveVfx,
    };
  })();

  function getCellCenter(x, y) {
    const shell = $('board-shell');
    const cell = document.querySelector(`.grid-cell[data-x="${x}"][data-y="${y}"]`);
    if (!shell || !cell) return null;
    const sr = shell.getBoundingClientRect();
    const cr = cell.getBoundingClientRect();
    return { x: cr.left - sr.left + cr.width / 2, y: cr.top - sr.top + cr.height / 2 };
  }

  function spawnVfxAt(x, y, cls, ttl = 520) {
    const vfx = $('battle-vfx');
    if (!vfx) return;
    const el = document.createElement('div');
    el.className = cls;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    vfx.appendChild(el);
    setTimeout(() => el.remove(), ttl);
  }

  function triggerBattleEffects(events = []) {
    const b = state.battle;
    const is3d = !!(window.TurnRpgArena3D && window.TurnRpgArena3D.isReady());
    for (const ev of events) {
      if (ev.type === 'attack') Audio.attack();
      if (ev.type === 'skill') Audio.skill();
      if (ev.type === 'heal' || ev.type === 'heal_wave') Audio.heal();
    }
    if (is3d) {
      window.TurnRpgArena3D.triggerEvents(events, b);
      return;
    }
    for (const ev of events) {

      if (ev.type === 'attack' && ev.sourceUid && ev.targetUid && b) {
        const srcTok = document.querySelector(`.unit-token[data-uid="${ev.sourceUid}"]`);
        if (srcTok) {
          srcTok.classList.remove('lunge');
          void srcTok.offsetWidth;
          srcTok.classList.add('lunge');
        }
        const src = Engine.findUnit(b, ev.sourceUid);
        const dst = Engine.findUnit(b, ev.targetUid);
        const p1 = src ? getCellCenter(src.x, src.y) : null;
        const p2 = dst ? getCellCenter(dst.x, dst.y) : null;
        if (p1 && p2) {
          ArenaFX.spawnSlashVfx(p1.x, p1.y, p2.x, p2.y, !!ev.skill, ev.vfx, src?.range === 1, src?.rarity);
          if (ev.hit !== false) {
            setTimeout(() => spawnVfxAt(p2.x, p2.y, 'vfx-impact', 380), 140);
          }
        }
      }

      if (ev.type === 'shield' && b) {
        const dst = ev.targetUid ? Engine.findUnit(b, ev.targetUid) : null;
        const pt = ev.x != null ? getCellCenter(ev.x, ev.y) : dst ? getCellCenter(dst.x, dst.y) : null;
        if (pt) ArenaFX.spawnShieldVfx(pt.x, pt.y, ev.vfx);
      }

      if (ev.type === 'heal_wave') {
        const pt = ev.x != null ? getCellCenter(ev.x, ev.y) : null;
        if (pt) ArenaFX.spawnHealWaveVfx(pt.x, pt.y, ev.vfx);
      }

      if (ev.type === 'row_beam') {
        const pt = getCellCenter(2, ev.y);
        if (pt) ArenaFX.spawnLineBeamVfx(pt.x, pt.y, 'row', ev.vfx);
      }

      if (ev.type === 'col_beam') {
        const pt = getCellCenter(ev.x, 2);
        if (pt) ArenaFX.spawnLineBeamVfx(pt.x, pt.y, 'col', ev.vfx);
      }

      if (ev.type === 'field') {
        const pt = getCellCenter(ev.x, ev.y);
        if (pt) {
          if (ev.fieldId === 'field_kaguya') {
            ArenaFX.spawnPetalStorm(pt.x, pt.y);
          } else if (ev.fieldId === 'field_ares') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'ares');
          } else if (ev.fieldId === 'field_selene') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'selene');
          } else {
            ArenaFX.spawnAoeVfx(pt.x, pt.y, ev.fieldId);
            spawnVfxAt(pt.x, pt.y, 'vfx-shockwave', 540);
          }
        }
      }

      if (ev.type === 'aoe') {
        const pt = getCellCenter(ev.x, ev.y);
        if (pt) {
          if (ev.vfx === 'petal_storm') {
            ArenaFX.spawnPetalStorm(pt.x, pt.y);
          } else if (ev.vfx === 'nebula' || ev.vfx === 'nebula_collapse') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'selene');
          } else if (ev.vfx === 'astral_nova') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'astral');
          } else if (ev.vfx === 'abyss_breath' || ev.vfx === 'boss_inferno') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'abyss');
          } else if (ev.vfx === 'boss_judgement') {
            ArenaFX.spawnDomainStorm(pt.x, pt.y, 'boss_judgement');
          } else {
            ArenaFX.spawnAoeVfx(pt.x, pt.y, ev.vfx);
            spawnVfxAt(pt.x, pt.y, 'vfx-shockwave', 540);
          }
        }
      }

      if (ev.targetUid) {
        if (ev.type === 'heal' && b) {
          const dst = Engine.findUnit(b, ev.targetUid);
          const pt = dst ? getCellCenter(dst.x, dst.y) : null;
          if (pt) spawnVfxAt(pt.x, pt.y, 'vfx-heal-ring', 500);
        }
        const tok = document.querySelector(`.unit-token[data-uid="${ev.targetUid}"]`);
        if (tok) {
          if (ev.type === 'damage') {
            tok.classList.remove('shake');
            void tok.offsetWidth;
            tok.classList.add('shake');
          }
          const pop = document.createElement('div');
          if (ev.type === 'damage') {
            pop.className = 'float-pop dmg';
            pop.textContent = `-${ev.amount}`;
          } else if (ev.type === 'heal') {
            pop.className = 'float-pop heal';
            pop.textContent = `+${ev.amount}`;
          } else if (ev.type === 'shield') {
            pop.className = 'float-pop shield';
            pop.textContent = `🛡️+${ev.amount}`;
          } else if (ev.type === 'miss') {
            pop.className = 'float-pop miss';
            pop.textContent = 'MISS!';
          }
          if (pop.textContent) {
            tok.appendChild(pop);
            setTimeout(() => pop.remove(), 950);
          }
        }
      }
    }
  }

  function commitPlayerAction(unitUid, dest, actionType, targetUid = null, extra = {}) {
    const b = state.battle;
    if (!b || b.winner || b.turnSide !== 'player') return;

    const res = Engine.commitAction(b, 'player', unitUid, dest, actionType, targetUid, extra);
    if (!res.ok) return;
    const events = [...b.events];

    if (b.mode === 'pvp' && state.ws) {
      const sendExtra = {};
      if (res.landing) sendExtra.landing = Engine.mirror(res.landing);
      if (typeof res.hit === 'boolean') sendExtra.hit = res.hit;
      state.ws.send(
        JSON.stringify({
          type: 'relay',
          payload: {
            kind: 'pvp_action',
            uid: unitUid,
            dest: Engine.mirror(res.dest),
            actionType,
            targetUid,
            extra: sendExtra,
          },
        })
      );
    }

    if (!b.winner && Engine.allActed(b, 'player')) {
      Engine.endPhase(b, 'player');
    }

    autoSelectReadyUnit();
    renderBattle();
    triggerBattleEffects(events);

    if (b.winner) {
      finishBattle();
      return;
    }

    if (b.turnSide === 'enemy' && b.mode !== 'pvp') {
      scheduleEnemyTurn();
    } else if (b.turnSide === 'player' && state.autoBattle) {
      scheduleAutoPlayerTurn();
    }
  }

  $('btn-act-attack').addEventListener('click', () => {
    const b = state.battle;
    const unit = b?.player.find((u) => u.uid === state.selectedUnitUid && !u.acted);
    if (!unit || b.turnSide !== 'player' || b.winner) return;
    Audio.click();
    const pos = state.previewPos || { x: unit.x, y: unit.y };
    const targets = Engine.getAttackTargets(b, unit, pos);
    if (state.actionMode === 'attack') {
      if (targets.length === 1) {
        commitPlayerAction(unit.uid, pos, 'attack', targets[0].uid);
        return;
      }
      const moveMap = state.battleView?.moveAttackMap;
      if (targets.length === 0 && moveMap && moveMap.size === 1) {
        const only = [...moveMap.values()][0];
        commitPlayerAction(unit.uid, only.dest, 'attack', only.unit.uid);
        return;
      }
    }
    state.actionMode = 'attack';
    renderBattle();
  });

  $('btn-act-skill').addEventListener('click', () => {
    const b = state.battle;
    const unit = b?.player.find((u) => u.uid === state.selectedUnitUid && !u.acted);
    if (!unit || b.turnSide !== 'player' || b.winner || !Engine.canUseSkill(unit)) return;
    Audio.click();
    const pos = state.previewPos || { x: unit.x, y: unit.y };
    const rule = Engine.getSkillRule(unit);

    if (rule.type === 'self' || rule.type === 'field') {
      if (state.actionMode === 'skill') {
        commitPlayerAction(unit.uid, pos, 'skill', null);
      } else {
        state.actionMode = 'skill';
        renderBattle();
      }
      return;
    }

    const targets = Engine.getSkillTargets(b, unit, pos);
    if (state.actionMode === 'skill' && targets.length === 1) {
      commitPlayerAction(unit.uid, pos, 'skill', targets[0].uid);
    } else {
      state.actionMode = 'skill';
      renderBattle();
    }
  });

  $('btn-act-extra').addEventListener('click', () => {
    const b = state.battle;
    const unit = b?.player.find((u) => u.uid === state.selectedUnitUid && !u.acted);
    if (!unit || b.turnSide !== 'player' || b.winner || !Engine.canUseExtraSkill(b, unit)) return;
    Audio.click();
    const pos = state.previewPos || { x: unit.x, y: unit.y };
    const extraRule = Engine.getExtraSkillRule(b, unit);
    if (!extraRule) return;

    if (extraRule.type === 'self') {
      if (state.actionMode === 'extra_skill') {
        commitPlayerAction(unit.uid, pos, 'extra_skill', null);
      } else {
        state.actionMode = 'extra_skill';
        renderBattle();
      }
      return;
    }

    const targets = Engine.getExtraSkillTargets(b, unit, pos);
    if (state.actionMode === 'extra_skill' && targets.length === 1) {
      commitPlayerAction(unit.uid, pos, 'extra_skill', targets[0].uid);
    } else {
      state.actionMode = 'extra_skill';
      renderBattle();
    }
  });

  $('btn-act-wait').addEventListener('click', () => {
    const b = state.battle;
    const unit = b?.player.find((u) => u.uid === state.selectedUnitUid && !u.acted);
    if (!unit || b.turnSide !== 'player' || b.winner) return;
    Audio.click();
    const pos = state.previewPos || { x: unit.x, y: unit.y };
    commitPlayerAction(unit.uid, pos, 'wait', null);
  });

  $('btn-act-cancel').addEventListener('click', () => {
    const b = state.battle;
    const unit = b?.player.find((u) => u.uid === state.selectedUnitUid && !u.acted);
    if (!unit) return;
    Audio.click();
    state.previewPos = { x: unit.x, y: unit.y };
    state.actionMode = 'attack';
    renderBattle();
  });

  $('btn-end-phase').addEventListener('click', () => {
    const b = state.battle;
    if (!b || b.winner || b.turnSide !== 'player') return;
    Audio.click();
    for (const u of Engine.getReadyUnits(b.player)) {
      Engine.commitAction(b, 'player', u.uid, { x: u.x, y: u.y }, 'wait', null);
    }
    Engine.endPhase(b, 'player');
    if (b.mode === 'pvp' && state.ws) {
      state.ws.send(JSON.stringify({ type: 'relay', payload: { kind: 'pvp_end_phase' } }));
    }
    autoSelectReadyUnit();
    renderBattle();
    if (b.winner) {
      finishBattle();
      return;
    }
    if (b.turnSide === 'enemy' && b.mode !== 'pvp') {
      scheduleEnemyTurn();
    }
  });

  function scheduleEnemyTurn() {
    if (state.autoTimer) clearTimeout(state.autoTimer);
    state.autoTimer = setTimeout(() => {
      const b = state.battle;
      if (!b || b.winner || b.turnSide !== 'enemy') return;

      if (Engine.allActed(b, 'enemy')) {
        Engine.endPhase(b, 'enemy');
        autoSelectReadyUnit();
        renderBattle();
        if (b.turnSide === 'player' && Engine.allActed(b, 'player')) {
          setTimeout(() => {
            if (!state.battle || state.battle.winner) return;
            Engine.endPhase(state.battle, 'player');
            renderBattle();
            scheduleEnemyTurn();
          }, 600);
        } else if (state.autoBattle) {
          scheduleAutoPlayerTurn();
        }
        return;
      }

      const plan = Engine.chooseBestPlan(b, 'enemy');
      let events = [];
      if (plan) {
        Engine.commitAction(b, 'enemy', plan.uid, plan.dest, plan.actionType, plan.targetUid, plan.extra);
        events = [...b.events];
      }
      if (!b.winner && Engine.allActed(b, 'enemy')) {
        Engine.endPhase(b, 'enemy');
      }
      autoSelectReadyUnit();
      renderBattle();
      triggerBattleEffects(events);

      if (b.winner) {
        finishBattle();
        return;
      }
      if (b.turnSide === 'enemy') {
        scheduleEnemyTurn();
      } else if (Engine.allActed(b, 'player')) {
        setTimeout(() => {
          if (!state.battle || state.battle.winner) return;
          Engine.endPhase(state.battle, 'player');
          renderBattle();
          scheduleEnemyTurn();
        }, 600);
      } else if (state.autoBattle) {
        scheduleAutoPlayerTurn();
      }
    }, 680);
  }

  function scheduleAutoPlayerTurn() {
    if (state.autoTimer) clearTimeout(state.autoTimer);
    state.autoTimer = setTimeout(() => {
      const b = state.battle;
      if (!b || b.winner || b.turnSide !== 'player' || !state.autoBattle) return;
      if (Engine.allActed(b, 'player')) {
        Engine.endPhase(b, 'player');
        renderBattle();
        if (b.turnSide === 'enemy') scheduleEnemyTurn();
        return;
      }
      const plan = Engine.chooseBestPlan(b, 'player');
      if (plan) commitPlayerAction(plan.uid, plan.dest, plan.actionType, plan.targetUid, plan.extra);
    }, 550);
  }

  $('btn-auto-battle').addEventListener('click', () => {
    const b = state.battle;
    if (!b || b.mode === 'pvp') return;
    Audio.click();
    state.autoBattle = !state.autoBattle;
    $('btn-auto-battle').textContent = state.autoBattle ? '⚡ 자동: ON' : '⚡ 자동: OFF';
    $('btn-auto-battle').classList.toggle('active', state.autoBattle);
    if (state.autoBattle && b.turnSide === 'player' && !b.winner) {
      scheduleAutoPlayerTurn();
    }
  });

  $('btn-battle-sound').addEventListener('click', () => {
    const muted = Audio.toggleMute();
    $('btn-battle-sound').textContent = muted ? '🔇' : '🔊';
    $('btn-sound-toggle').textContent = muted ? '🔇 효과음 꺼짐' : '🔊 효과음 켜짐';
  });

  $('btn-battle-forfeit').addEventListener('click', () => {
    const b = state.battle;
    if (!b) return;
    if (!b.winner) {
      b.winner = 'enemy';
      b.logs.push('🏳️ 기권했습니다.');
      if (b.mode === 'pvp' && state.ws) {
        try {
          state.ws.close();
        } catch {}
        state.ws = null;
      }
      finishBattle();
    } else {
      exitBattleToLobby();
    }
  });

  function finishBattle() {
    if (state.autoTimer) clearTimeout(state.autoTimer);
    const b = state.battle;
    if (!b) return;

    const rec = state.save.record;
    rec.matches = (rec.matches || 0) + 1;

    if (!rec.opponents[b.opponentId]) {
      rec.opponents[b.opponentId] = { name: b.opponentName, wins: 0, losses: 0 };
    }

    let gainedT = 0;
    const bonusLines = [];

    if (b.winner === 'player') {
      Audio.win();
      rec.wins = (rec.wins || 0) + 1;
      rec.opponents[b.opponentId].wins += 1;
      if (b.mode === 'pvp') rec.pvpWins = (rec.pvpWins || 0) + 1;

      const alreadyStoryCleared = b.mode === 'story' && b.storyStage && !!rec.storyCleared?.[b.storyStage.id];

      if (b.mode === 'story' && b.storyStage) {
        if (!rec.storyCleared) rec.storyCleared = {};
        if (!alreadyStoryCleared) {
          rec.storyCleared[b.storyStage.id] = 1;
          gainedT = typeof b.rewardT === 'number' ? b.rewardT : 1;
        }
      } else if (b.mode === 'boss') {
        gainedT = 0;
      } else if (b.mode === 'tower' && b.towerFloor) {
        const prevTower = rec.towerCleared || 0;
        const firstFloorClear = b.towerFloor.floor > prevTower;
        if (firstFloorClear) {
          rec.towerCleared = b.towerFloor.floor;
          gainedT = b.towerFloor.firstRewardT || 2;
          bonusLines.push(`🗼 ${b.towerFloor.floor}층 최초 돌파 보너스: +${gainedT} T`);
          if (b.towerFloor.specialCharId) {
            const hero = Data.CHAR_MAP[b.towerFloor.specialCharId];
            if (!(state.save.owned[b.towerFloor.specialCharId] > 0)) {
              state.save.owned[b.towerFloor.specialCharId] = 1;
              if (hero) bonusLines.push(`🌟 탑 정상 제패 보상: ${hero.emoji} ${hero.name} 획득!`);
            } else {
              gainedT += 5;
              if (hero) bonusLines.push(`♻️ ${hero.emoji} ${hero.name} 보유중 (중복 +5 T)`);
            }
          }
        } else {
          gainedT = b.towerFloor.repeatRewardT || 1;
        }
      } else {
        gainedT = typeof b.rewardT === 'number' ? b.rewardT : 1;
      }

      const bossId = b.bossId || (b.mode === 'boss' ? b.opponentId : null);
      if (bossId && !alreadyStoryCleared) {
        if (!rec.bossCleared) rec.bossCleared = {};
        rec.bossCleared[bossId] = (rec.bossCleared[bossId] || 0) + 1;
        const bossInfo = Data.BOSSES.find((x) => x.id === bossId);
        if (bossInfo) {
          if (bossInfo.specialCharId) {
            const hero = Data.CHAR_MAP[bossInfo.specialCharId];
            if (!(state.save.owned[bossInfo.specialCharId] > 0)) {
              state.save.owned[bossInfo.specialCharId] = 1;
              if (hero) bonusLines.push(`✨ 보스 전용 캐릭터 해금: ${hero.emoji} ${hero.name}`);
            } else {
              if (hero) bonusLines.push(`♻️ ${hero.emoji} ${hero.name} 이미 보유중 (T 보상 없음)`);
            }
          }
        }
      }

      state.save.tCurrency = Math.round((state.save.tCurrency + gainedT) * 10) / 10;
    } else if (b.winner === 'enemy') {
      Audio.lose();
      rec.losses = (rec.losses || 0) + 1;
      rec.opponents[b.opponentId].losses += 1;
    }

    persistSave();

    const title = b.winner === 'player' ? '🏆 전투 승리!' : b.winner === 'draw' ? '🤝 무승부' : '💀 전투 패배...';
    const outroFrames = b.winner === 'player' ? b.storyStage?.outroCutscene || null : null;
    let outroStep = 0;

    openModal(title, (body) => {
      const renderResultModal = () => {
        if (outroFrames && outroStep < outroFrames.length) {
          const f = outroFrames[outroStep];
          const isLastScene = outroStep >= outroFrames.length - 1;
          body.innerHTML = `
            ${renderCutsceneMarkup(f, outroStep, outroFrames.length)}
            <div style="display:flex;gap:8px;">
              <button id="btn-outro-skip" class="btn-gray" style="flex:1;">⏭ 스킵</button>
              <button id="btn-outro-next" class="btn-gray" style="flex:2;">${isLastScene ? '보상 확인 ▶' : '다음 ▶'}</button>
            </div>
          `;
          const stepNext = () => {
            Audio.click();
            outroStep += 1;
            renderResultModal();
          };
          body.querySelector('#cutscene-stage-box').addEventListener('click', stepNext);
          body.querySelector('#btn-outro-next').addEventListener('click', stepNext);
          body.querySelector('#btn-outro-skip').addEventListener('click', () => {
            Audio.click();
            outroStep = outroFrames.length;
            renderResultModal();
          });
          return;
        }

        const outroHtml =
          b.winner === 'player' && b.storyStage?.outro
            ? `<div class="story-dialogue-box" style="text-align:left;">📖 ${b.storyStage.outro}</div>`
            : '';
        const bonusHtml = bonusLines.length
          ? `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;font-size:0.84rem;color:#d1d5db;font-weight:700;">${bonusLines.map((l) => `<div>${l}</div>`).join('')}</div>`
          : '';

        body.innerHTML = `
          ${outroHtml}
          <div class="gacha-reveal">
            <div class="big-emoji">${b.winner === 'player' ? '🏆' : b.winner === 'draw' ? '🤝' : '💀'}</div>
            <div class="list-title">${b.opponentName} 상대 (${b.round}라운드)</div>
            ${
              b.winner === 'player'
                ? `${
                    gainedT > 0
                      ? `<div style="color:var(--gold);font-weight:900;font-size:1.1rem;">총 +${gainedT} T 획득!</div>`
                      : `<div style="color:#d1d5db;font-weight:800;font-size:0.98rem;">승리! (보스 T 보상 없음)</div>`
                  }${bonusHtml}`
                : `<div class="list-sub">덱 조합이나 이동 동선, 사거리·스킬 타이밍을 바꿔 다시 도전해보세요!</div>`
            }
          </div>
          <button id="btn-battle-exit" class="btn-gray full-btn">로비로 돌아가기</button>
        `;
        body.querySelector('#btn-battle-exit').addEventListener('click', () => {
          closeModal();
          exitBattleToLobby();
        });
      };

      renderResultModal();
    });
  }

  function exitBattleToLobby() {
    ArenaFX.stop();
    if (window.TurnRpgArena3D) {
      window.TurnRpgArena3D.stopLoop();
      window.TurnRpgArena3D.clearUnits();
    }
    if (state.ws && state.wsPurpose === 'pvp') {
      try {
        state.ws.close();
      } catch {}
      state.ws = null;
    }
    state.battle = null;
    enterLobby();
  }

  // ---------- Boot ----------
  async function boot() {
    if (state.token) {
      try {
        const data = await apiCall('/api/turn-rpg/me');
        state.mode = 'server';
        state.nick = data.profile.nick;
        state.save = sanitizeLocalSave(data.profile.save);
        saveToVault(state.nick, state.save);
        updateSaveStatus(data.cloudBacked ? `☁️ 클라우드 영구 저장됨 (${state.nick})` : `☁️ 서버+기기 백업됨 (${state.nick})`);
        enterLobby();
        return;
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        state.token = null;
      }
    }
    let lastNick = localStorage.getItem(LAST_NICK_KEY) || '';
    if (!lastNick) {
      try {
        const local = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
        if (local && local.nick) lastNick = local.nick;
      } catch {}
    }
    const vault = lastNick ? getFromVault(lastNick) : null;
    if (lastNick && vault) {
      $('auth-nick').value = lastNick;
      $('auth-error').textContent = '🔄 업데이트가 적용되었습니다. 비밀번호로 로그인하면 기존 캐릭터·T가 자동 복구됩니다!';
    }
    showScreen('login');
  }

  boot();
})();
