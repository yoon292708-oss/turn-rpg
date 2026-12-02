// Turn-Based Tactical RPG Combat Engine (7x10 Open Tactical Arena)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.TurnRpgEngine = factory(root.TurnRpgData);
  }
})(typeof self !== 'undefined' ? self : this, function (Data) {
  const W = 5;
  const H = 6;
  const HIT_RATE = 0.65;
  const SLOT_LABELS = ['FIRST · 맨앞', 'MIDDLE · 중간', 'LAST · 맨뒤'];
  const DIRS = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

  // 내 진영은 아래쪽, 적 진영은 점대칭(180도 회전) 위쪽
  const PLAYER_SPAWNS = [
    { x: 2, y: 4 },
    { x: 1, y: 5 },
    { x: 3, y: 5 },
  ];
  const mirror = (p) => ({ x: W - 1 - p.x, y: H - 1 - p.y });

  // 시각적 바닥 타일 패턴 (5x6 오픈 아레나)
  const MAP_BLUEPRINTS = [
    {
      id: 'burning_citadel',
      name: '불타는 성채',
      icon: '🔥',
      topRows: [
        'oddlo',
        'oollo',
        'lcccl',
      ],
    },
    {
      id: 'blossom_courtyard',
      name: '대나무 마당',
      icon: '🎋',
      topRows: [
        'odddo',
        'olllo',
        'lcccl',
      ],
    },
    {
      id: 'moonlight_temple',
      name: '달빛 성전',
      icon: '🌙',
      topRows: [
        'ooolo',
        'olclo',
        'lcccl',
      ],
    },
    {
      id: 'obsidian_arena',
      name: '왕실 투기장',
      icon: '🏟️',
      topRows: [
        'ooloo',
        'olclo',
        'lcccl',
      ],
    },
  ];

  const CHAR_TO_TILE = {
    o: 'outer',
    d: 'deck',
    l: 'lane',
    c: 'center',
  };

  function buildGrid(topRows) {
    const grid = Array.from({ length: H }, () => Array(W).fill('outer'));
    for (let y = 0; y < H / 2; y++) {
      const row = topRows[y];
      for (let x = 0; x < W; x++) {
        const t = CHAR_TO_TILE[row[x]] || 'outer';
        grid[y][x] = t;
        const m = mirror({ x, y });
        grid[m.y][m.x] = t;
      }
    }
    return grid;
  }

  const MAPS = MAP_BLUEPRINTS.map((bp) => ({
    id: bp.id,
    name: bp.name,
    icon: bp.icon,
    grid: buildGrid(bp.topRows),
  }));

  // 스킬 규칙 (5x6 아레나 · 전 캐릭터 밸런스 평준화 + 보스 보상 전용 스킬)
  const SKILL_RULES = {
    iron_rally: { type: 'self', shieldAll: 20 },
    flame_row_arrow: { type: 'target', range: 3, dmg: 36, rowSweep: true, vfx: 'row_fire' },
    wind_step: { type: 'target', range: 3, dmg: 44, dash: true },
    ice_barrier: { type: 'self', shield: 36 },
    quake_cross: { type: 'target', range: 1, dmg: 36, cross: true, vfx: 'quake_cross' },
    spark_chain: { type: 'target', range: 2, dmg: 32, splash: 1, vfx: 'meteor_spark' },
    ram_charge: { type: 'target', range: 3, dmg: 46, selfDmg: 12, dash: true },
    thunder_column: { type: 'target', range: 3, dmg: 36, colSweep: true, vfx: 'col_thunder' },
    shadow_ambush: { type: 'target', range: 3, dmg: 44, dash: true },
    concussion_shot: { type: 'target', range: 2, dmg: 36, stun: 1 },
    meteor_spark: { type: 'target', range: 2, dmg: 34, splash: 1 },
    slime_burst: { type: 'self', radius: 2, dmg: 50, hitsAllies: true, suicide: true },
    valor_song: { type: 'self', healAll: 18, atkBuffAll: 7 },
    sky_blessing: { type: 'self', healAll: 24 },
    piercing_row_shot: { type: 'target', range: 4, dmg: 38, rowSweep: true, vfx: 'row_laser' },
    aegis_dome: { type: 'self', shieldAll: 24 },
    gale_dive: { type: 'target', range: 3, dmg: 34, colSweep: true, selfAtkBuff: 5, vfx: 'col_wind' },
    solar_flare: { type: 'self', radius: 3, dmg: 28 },
    astral_nova: { type: 'self', radius: 2, dmg: 26, shield: 18, vfx: 'astral_nova' },
    abyss_breath: { type: 'self', radius: 2, dmg: 28, vfx: 'abyss_breath' },
    time_blast: { type: 'target', range: 3, dmg: 38, stun: 1, vfx: 'time_blast' },
    orbital_strike: { type: 'target', range: 3, dmg: 38, cross: true, splashDmg: 22, vfx: 'orbital_strike' },
    crimson_petal_storm: { type: 'self', radius: 2, dmg: 24, stunAll: 1, vfx: 'petal_storm' },
    snow_heal: { type: 'self', healAll: 24 },
    frost_fang: { type: 'target', range: 3, dmg: 42 },
    aurora_gift: { type: 'self', radius: 3, dmg: 26, healAll: 18 },
    soul_harvest: { type: 'self', radius: 2, dmg: 30, healSelf: 20, vfx: 'abyss_breath' },
    // 보스 토벌 보상 전용 스킬 (밸런스 평준화)
    boss_flame_cleave: { type: 'self', radius: 2, dmg: 28, vfx: 'meteor_spark' },
    boss_titan_guard: { type: 'self', shieldAll: 14, radius: 2, dmg: 20, vfx: 'astral_nova' },
    boss_wing_salvation: { type: 'self', radius: 2, dmg: 22, healAll: 16, vfx: 'heal_wave' },
    boss_ghost_snipe: { type: 'target', range: 3, dmg: 40, vfx: 'row_laser' },
    // 이벤트 뽑기 필드 마법 & 추가 스킬 (밸런스 조정)
    field_ares: {
      type: 'field',
      fieldId: 'field_ares',
      name: '지휘 구역',
      icon: '🔱',
      moveBonus: 1,
      rangeBonus: 1,
      extraSkill: {
        id: 'warlord_slash',
        name: '일제 돌격',
        cooldown: 2,
        needsTarget: true,
        desc: '행마법 [일제 돌격] 사거리 3칸 내 적의 가로 1행 전체에 34 피해 (쿨타임 2턴)',
      },
    },
    warlord_slash: { type: 'target', range: 3, dmg: 34, rowSweep: true, vfx: 'warlord' },
    field_selene: {
      type: 'field',
      fieldId: 'field_selene',
      name: '마법 진지',
      icon: '🔮',
      moveBonus: 1,
      rangeBonus: 1,
      extraSkill: {
        id: 'nebula_collapse',
        name: '광역 폭발',
        cooldown: 2,
        needsTarget: false,
        desc: '추가 스킬 [광역 폭발] 반경 3칸 내 적들에게 28 피해 + 아군 전체 HP 16 회복 (쿨타임 2턴)',
      },
    },
    nebula_collapse: { type: 'self', radius: 3, dmg: 28, healAll: 16, vfx: 'nebula' },
    field_kaguya: {
      type: 'field',
      fieldId: 'field_kaguya',
      name: '전투 구역',
      icon: '⚔️',
      moveBonus: 2,
      rangeBonus: 1,
      extraSkill: {
        id: 'kaguya_petal_storm',
        name: '강력 베기',
        cooldown: 2,
        needsTarget: false,
        desc: '추가 스킬 [강력 베기] 반경 3칸 내 적들에게 32 피해 + 1턴 기절 (쿨타임 2턴)',
      },
    },
    kaguya_petal_storm: { type: 'self', radius: 3, dmg: 32, stunAll: 1, vfx: 'petal_storm' },
    boss_inferno: { type: 'self', radius: 2, dmg: 26 },
    boss_laser: { type: 'self', radius: 3, dmg: 24 },
    boss_judgement: { type: 'self', radius: 2, dmg: 28, healSelf: 24 },
  };

  function getSkillRule(unit) {
    if (!unit || !unit.skill) return null;
    return SKILL_RULES[unit.skill.id] || { type: 'target', range: unit.range, dmg: unit.atk };
  }

  function getMove(t) {
    return typeof t?.move === 'number' ? t.move : 3;
  }

  function getRange(t) {
    return typeof t?.range === 'number' ? t.range : 1;
  }

  function createBattleUnit(template, side, slotIdx, pos) {
    return {
      uid: `${side}_${slotIdx}_${template.id}`,
      id: template.id,
      name: template.name,
      emoji: template.emoji,
      rarity: template.rarity || 'common',
      side,
      slotIdx,
      maxHp: template.hp,
      hp: template.hp,
      atk: template.atk,
      evasion: typeof template.evasion === 'number' ? template.evasion : 0,
      move: getMove(template),
      range: getRange(template),
      skill: template.skill ? { ...template.skill } : null,
      shield: 0,
      cooldown: 0,
      extraCooldown: 0,
      skillUsedOnce: false,
      stunned: 0,
      x: pos.x,
      y: pos.y,
      acted: false,
    };
  }

  function createBattleState(playerDeckIds, enemyTemplates, options = {}) {
    const playerUnits = playerDeckIds
      .map((id) => Data.CHAR_MAP[id])
      .filter(Boolean)
      .slice(0, 3)
      .map((tpl, i) => createBattleUnit(tpl, 'player', i, PLAYER_SPAWNS[i]));

    const enemyUnits = enemyTemplates
      .map((tpl) => (typeof tpl === 'string' ? Data.CHAR_MAP[tpl] : tpl))
      .filter(Boolean)
      .slice(0, 3)
      .map((tpl, i) => createBattleUnit(tpl, 'enemy', i, mirror(PLAYER_SPAWNS[i])));

    const mapIndex =
      typeof options.mapIndex === 'number'
        ? ((options.mapIndex % MAPS.length) + MAPS.length) % MAPS.length
        : Math.floor(Math.random() * MAPS.length);
    const map = MAPS[mapIndex];
    const firstSide = options.firstSide || 'player';

    const state = {
      W,
      H,
      mapIndex,
      mapId: map.id,
      mapName: map.name,
      mapIcon: map.icon,
      terrain: map.grid.map((r) => [...r]),
      field: null,
      round: 1,
      firstSide,
      turnSide: firstSide,
      mode: options.mode || 'ai',
      opponentId: options.opponentId || 'ai',
      opponentName: options.opponentName || '상대',
      rewardT: options.rewardT || 0,
      player: playerUnits,
      enemy: enemyUnits,
      winner: null,
      logs: [`⚔️ 전투 시작! [${map.icon} ${map.name}] (${playerUnits.length} vs ${enemyUnits.length})`],
      events: [],
    };
    startPhase(state, firstSide);
    return state;
  }

  // ---------- 기본 헬퍼 ----------
  const isAlive = (unit) => !!unit && unit.hp > 0;
  const getLiving = (units) => units.filter(isAlive);
  const getReadyUnits = (units) => units.filter((u) => isAlive(u) && !u.acted);
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const getTerrain = (state, x, y) => (inBounds(x, y) ? state.terrain[y][x] : 'outer');
  const isBlocked = (state, x, y) => !inBounds(x, y);
  const sideUnits = (state, side) => (side === 'player' ? state.player : state.enemy);
  const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');

  function unitAt(state, x, y, exceptUid = null) {
    for (const u of state.player) if (isAlive(u) && u.x === x && u.y === y && u.uid !== exceptUid) return u;
    for (const u of state.enemy) if (isAlive(u) && u.x === x && u.y === y && u.uid !== exceptUid) return u;
    return null;
  }

  function findUnit(state, uid) {
    return state.player.find((u) => u.uid === uid) || state.enemy.find((u) => u.uid === uid) || null;
  }

  function canUseSkill(unit) {
    if (!unit || !isAlive(unit) || !unit.skill) return false;
    if (unit.stunned > 0) return false;
    if (unit.skill.once && unit.skillUsedOnce) return false;
    if (unit.cooldown > 0) return false;
    return true;
  }

  function getEffectiveMove(state, unit) {
    if (!unit) return 0;
    const bonus = state?.field && state.field.ownerSide === unit.side ? state.field.moveBonus || 0 : 0;
    return unit.move + bonus;
  }

  function getEffectiveRange(state, unit) {
    if (!unit) return 0;
    const bonus = state?.field && state.field.ownerSide === unit.side ? state.field.rangeBonus || 0 : 0;
    return unit.range + bonus;
  }

  function getExtraSkill(state, unit) {
    if (!state?.field || !unit || !isAlive(unit)) return null;
    if (state.field.ownerUid !== unit.uid) return null;
    return state.field.extraSkill || null;
  }

  function getExtraSkillRule(state, unit) {
    const sk = getExtraSkill(state, unit);
    return sk ? SKILL_RULES[sk.id] || null : null;
  }

  function canUseExtraSkill(state, unit) {
    const sk = getExtraSkill(state, unit);
    if (!sk || unit.stunned > 0) return false;
    if (unit.extraCooldown > 0) return false;
    return true;
  }

  // ---------- 이동 ----------
  // 적은 통과 불가, 아군은 통과 가능(같은 칸 정지는 불가)
  function getReachable(state, unit) {
    if (!isAlive(unit)) return [];
    const maxMove = getEffectiveMove(state, unit);
    const res = [];
    const seen = new Set([`${unit.x},${unit.y}`]);
    const queue = [{ x: unit.x, y: unit.y, d: 0 }];
    while (queue.length) {
      const cur = queue.shift();
      if (!unitAt(state, cur.x, cur.y, unit.uid)) res.push(cur);
      if (cur.d >= maxMove) continue;
      for (const [dx, dy] of DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const k = `${nx},${ny}`;
        if (!inBounds(nx, ny) || seen.has(k)) continue;
        const occ = unitAt(state, nx, ny, unit.uid);
        if (occ && occ.side !== unit.side) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny, d: cur.d + 1 });
      }
    }
    return res;
  }

  function canReach(state, unit, dest) {
    if (!dest) return false;
    if (dest.x === unit.x && dest.y === unit.y) return true;
    return getReachable(state, unit).some((t) => t.x === dest.x && t.y === dest.y);
  }

  // ---------- 타겟팅 ----------
  function getAttackTargets(state, unit, pos = unit) {
    const enemies = sideUnits(state, otherSide(unit.side));
    const rng = getEffectiveRange(state, unit);
    return getLiving(enemies).filter((e) => dist(pos, e) <= rng);
  }

  function getRuleTargets(state, unit, rule, pos = unit) {
    if (!rule || rule.type !== 'target') return [];
    const enemies = sideUnits(state, otherSide(unit.side));
    return getLiving(enemies).filter((e) => dist(pos, e) <= rule.range);
  }

  function getRuleArea(state, unit, rule, pos = unit) {
    if (!rule) return [];
    if (rule.type === 'field') {
      const all = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) all.push({ x, y });
      return all;
    }
    const r = rule.type === 'target' ? rule.range : rule.radius || 0;
    const tiles = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (dist(pos, { x, y }) <= r) tiles.push({ x, y });
      }
    }
    return tiles;
  }

  function getSkillTargets(state, unit, pos = unit) {
    return getRuleTargets(state, unit, getSkillRule(unit), pos);
  }

  function getSkillArea(state, unit, pos = unit) {
    return getRuleArea(state, unit, getSkillRule(unit), pos);
  }

  function getExtraSkillTargets(state, unit, pos = unit) {
    return getRuleTargets(state, unit, getExtraSkillRule(state, unit), pos);
  }

  function getExtraSkillArea(state, unit, pos = unit) {
    return getRuleArea(state, unit, getExtraSkillRule(state, unit), pos);
  }

  // ---------- 피해 계산 ----------
  function pushKo(state, unit) {
    state.logs.push(`💀 ${unit.emoji} ${unit.name} 쓰러짐!`);
    state.events.push({ type: 'ko', targetUid: unit.uid });
  }

  function applyDamage(state, attacker, defender, baseDmg, opts = {}) {
    if (!isAlive(defender)) return 0;
    if (!opts.evasionChecked && defender.evasion > 0 && attacker && attacker.uid !== defender.uid) {
      if (Math.random() < defender.evasion) {
        state.logs.push(`💨 ${defender.emoji} ${defender.name} 공격을 회피했다! (MISS ${Math.round(defender.evasion * 100)}%)`);
        state.events.push({ type: 'miss', sourceUid: attacker.uid, targetUid: defender.uid });
        return 0;
      }
    }

    let remaining = baseDmg;
    let absorbed = 0;
    if (defender.shield > 0) {
      absorbed = Math.min(defender.shield, remaining);
      defender.shield -= absorbed;
      remaining -= absorbed;
    }
    defender.hp = Math.max(0, defender.hp - remaining);
    const totalDealt = absorbed + remaining;

    state.events.push({ type: 'damage', sourceUid: attacker ? attacker.uid : null, targetUid: defender.uid, amount: remaining, absorbed });
    if (absorbed > 0) {
      state.logs.push(`💥 ${defender.emoji} ${defender.name} 피해 ${remaining} (보호막 -${absorbed}) [HP ${defender.hp}/${defender.maxHp}]`);
    } else {
      state.logs.push(`💥 ${defender.emoji} ${defender.name}에게 ${remaining} 피해! [HP ${defender.hp}/${defender.maxHp}]`);
    }
    if (defender.hp <= 0) pushKo(state, defender);
    return totalDealt;
  }

  function healUnit(state, healer, target, amount) {
    if (!isAlive(target)) return 0;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const healed = target.hp - before;
    if (healed > 0) {
      state.logs.push(`💚 ${target.emoji} ${target.name} HP +${healed} 회복! [${target.hp}/${target.maxHp}]`);
      state.events.push({ type: 'heal', sourceUid: healer ? healer.uid : null, targetUid: target.uid, amount: healed });
    }
    return healed;
  }

  function checkWinner(state) {
    const pAlive = getLiving(state.player).length > 0;
    const eAlive = getLiving(state.enemy).length > 0;
    if (!pAlive && !eAlive) state.winner = 'draw';
    else if (!eAlive) state.winner = 'player';
    else if (!pAlive) state.winner = 'enemy';
    return state.winner;
  }

  // ---------- 페이즈 ----------
  function startPhase(state, side) {
    for (const u of getLiving(sideUnits(state, side))) {
      u.acted = false;
      if (u.cooldown > 0) u.cooldown -= 1;
      if (u.extraCooldown > 0) u.extraCooldown -= 1;
      if (u.stunned > 0) {
        u.stunned -= 1;
        u.acted = true;
        state.logs.push(`💫 ${u.emoji} ${u.name}은(는) 기절 상태라 이번 턴을 쉽니다.`);
        state.events.push({ type: 'stun_skip', targetUid: u.uid });
      }
    }
  }

  function endPhase(state, side) {
    if (state.winner || state.turnSide !== side) return state;
    if (state.field && state.field.ownerSide === side) {
      if (state.field.justActivated) {
        state.field.justActivated = false;
      } else {
        state.field.turnsLeft -= 1;
        if (state.field.turnsLeft <= 0) {
          state.logs.push(`🌫️ 필드 마법 [${state.field.name}] 효과가 종료되었습니다.`);
          state.field = null;
        }
      }
    }
    const next = otherSide(side);
    if (next === state.firstSide) {
      state.round += 1;
      state.logs.push(`──── 🔄 라운드 ${state.round} ────`);
    }
    state.turnSide = next;
    state.events = [];
    startPhase(state, next);
    return state;
  }

  function allActed(state, side) {
    return getReadyUnits(sideUnits(state, side)).length === 0;
  }

  function getDashLanding(state, unit, target) {
    if (dist(unit, target) === 1) return { x: unit.x, y: unit.y };
    let best = null;
    for (const [dx, dy] of DIRS) {
      const x = target.x + dx;
      const y = target.y + dy;
      if (!inBounds(x, y) || unitAt(state, x, y, unit.uid)) continue;
      const d = dist(unit, { x, y });
      if (!best || d < best.d) best = { x, y, d };
    }
    return best ? { x: best.x, y: best.y } : { x: unit.x, y: unit.y };
  }

  function executeSkillByRule(state, unit, sk, rule, targetUid, extra, result) {
    const allies = sideUnits(state, unit.side);
    const enemies = sideUnits(state, otherSide(unit.side));

    state.logs.push(`✨ ${unit.emoji} ${unit.name}의 스킬 [${sk.name}] 발동!`);
    state.events.push({ type: 'skill', sourceUid: unit.uid, skillName: sk.name });

    if (rule.type === 'field') {
      state.field = {
        fieldId: rule.fieldId,
        name: rule.name,
        icon: rule.icon,
        ownerSide: unit.side,
        ownerUid: unit.uid,
        moveBonus: rule.moveBonus || 0,
        rangeBonus: rule.rangeBonus || 0,
        extraSkill: rule.extraSkill ? { ...rule.extraSkill } : null,
        turnsLeft: 3,
        justActivated: true,
      };
      unit.extraCooldown = 0;
      state.logs.push(
        `🌌 [필드 마법] ${rule.icon} ${rule.name} 전개! (3턴간 이동+${rule.moveBonus} · 사거리+${rule.rangeBonus} · 추가스킬 [${rule.extraSkill.name}])`
      );
      state.events.push({ type: 'field', sourceUid: unit.uid, fieldId: rule.fieldId, x: unit.x, y: unit.y });
      return;
    }

    if (rule.type === 'target') {
      const targets = getRuleTargets(state, unit, rule, unit);
      const target = targets.find((t) => t.uid === targetUid) || targets[0];
      if (!target) {
        state.logs.push('…하지만 사거리 안에 대상이 없었다!');
        return;
      }
      if (rule.dash) {
        let landing = extra && extra.landing;
        const validLanding =
          landing &&
          inBounds(landing.x, landing.y) &&
          !unitAt(state, landing.x, landing.y, unit.uid) &&
          dist(landing, target) <= 1;
        if (!validLanding) landing = getDashLanding(state, unit, target);
        if (landing.x !== unit.x || landing.y !== unit.y) {
          state.events.push({ type: 'move', uid: unit.uid, from: { x: unit.x, y: unit.y }, to: landing });
          unit.x = landing.x;
          unit.y = landing.y;
        }
        result.landing = { x: unit.x, y: unit.y };
      }
      state.events.push({ type: 'attack', sourceUid: unit.uid, targetUid: target.uid, skill: true, vfx: rule.vfx || sk.id });
      const targetRowY = target.y;
      const targetColX = target.x;

      let primaryDealt = 1;
      if (rule.rowSweep) {
        state.events.push({ type: 'row_beam', sourceUid: unit.uid, y: targetRowY, vfx: rule.vfx || sk.id });
        const rowTargets = getLiving(enemies).filter((e) => e.y === targetRowY);
        state.logs.push(`🔥 가로 ${targetRowY + 1}행 관통 일격! (${rowTargets.length}명 명중)`);
        for (const e of rowTargets) applyDamage(state, unit, e, rule.dmg);
      } else if (rule.colSweep) {
        state.events.push({ type: 'col_beam', sourceUid: unit.uid, x: targetColX, vfx: rule.vfx || sk.id });
        const colTargets = getLiving(enemies).filter((e) => e.x === targetColX);
        state.logs.push(`⚡ 세로 ${targetColX + 1}열 관통 일격! (${colTargets.length}명 명중)`);
        for (const e of colTargets) applyDamage(state, unit, e, rule.dmg);
      } else {
        primaryDealt = applyDamage(state, unit, target, rule.dmg);
        if (rule.cross) {
          const sDmg = rule.splashDmg ?? rule.dmg;
          for (const e of getLiving(enemies)) {
            if (e.uid !== target.uid && Math.abs(e.x - targetColX) + Math.abs(e.y - targetRowY) === 1) {
              applyDamage(state, unit, e, sDmg);
            }
          }
        }
        if (rule.splash) {
          const sDmg = rule.splashDmg ?? rule.dmg;
          for (const e of getLiving(enemies)) {
            if (e.uid !== target.uid && dist(e, target) <= rule.splash) {
              applyDamage(state, unit, e, sDmg);
            }
          }
        }
      }
      if (rule.selfAtkBuff && isAlive(unit)) {
        unit.atk += rule.selfAtkBuff;
        state.logs.push(`⚔️ ${unit.emoji} ${unit.name} 공격력 +${rule.selfAtkBuff} 강화! (ATK ${unit.atk})`);
      }
      if (rule.stun && primaryDealt > 0 && isAlive(target)) {
        target.stunned = rule.stun;
        state.logs.push(`🧱 ${target.emoji} ${target.name} 1턴 기절!`);
        state.events.push({ type: 'stun', targetUid: target.uid });
      }
      if (rule.selfDmg && isAlive(unit)) {
        unit.hp = Math.max(0, unit.hp - rule.selfDmg);
        state.logs.push(`💢 ${unit.emoji} ${unit.name} 반동 피해 ${rule.selfDmg}! [HP ${unit.hp}/${unit.maxHp}]`);
        state.events.push({ type: 'damage', targetUid: unit.uid, amount: rule.selfDmg, absorbed: 0 });
        if (unit.hp <= 0) pushKo(state, unit);
      }
      return;
    }

    if (rule.shield) {
      unit.shield += rule.shield;
      state.logs.push(`🛡️ ${unit.emoji} ${unit.name}에게 보호막 +${rule.shield}! (총 ${unit.shield})`);
      state.events.push({ type: 'shield', targetUid: unit.uid, amount: rule.shield, x: unit.x, y: unit.y, vfx: sk.id });
    }
    if (rule.shieldAll) {
      for (const a of getLiving(allies)) {
        a.shield += rule.shieldAll;
        state.events.push({ type: 'shield', targetUid: a.uid, amount: rule.shieldAll, x: a.x, y: a.y, vfx: sk.id });
      }
      state.logs.push(`🛡️ 아군 전체에게 보호막 +${rule.shieldAll}!`);
    }
    if (rule.radius) {
      state.events.push({
        type: 'aoe',
        sourceUid: unit.uid,
        x: unit.x,
        y: unit.y,
        radius: rule.radius,
        vfx: rule.vfx || sk.id,
      });
      const victims = getLiving(enemies).filter((e) => dist(e, unit) <= rule.radius);
      if (rule.hitsAllies) {
        victims.push(...getLiving(allies).filter((a) => a.uid !== unit.uid && dist(a, unit) <= rule.radius));
      }
      if (victims.length === 0) state.logs.push('…범위 안에 아무도 없었다!');
      for (const v of victims) {
        const dealt = applyDamage(state, unit, v, rule.dmg);
        if (rule.stunAll && dealt > 0 && isAlive(v) && v.side !== unit.side) {
          v.stunned = rule.stunAll;
          state.logs.push(`⚔️ ${v.emoji} ${v.name} 광역 일격에 휘말려 1턴 기절!`);
          state.events.push({ type: 'stun', targetUid: v.uid });
        }
      }
    }
    if (rule.healAll) {
      state.events.push({ type: 'heal_wave', sourceUid: unit.uid, x: unit.x, y: unit.y, vfx: sk.id });
      for (const a of getLiving(allies)) healUnit(state, unit, a, rule.healAll);
    }
    if (rule.atkBuffAll) {
      for (const a of getLiving(allies)) {
        a.atk += rule.atkBuffAll;
      }
      state.logs.push(`🎵 아군 전체 공격력 +${rule.atkBuffAll} 강화!`);
    }
    if (rule.healSelf) healUnit(state, unit, unit, rule.healSelf);
    if (rule.suicide && isAlive(unit)) {
      unit.hp = 0;
      state.logs.push(`💣 ${unit.emoji} ${unit.name} 자폭으로 사망!`);
      state.events.push({ type: 'ko', targetUid: unit.uid });
    }
  }

  function commitAction(state, side, uid, dest, actionType, targetUid = null, extra = {}) {
    state.events = [];
    const result = { ok: false };
    if (state.winner || state.turnSide !== side) return result;
    const unit = sideUnits(state, side).find((u) => u.uid === uid);
    if (!unit || !isAlive(unit) || unit.acted) return result;

    const to = dest ? { x: dest.x, y: dest.y } : { x: unit.x, y: unit.y };
    if (!canReach(state, unit, to)) return result;

    if (to.x !== unit.x || to.y !== unit.y) {
      state.events.push({ type: 'move', uid: unit.uid, from: { x: unit.x, y: unit.y }, to });
      unit.x = to.x;
      unit.y = to.y;
    }
    unit.acted = true;
    result.ok = true;
    result.dest = to;

    if (actionType === 'skill' && canUseSkill(unit)) {
      const sk = unit.skill;
      if (sk.once) unit.skillUsedOnce = true;
      else unit.cooldown = (sk.cooldown || 0) + 1;
      executeSkillByRule(state, unit, sk, getSkillRule(unit), targetUid, extra, result);
    } else if (actionType === 'extra_skill' && canUseExtraSkill(state, unit)) {
      const sk = getExtraSkill(state, unit);
      unit.extraCooldown = (sk.cooldown || 0) + 1;
      executeSkillByRule(state, unit, sk, getExtraSkillRule(state, unit), targetUid, extra, result);
    } else if (actionType === 'attack') {
      const targets = getAttackTargets(state, unit, unit);
      const target = targets.find((t) => t.uid === targetUid) || null;
      if (target) {
        const hitChance = target.evasion > 0 ? Math.max(0.05, 1 - target.evasion) : HIT_RATE;
        const isHit = extra && typeof extra.hit === 'boolean' ? extra.hit : Math.random() < hitChance;
        result.hit = isHit;
        state.events.push({ type: 'attack', sourceUid: unit.uid, targetUid: target.uid, hit: isHit });
        if (isHit) {
          state.logs.push(
            unit.atk >= 9999
              ? `☠️ ${unit.emoji} ${unit.name} → ${target.emoji} ${target.name} 즉사 일격 명중!`
              : `⚔️ ${unit.emoji} ${unit.name} → ${target.emoji} ${target.name} 공격 명중!`
          );
          applyDamage(state, unit, target, unit.atk, { evasionChecked: true });
        } else {
          state.logs.push(`💨 ${unit.emoji} ${unit.name} → ${target.emoji} ${target.name} 공격 빗나감! (MISS)`);
          state.events.push({ type: 'miss', sourceUid: unit.uid, targetUid: target.uid });
        }
      } else {
        state.logs.push(`⏸ ${unit.emoji} ${unit.name} 대기`);
      }
    } else {
      state.logs.push(`⏸ ${unit.emoji} ${unit.name} 대기`);
    }

    checkWinner(state);
    return result;
  }

  // ---------- AI ----------
  function estimateHit(target, base) {
    const hpDmg = Math.max(0, base - target.shield);
    const eff = Math.min(hpDmg, target.hp);
    const kill = hpDmg >= target.hp;
    return eff + (kill ? 45 + target.atk : 0);
  }

  function nearestEnemyDist(enemies, tile) {
    let best = Infinity;
    for (const e of enemies) best = Math.min(best, dist(tile, e));
    return best;
  }

  function scoreRuleOnTile(state, unit, t, rule, actionType, allies, enemies, consider) {
    const moveTie = dist(t, unit) * 0.01;
    if (rule.type === 'target') {
      for (const target of getRuleTargets(state, unit, rule, t)) {
        let score = 8;
        if (rule.rowSweep) {
          for (const e of enemies) {
            if (e.y === target.y) score += estimateHit(e, rule.dmg);
          }
        } else if (rule.colSweep) {
          for (const e of enemies) {
            if (e.x === target.x) score += estimateHit(e, rule.dmg);
          }
        } else {
          score += estimateHit(target, rule.dmg);
          if (rule.cross) {
            const sDmg = rule.splashDmg ?? rule.dmg;
            for (const e of enemies) {
              if (e.uid !== target.uid && Math.abs(e.x - target.x) + Math.abs(e.y - target.y) === 1) score += estimateHit(e, sDmg);
            }
          }
          if (rule.splash) {
            const sDmg = rule.splashDmg ?? rule.dmg;
            for (const e of enemies) {
              if (e.uid !== target.uid && dist(e, target) <= rule.splash) score += estimateHit(e, sDmg);
            }
          }
        }
        if (rule.selfAtkBuff) score += 12;
        if (rule.stun && isAlive(target)) score += 15;
        if (rule.selfDmg) score -= unit.hp <= rule.selfDmg ? 200 : rule.selfDmg * 0.6;
        consider(score - moveTie, t, actionType, target.uid);
      }
    } else if (rule.type === 'self' && rule.radius) {
      let score = 0;
      let hits = 0;
      for (const e of enemies) {
        if (dist(e, t) <= rule.radius) {
          score += estimateHit(e, rule.dmg);
          hits++;
        }
      }
      if (rule.hitsAllies) {
        for (const a of allies) {
          if (a.uid !== unit.uid && dist(a, t) <= rule.radius) score -= Math.min(a.hp, rule.dmg) * 1.5;
        }
      }
      if (rule.healAll) score += allies.reduce((s, a) => s + Math.min(rule.healAll, a.maxHp - a.hp), 0) * 0.5;
      if (rule.healSelf) score += Math.min(rule.healSelf, unit.maxHp - unit.hp) * 0.5;
      if (rule.stunAll) score += hits * 18;
      if (rule.suicide) score -= unit.hp * 0.6 + unit.atk * 0.4 + 10;
      if (hits > 0 && (!rule.suicide || score > 30)) consider(score + 4 - moveTie, t, actionType, null);
    }
  }

  function planForUnit(state, unit) {
    const enemies = getLiving(sideUnits(state, otherSide(unit.side)));
    const allies = getLiving(sideUnits(state, unit.side));
    const tiles = getReachable(state, unit);
    const effRange = getEffectiveRange(state, unit);
    let best = { uid: unit.uid, dest: { x: unit.x, y: unit.y }, actionType: 'wait', targetUid: null, score: -Infinity };
    const consider = (score, tile, actionType, targetUid) => {
      if (score > best.score) best = { uid: unit.uid, dest: { x: tile.x, y: tile.y }, actionType, targetUid, score };
    };

    let approach = { x: unit.x, y: unit.y };
    let approachCost = Infinity;
    for (const t of tiles) {
      const nd = nearestEnemyDist(enemies, t);
      const cost = Math.abs(nd - effRange) + (nd < effRange ? 0.5 : 0) + dist(t, unit) * 0.01;
      if (cost < approachCost) {
        approachCost = cost;
        approach = t;
      }
    }

    const rule = canUseSkill(unit) ? getSkillRule(unit) : null;
    const extraRule = canUseExtraSkill(state, unit) ? getExtraSkillRule(state, unit) : null;

    if (rule && rule.type === 'field' && (!state.field || state.field.ownerSide !== unit.side)) {
      consider(72, approach, 'skill', null);
    }

    for (const t of tiles) {
      const moveTie = dist(t, unit) * 0.01;
      for (const target of getAttackTargets(state, unit, t)) {
        consider(estimateHit(target, unit.atk) + 5 - moveTie, t, 'attack', target.uid);
      }
      if (rule) scoreRuleOnTile(state, unit, t, rule, 'skill', allies, enemies, consider);
      if (extraRule) scoreRuleOnTile(state, unit, t, extraRule, 'extra_skill', allies, enemies, consider);
    }

    if (rule && rule.type === 'self' && !rule.radius) {
      if (rule.shield && unit.shield < 15 && nearestEnemyDist(enemies, approach) <= 4) {
        consider(24, approach, 'skill', null);
      }
      if (rule.shieldAll && nearestEnemyDist(enemies, approach) <= 5) {
        consider(allies.length * 14, approach, 'skill', null);
      }
      if (rule.atkBuffAll) {
        const heal = rule.healAll ? allies.reduce((s, a) => s + Math.min(rule.healAll, a.maxHp - a.hp), 0) : 0;
        consider(allies.length * 13 + heal * 0.6, approach, 'skill', null);
      } else if (rule.healAll) {
        const heal = allies.reduce((s, a) => s + Math.min(rule.healAll, a.maxHp - a.hp), 0);
        if (heal >= 24) consider(heal * 0.8, approach, 'skill', null);
      }
    }

    if (best.score <= 0) {
      best = { uid: unit.uid, dest: { x: approach.x, y: approach.y }, actionType: 'wait', targetUid: null, score: 0 };
    }
    const chosenRule = best.actionType === 'skill' ? rule : best.actionType === 'extra_skill' ? extraRule : null;
    if (chosenRule && chosenRule.dash) {
      const target = findUnit(state, best.targetUid);
      if (target) {
        const ghost = { ...unit, x: best.dest.x, y: best.dest.y };
        best.extra = { landing: getDashLanding(state, ghost, target) };
      }
    }
    return best;
  }

  function chooseBestPlan(state, side) {
    const ready = getReadyUnits(sideUnits(state, side));
    let best = null;
    for (const u of ready) {
      const plan = planForUnit(state, u);
      if (!best || plan.score > best.score) best = plan;
    }
    return best;
  }

  return {
    W,
    H,
    HIT_RATE,
    SLOT_LABELS,
    MAPS,
    SKILL_RULES,
    getMove,
    getRange,
    getEffectiveMove,
    getEffectiveRange,
    getSkillRule,
    getExtraSkill,
    getExtraSkillRule,
    canUseExtraSkill,
    getExtraSkillTargets,
    getExtraSkillArea,
    createBattleState,
    getTerrain,
    isBlocked,
    getReachable,
    canReach,
    getAttackTargets,
    getSkillTargets,
    getSkillArea,
    getDashLanding,
    getReadyUnits,
    canUseSkill,
    commitAction,
    startPhase,
    endPhase,
    allActed,
    chooseBestPlan,
    unitAt,
    findUnit,
    isAlive,
    getLiving,
    dist,
    mirror,
  };
});
