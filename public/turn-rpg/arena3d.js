// 2.5D Three.js Quarter-View Tactical Arena & Animated Standee Renderer
(function (root) {
  const W = 5;
  const H = 6;
  const STEP = 1.18;
  const TILE_SIZE = 1.08;
  const TILE_H = 0.24;

  const boardX = (gx) => (gx - (W - 1) / 2) * STEP;
  const boardZ = (gy) => (gy - (H - 1) / 2) * STEP;

  const THEME_PALETTES = {
    burning_citadel: {
      bg: 0x0b0d14,
      fog: 0x0d0f18,
      stoneA: '#262b3d',
      stoneB: '#1d2232',
      trim: 0x3b2f2a,
      torch: 0xff8a2b,
      ambient: 0x7c8ba8,
      skyGlow: 0x261714,
    },
    blossom_courtyard: {
      bg: 0x110e18,
      fog: 0x151120,
      stoneA: '#282534',
      stoneB: '#201e2b',
      trim: 0x344135,
      torch: 0xfb8ca2,
      ambient: 0x9ca3bc,
      skyGlow: 0x221726,
    },
    moonlight_temple: {
      bg: 0x090d1a,
      fog: 0x0c1124,
      stoneA: '#1e2540',
      stoneB: '#171c33',
      trim: 0x2f3b5c,
      torch: 0x7dd3fc,
      ambient: 0x8ea2cf,
      skyGlow: 0x101836,
    },
    obsidian_arena: {
      bg: 0x0c0e14,
      fog: 0x10121b,
      stoneA: '#272b38',
      stoneB: '#1e212c',
      trim: 0x4b4232,
      torch: 0xfbbf24,
      ambient: 0x949fb5,
      skyGlow: 0x1e1b14,
    },
    field_ares: {
      bg: 0x19080b,
      fog: 0x220a0e,
      stoneA: '#3d191f',
      stoneB: '#2d1216',
      trim: 0x6b2228,
      torch: 0xef4444,
      ambient: 0xb08080,
      skyGlow: 0x450a0a,
    },
    field_selene: {
      bg: 0x0d0921,
      fog: 0x140d33,
      stoneA: '#271e52',
      stoneB: '#1c153d',
      trim: 0x4c3b8a,
      torch: 0xc084fc,
      ambient: 0x9fa8da,
      skyGlow: 0x2e1065,
    },
    field_kaguya: {
      bg: 0x1b0812,
      fog: 0x240b18,
      stoneA: '#45182d',
      stoneB: '#331121',
      trim: 0x7a284c,
      torch: 0xf43f5e,
      ambient: 0xc495a8,
      skyGlow: 0x4c0519,
    },
  };

  // Visual archetype specs for all 34 playable units + Bosses/Tower enemies
  const UNIT_SPECS = {
    vanguard: { armor: '#475569', trim: '#93c5fd', cape: '#1d4ed8', head: 'helm_plume', weapon: 'sword', offhand: 'shield', scale: 1.0 },
    ember_archer: { armor: '#7c2d12', trim: '#fb923c', cape: '#9a3412', head: 'hood', weapon: 'bow', offhand: null, scale: 0.96 },
    wind_scout: { armor: '#14532d', trim: '#6ee7b7', cape: '#15803d', head: 'hood_scarf', weapon: 'dual', offhand: null, scale: 0.96 },
    frost_guard: { armor: '#0e7490', trim: '#a5f3fc', cape: '#155e75', head: 'helm_visor', weapon: 'mace', offhand: 'tower_shield', scale: 1.06 },
    stone_breaker: { armor: '#57534e', trim: '#d6d3d1', cape: '#44403c', head: 'helm_horns', weapon: 'hammer', offhand: null, scale: 1.05 },
    spark_mage: { armor: '#78350f', trim: '#fde047', cape: '#b45309', head: 'mage_hood', weapon: 'staff', orb: '#fde047', scale: 0.96 },
    iron_ram: { armor: '#64748b', trim: '#cbd5e1', cape: '#991b1b', head: 'helm_plume', weapon: 'lance', mount: true, scale: 1.08 },
    thunder_lancer: { armor: '#1e3a8a', trim: '#fef08a', cape: '#2563eb', head: 'helm_point', weapon: 'spear', orb: '#facc15', scale: 1.0 },
    shadow_blade: { armor: '#18181b', trim: '#f87171', cape: '#27272a', head: 'ninja_mask', weapon: 'dual', scale: 0.97 },
    cannon_gnome: { armor: '#713f12', trim: '#fbbf24', cape: '#451a03', head: 'goggles', weapon: 'cannon', scale: 0.98 },
    crimson_witch: { armor: '#7f1d1d', trim: '#fb7185', cape: '#991b1b', head: 'witch_hat', weapon: 'staff', orb: '#f97316', scale: 0.98 },
    volatile_slime: { body: 'slime', armor: '#10b981', trim: '#a7f3d0', orb: '#f59e0b', scale: 0.95 },
    silver_bard: { armor: '#312e81', trim: '#e2e8f0', cape: '#4338ca', head: 'feather_hat', weapon: 'lute', scale: 0.96 },
    celestial_priest: { armor: '#e2e8f0', trim: '#facc15', cape: '#cbd5e1', head: 'priest_hood', weapon: 'staff', orb: '#4ade80', halo: '#fde047', scale: 0.98 },
    phantom_sniper: { armor: '#1e293b', trim: '#38bdf8', cape: '#0f172a', head: 'sniper_visor', weapon: 'rifle', scale: 0.98 },
    titan_colossus: { armor: '#78716c', trim: '#fb923c', cape: '#44403c', head: 'mech_visor', weapon: 'hammer', offhand: 'tower_shield', scale: 1.18 },
    storm_hawk: { armor: '#0369a1', trim: '#bae6fd', cape: '#0284c7', head: 'hawk_helm', weapon: 'bow', wings: '#7dd3fc', scale: 1.02 },
    sun_valkyrie: { armor: '#fef3c7', trim: '#f59e0b', cape: '#d97706', head: 'crown', weapon: 'spear', halo: '#fbbf24', scale: 1.0 },
    astral_knight: { armor: '#eab308', trim: '#fef9c3', cape: '#f8fafc', head: 'crown_helm', weapon: 'greatblade', offhand: 'shield', scale: 1.08 },
    abyss_dragon: { body: 'dragon', armor: '#312e81', trim: '#a855f7', wings: '#1e1b4b', orb: '#c084fc', scale: 1.15 },
    chronos_mage: { armor: '#1e1b4b', trim: '#fde047', cape: '#312e81', head: 'mage_hood', weapon: 'hourglass_staff', orb: '#60a5fa', scale: 1.0 },
    mech_overlord: { body: 'mech', armor: '#334155', trim: '#38bdf8', orb: '#38bdf8', weapon: 'cannon', scale: 1.18 },
    blossom_sword: { armor: '#1f2937', trim: '#f43f5e', cape: '#881337', head: 'headband', weapon: 'dual_katana', scale: 1.02 },
    boss_hero_flame: { armor: '#450a0a', trim: '#fb923c', cape: '#b91c1c', head: 'helm_horns', weapon: 'greatblade', orb: '#fb923c', scale: 1.08 },
    boss_hero_titan: { body: 'mech', armor: '#475569', trim: '#fb923c', orb: '#fb923c', weapon: 'cannon', offhand: 'tower_shield', scale: 1.14 },
    boss_hero_angel: { armor: '#f1f5f9', trim: '#fbbf24', cape: '#e2e8f0', head: 'helm_plume', weapon: 'spear', wings: '#f8fafc', halo: '#fde047', scale: 1.08 },
    boss_hero_reaper: { armor: '#1e1b4b', trim: '#e879f9', cape: '#090d16', head: 'hunter_hat', weapon: 'rifle', ghost: true, scale: 1.04 },
    snow_spirit: { body: 'spirit', armor: '#bae6fd', trim: '#ffffff', head: 'crown', orb: '#67e8f9', scale: 0.95 },
    frost_wolf: { body: 'wolf', armor: '#cbd5e1', trim: '#38bdf8', orb: '#7dd3fc', scale: 1.04 },
    aurora_queen: { armor: '#0f766e', trim: '#a5f3fc', cape: '#155e75', head: 'crown', weapon: 'staff', orb: '#5eead4', scale: 1.0 },
    warlord_ares: { armor: '#7f1d1d', trim: '#fbbf24', cape: '#991b1b', head: 'helm_horns', weapon: 'halberd', halo: '#f59e0b', scale: 1.08 },
    archmage_selene: { armor: '#2e1065', trim: '#c084fc', cape: '#4c1d95', head: 'witch_hat', weapon: 'staff', orb: '#e879f9', halo: '#a78bfa', scale: 1.04 },
    empress_kaguya: { armor: '#881337', trim: '#fde047', cape: '#be123c', head: 'headband', weapon: 'katana', halo: '#fb7185', scale: 1.05 },
    nightmare_reaper: { armor: '#18181b', trim: '#a855f7', cape: '#09090b', head: 'skull_hood', weapon: 'scythe', ghost: true, scale: 1.06 },
    boss_demon_core: { armor: '#450a0a', trim: '#f59e0b', cape: '#7f1d1d', head: 'demon_horns', weapon: 'greataxe', orb: '#ef4444', scale: 1.36 },
    boss_titan_core: { body: 'mech', armor: '#3f3f46', trim: '#f59e0b', orb: '#ef4444', weapon: 'cannon', offhand: 'tower_shield', scale: 1.38 },
    boss_seraph_core: { armor: '#1f1235', trim: '#c084fc', cape: '#3b0764', head: 'demon_horns', weapon: 'greatblade', wings: '#312e81', halo: '#a855f7', scale: 1.36 },
    boss_phantom_core: { armor: '#09090b', trim: '#f43f5e', cape: '#18181b', head: 'skull_hood', weapon: 'scythe', ghost: true, orb: '#fb7185', scale: 1.32 },
  };

  function resolveUnitSpec(unit) {
    if (UNIT_SPECS[unit.id]) return UNIT_SPECS[unit.id];
    const id = unit.id || '';
    if (id.includes('guard')) return UNIT_SPECS.frost_guard;
    if (id.includes('archer') || id.includes('sniper')) return UNIT_SPECS.phantom_sniper;
    if (id.includes('lancer')) return UNIT_SPECS.thunder_lancer;
    if (id.includes('wolf')) return UNIT_SPECS.frost_wolf;
    if (id.includes('witch')) return UNIT_SPECS.crimson_witch;
    if (id.includes('cannon')) return UNIT_SPECS.cannon_gnome;
    if (id.includes('priest')) return UNIT_SPECS.celestial_priest;
    if (id.includes('titan')) return UNIT_SPECS.titan_colossus;
    if (id.includes('valkyrie')) return UNIT_SPECS.sun_valkyrie;
    if (id.includes('hawk')) return UNIT_SPECS.storm_hawk;
    if (id.includes('shadow')) return UNIT_SPECS.shadow_blade;
    if (id.includes('chronos')) return UNIT_SPECS.chronos_mage;
    if (id.includes('astral')) return UNIT_SPECS.astral_knight;
    if (id.includes('dragon')) return UNIT_SPECS.abyss_dragon;
    if (id.includes('mech') || id.includes('laser')) return UNIT_SPECS.boss_titan_core;
    if (id.includes('aurora')) return UNIT_SPECS.aurora_queen;
    if (id.includes('blossom')) return UNIT_SPECS.blossom_sword;
    if (id.includes('ares')) return { ...UNIT_SPECS.warlord_ares, scale: 1.24 };
    if (id.includes('selene')) return { ...UNIT_SPECS.archmage_selene, scale: 1.24 };
    if (id.includes('kaguya')) return { ...UNIT_SPECS.empress_kaguya, scale: 1.26 };
    if (id.includes('flame')) return UNIT_SPECS.boss_demon_core;
    if (id.includes('seraph') || id.includes('lucifer')) return UNIT_SPECS.boss_seraph_core;
    if (id.includes('reaper')) return UNIT_SPECS.boss_phantom_core;
    return UNIT_SPECS.vanguard;
  }

  const spriteTexCache = new Map();

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function createStandeeTexture(unit) {
    const key = `${unit.id}:${unit.side}`;
    if (spriteTexCache.has(key)) return spriteTexCache.get(key);

    const spec = resolveUnitSpec(unit);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    const ink = '#090d16';
    const isEnemy = unit.side === 'enemy';
    const eyeCol = isEnemy ? '#fb7185' : '#60a5fa';

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Optional Wings behind torso
    if (spec.wings) {
      ctx.fillStyle = spec.wings;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.moveTo(128 + dir * 12, 132);
        ctx.quadraticCurveTo(128 + dir * 92, 62, 128 + dir * 102, 108);
        ctx.quadraticCurveTo(128 + dir * 80, 138, 128 + dir * 68, 152);
        ctx.quadraticCurveTo(128 + dir * 42, 162, 128 + dir * 14, 154);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }

    // Optional Halo behind head
    if (spec.halo) {
      ctx.strokeStyle = spec.halo;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(128, 38, 28, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Back Cape
    if (spec.cape && !spec.body) {
      ctx.fillStyle = spec.cape;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(92, 118);
      ctx.lineTo(164, 118);
      ctx.lineTo(182, 224);
      ctx.lineTo(74, 224);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (spec.body === 'slime') {
      // Glossy 2.5D Slime dome
      ctx.fillStyle = spec.armor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(64, 220);
      ctx.bezierCurveTo(58, 140, 88, 92, 128, 92);
      ctx.bezierCurveTo(168, 92, 198, 140, 192, 220);
      ctx.quadraticCurveTo(128, 236, 64, 220);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Fuse spark on top
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(128, 92);
      ctx.quadraticCurveTo(140, 68, 152, 62);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(154, 60, 10, 0, Math.PI * 2);
      ctx.fill();

      // Specular highlight & fierce eyes
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(104, 134, 14, 8, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(100, 152, 16, 12);
      ctx.fillRect(140, 152, 16, 12);
      ctx.fillStyle = '#111827';
      ctx.fillRect(106, 156, 8, 8);
      ctx.fillRect(144, 156, 8, 8);
    } else if (spec.body === 'wolf') {
      // Armored Frost Wolf standing upright-ish / feral stance
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, 82, 128, 92, 86, 26);
      ctx.fill();
      ctx.stroke();
      // Legs
      ctx.fillStyle = '#94a3b8';
      drawRoundedRect(ctx, 88, 196, 24, 42, 8);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 144, 196, 24, 42, 8);
      ctx.fill();
      ctx.stroke();
      // Wolf head + ears + snout
      ctx.fillStyle = '#f1f5f9';
      drawRoundedRect(ctx, 86, 62, 84, 72, 22);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.trim;
      ctx.beginPath();
      ctx.moveTo(90, 74);
      ctx.lineTo(78, 30);
      ctx.lineTo(114, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(166, 74);
      ctx.lineTo(178, 30);
      ctx.lineTo(142, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = eyeCol;
      ctx.fillRect(104, 92, 14, 10);
      ctx.fillRect(138, 92, 14, 10);
    } else if (spec.body === 'dragon') {
      // Obsidian Dragon standing boss-like posture
      ctx.fillStyle = spec.armor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6;
      // Tail
      ctx.beginPath();
      ctx.moveTo(156, 196);
      ctx.quadraticCurveTo(214, 192, 224, 150);
      ctx.lineTo(206, 174);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Legs
      drawRoundedRect(ctx, 88, 190, 26, 48, 8);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 142, 190, 26, 48, 8);
      ctx.fill();
      ctx.stroke();
      // Torso & belly plates
      drawRoundedRect(ctx, 84, 114, 88, 84, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.trim;
      drawRoundedRect(ctx, 104, 130, 48, 56, 14);
      ctx.fill();
      // Head + horns
      ctx.fillStyle = spec.armor;
      drawRoundedRect(ctx, 86, 54, 84, 66, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(92, 62);
      ctx.lineTo(68, 22);
      ctx.lineTo(110, 54);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(164, 62);
      ctx.lineTo(188, 22);
      ctx.lineTo(146, 54);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.orb || '#c084fc';
      ctx.fillRect(102, 82, 16, 10);
      ctx.fillRect(138, 82, 16, 10);
    } else if (spec.body === 'spirit') {
      // Floating frost spirit orbs
      ctx.fillStyle = spec.armor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(128, 168, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(128, 94, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Crown
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(100, 62);
      ctx.lineTo(110, 34);
      ctx.lineTo(128, 56);
      ctx.lineTo(146, 34);
      ctx.lineTo(156, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(114, 92, 6, 0, Math.PI * 2);
      ctx.arc(142, 92, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Articulated SD Humanoid Warrior / Mage / Mech / Reaper
      // 1. Boots / Legs (or Ghost cloak hem)
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      if (spec.ghost) {
        ctx.fillStyle = spec.cape || '#09090b';
        ctx.beginPath();
        ctx.moveTo(86, 128);
        ctx.lineTo(170, 128);
        ctx.lineTo(184, 228);
        ctx.lineTo(152, 212);
        ctx.lineTo(128, 232);
        ctx.lineTo(104, 212);
        ctx.lineTo(72, 228);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1e293b';
        drawRoundedRect(ctx, 92, 184, 26, 54, 8);
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, 138, 184, 26, 54, 8);
        ctx.fill();
        ctx.stroke();
        // Mount silhouette for Cavalry
        if (spec.mount) {
          ctx.fillStyle = '#78350f';
          drawRoundedRect(ctx, 64, 168, 128, 46, 18);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 2. Torso & Pauldrons
      ctx.fillStyle = spec.armor;
      drawRoundedRect(ctx, 84, 118, 88, 74, 18);
      ctx.fill();
      ctx.stroke();
      // Chest trim / reactor
      ctx.fillStyle = spec.trim;
      drawRoundedRect(ctx, 108, 132, 40, 26, 8);
      ctx.fill();
      if (spec.body === 'mech') {
        ctx.fillStyle = spec.orb || '#38bdf8';
        ctx.beginPath();
        ctx.arc(128, 145, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      // Shoulder pauldrons
      ctx.fillStyle = spec.trim;
      ctx.beginPath();
      ctx.arc(82, 128, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(174, 128, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 3. Head + Helmet / Hood / Hat / Skull
      ctx.fillStyle = spec.body === 'mech' ? spec.armor : '#fde68a';
      drawRoundedRect(ctx, 92, 54, 72, 66, 22);
      ctx.fill();
      ctx.stroke();

      // Face / Eyes / Visor
      if (spec.head === 'mech_visor' || spec.body === 'mech') {
        ctx.fillStyle = '#0f172a';
        drawRoundedRect(ctx, 100, 76, 56, 20, 6);
        ctx.fill();
        ctx.fillStyle = spec.orb || '#38bdf8';
        ctx.fillRect(108, 82, 40, 8);
      } else if (spec.head === 'skull_hood') {
        ctx.fillStyle = '#f8fafc';
        drawRoundedRect(ctx, 96, 58, 64, 58, 20);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(114, 86, 9, 0, Math.PI * 2);
        ctx.arc(142, 86, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.orb || '#fb7185';
        ctx.beginPath();
        ctx.arc(114, 86, 4, 0, Math.PI * 2);
        ctx.arc(142, 86, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Crisp anime/RPG eyes
        ctx.fillStyle = '#0f172a';
        drawRoundedRect(ctx, 106, 82, 12, 15, 5);
        ctx.fill();
        drawRoundedRect(ctx, 138, 82, 12, 15, 5);
        ctx.fill();
        ctx.fillStyle = eyeCol;
        ctx.fillRect(110, 86, 6, 8);
        ctx.fillRect(142, 86, 6, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(108, 84, 4, 4);
        ctx.fillRect(140, 84, 4, 4);
      }

      // Headgear overlay
      if (spec.head === 'helm_plume' || spec.head === 'helm_visor' || spec.head === 'helm_point' || spec.head === 'crown_helm') {
        ctx.fillStyle = spec.armor;
        ctx.beginPath();
        ctx.arc(128, 72, 38, Math.PI, 0);
        ctx.lineTo(166, 84);
        ctx.lineTo(90, 84);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (spec.head === 'helm_plume') {
          ctx.fillStyle = spec.trim;
          ctx.beginPath();
          ctx.ellipse(128, 36, 12, 20, -0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (spec.head === 'crown_helm' || spec.head === 'crown') {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(98, 56);
          ctx.lineTo(108, 30);
          ctx.lineTo(128, 50);
          ctx.lineTo(148, 30);
          ctx.lineTo(158, 56);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (spec.head === 'helm_horns' || spec.head === 'demon_horns') {
        ctx.fillStyle = spec.head === 'demon_horns' ? '#991b1b' : spec.armor;
        ctx.beginPath();
        ctx.arc(128, 72, 38, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.head === 'demon_horns' ? '#fef08a' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(94, 62);
        ctx.quadraticCurveTo(68, 40, 84, 22);
        ctx.lineTo(106, 54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(162, 62);
        ctx.quadraticCurveTo(188, 40, 172, 22);
        ctx.lineTo(150, 54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (spec.head === 'witch_hat' || spec.head === 'hunter_hat') {
        ctx.fillStyle = spec.armor;
        ctx.beginPath();
        ctx.ellipse(128, 60, 54, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(96, 58);
        ctx.lineTo(128, 14);
        ctx.lineTo(160, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (spec.head === 'hood' || spec.head === 'hood_scarf' || spec.head === 'mage_hood' || spec.head === 'priest_hood' || spec.head === 'sniper_visor') {
        ctx.fillStyle = spec.armor;
        ctx.beginPath();
        ctx.arc(128, 68, 40, Math.PI * 0.92, Math.PI * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (spec.head === 'sniper_visor') {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(102, 82, 52, 9);
        }
      } else if (spec.head === 'ninja_mask') {
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(128, 68, 38, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        drawRoundedRect(ctx, 94, 96, 68, 22, 8);
        ctx.fill();
        ctx.stroke();
      } else if (spec.head === 'crown') {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(98, 56);
        ctx.lineTo(110, 30);
        ctx.lineTo(128, 48);
        ctx.lineTo(146, 30);
        ctx.lineTo(158, 56);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (spec.head === 'headband') {
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(128, 68, 38, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        ctx.fillRect(90, 62, 76, 11);
      }

      // 4. Held Offhand Shield
      if (spec.offhand === 'shield' || spec.offhand === 'tower_shield') {
        const shH = spec.offhand === 'tower_shield' ? 88 : 66;
        ctx.fillStyle = spec.trim;
        drawRoundedRect(ctx, 42, 126, 42, shH, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.armor;
        drawRoundedRect(ctx, 50, 134, 26, shH - 16, 8);
        ctx.fill();
      }

      // 5. Primary Weapon on Right Side
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      const wType = spec.weapon;
      if (wType === 'sword' || wType === 'greatblade' || wType === 'katana') {
        const bladeW = wType === 'greatblade' ? 18 : 11;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(186, 156);
        ctx.lineTo(186 - bladeW * 0.5, 62);
        ctx.lineTo(192, 42);
        ctx.lineTo(192 + bladeW, 62);
        ctx.lineTo(196, 156);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        ctx.fillRect(174, 152, 34, 11);
        ctx.strokeRect(174, 152, 34, 11);
      } else if (wType === 'dual' || wType === 'dual_katana') {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(184, 156);
        ctx.lineTo(206, 76);
        ctx.lineTo(214, 84);
        ctx.lineTo(192, 162);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(72, 156);
        ctx.lineTo(48, 80);
        ctx.lineTo(56, 88);
        ctx.lineTo(80, 162);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (wType === 'bow') {
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(178, 134, 46, -Math.PI * 0.48, Math.PI * 0.48);
        ctx.stroke();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(180, 88);
        ctx.lineTo(180, 180);
        ctx.stroke();
        // Glowing arrow
        ctx.strokeStyle = spec.trim;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(164, 134);
        ctx.lineTo(234, 134);
        ctx.stroke();
      } else if (wType === 'rifle' || wType === 'cannon') {
        ctx.fillStyle = wType === 'cannon' ? '#92400e' : '#334155';
        const h = wType === 'cannon' ? 28 : 14;
        drawRoundedRect(ctx, 154, 128, 82, h, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.orb || spec.trim;
        ctx.beginPath();
        ctx.arc(234, 128 + h / 2, wType === 'cannon' ? 9 : 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (wType === 'spear' || wType === 'lance' || wType === 'halberd') {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(188, 224);
        ctx.lineTo(194, 52);
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        ctx.beginPath();
        ctx.moveTo(194, 24);
        ctx.lineTo(208, 64);
        ctx.lineTo(180, 64);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (wType === 'hammer' || wType === 'greataxe') {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(184, 210);
        ctx.lineTo(194, 72);
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        drawRoundedRect(ctx, 166, 46, 56, 36, 8);
        ctx.fill();
        ctx.stroke();
      } else if (wType === 'scythe') {
        ctx.strokeStyle = '#27272a';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(186, 224);
        ctx.lineTo(194, 48);
        ctx.stroke();
        ctx.fillStyle = spec.trim;
        ctx.beginPath();
        ctx.moveTo(194, 46);
        ctx.quadraticCurveTo(132, 34, 118, 86);
        ctx.quadraticCurveTo(148, 60, 194, 68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (wType === 'staff' || wType === 'hourglass_staff') {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(188, 224);
        ctx.lineTo(192, 72);
        ctx.stroke();
        ctx.fillStyle = spec.orb || '#60a5fa';
        ctx.beginPath();
        ctx.arc(192, 58, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (wType === 'lute') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.ellipse(180, 152, 22, 28, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    spriteTexCache.set(key, tex);
    return tex;
  }

  function createTileTexture(hexA, hexB) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = hexA;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = hexB;
    ctx.fillRect(4, 4, 56, 56);
    ctx.fillRect(68, 68, 56, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, 128, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 122, 128, 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const backdropCache = new Map();
  function createBackdropTexture(themeId) {
    if (backdropCache.has(themeId)) return backdropCache.get(themeId);
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    if (themeId === 'blossom_courtyard' || themeId === 'field_kaguya') {
      grad.addColorStop(0, themeId === 'field_kaguya' ? '#2c0819' : '#18142c');
      grad.addColorStop(0.55, themeId === 'field_kaguya' ? '#581533' : '#2d2346');
      grad.addColorStop(1, '#120d19');
    } else if (themeId === 'moonlight_temple' || themeId === 'field_selene') {
      grad.addColorStop(0, '#090d22');
      grad.addColorStop(0.55, themeId === 'field_selene' ? '#2a1a5e' : '#15204a');
      grad.addColorStop(1, '#090c18');
    } else if (themeId === 'obsidian_arena') {
      grad.addColorStop(0, '#131622');
      grad.addColorStop(0.6, '#262430');
      grad.addColorStop(1, '#0d0e15');
    } else {
      grad.addColorStop(0, themeId === 'field_ares' ? '#2a080c' : '#17101c');
      grad.addColorStop(0.6, themeId === 'field_ares' ? '#5e1418' : '#351c22');
      grad.addColorStop(1, '#100b12');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    // Distant mountain layers
    ctx.fillStyle = 'rgba(10, 14, 24, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 420);
    ctx.lineTo(140, 240);
    ctx.lineTo(310, 340);
    ctx.lineTo(520, 195);
    ctx.lineTo(740, 330);
    ctx.lineTo(900, 225);
    ctx.lineTo(1024, 340);
    ctx.lineTo(1024, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();

    if (themeId === 'moonlight_temple' || themeId === 'field_selene') {
      // Radiant moon & waterfall mist
      ctx.fillStyle = 'rgba(224, 231, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(760, 130, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(129, 140, 248, 0.22)';
      ctx.beginPath();
      ctx.arc(760, 130, 92, 0, Math.PI * 2);
      ctx.fill();
      // Temple arches silhouette
      ctx.fillStyle = '#0c1124';
      ctx.fillRect(210, 260, 24, 252);
      ctx.fillRect(390, 260, 24, 252);
      ctx.fillRect(180, 250, 264, 24);
      ctx.fillRect(195, 290, 234, 14);
    } else if (themeId === 'blossom_courtyard' || themeId === 'field_kaguya') {
      // Pagoda roof silhouettes & sakura blossoms
      ctx.fillStyle = '#15101f';
      ctx.fillRect(720, 230, 110, 282);
      ctx.beginPath();
      ctx.moveTo(680, 240);
      ctx.lineTo(775, 185);
      ctx.lineTo(870, 240);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = themeId === 'field_kaguya' ? 'rgba(244, 63, 94, 0.45)' : 'rgba(251, 146, 178, 0.42)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.arc(90 + (i % 6) * 44, 150 + Math.floor(i / 6) * 32, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Castle battlements & distant ember glow
      ctx.fillStyle = '#0c0a12';
      ctx.fillRect(110, 220, 90, 292);
      ctx.fillRect(820, 200, 100, 312);
      ctx.fillRect(200, 310, 620, 202);
      for (let bx = 110; bx < 920; bx += 42) {
        ctx.fillRect(bx, bx < 200 || bx > 810 ? 185 : 290, 22, 24);
      }
      ctx.fillStyle = themeId === 'obsidian_arena' ? 'rgba(251, 191, 36, 0.25)' : 'rgba(251, 113, 40, 0.28)';
      ctx.beginPath();
      ctx.arc(512, 330, 180, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft bottom vignette blending into 3D arena
    const v = ctx.createLinearGradient(0, 300, 0, 512);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(8,10,16,0.92)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 300, 1024, 212);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    backdropCache.set(themeId, tex);
    return tex;
  }

  const TurnRpgArena3D = (() => {
    let mountEl = null;
    let overlayEl = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let rafId = null;
    let resizeObs = null;
    let initialized = false;
    let ready = false;
    let lastTs = 0;

    let currentTheme = 'burning_citadel';
    let keyLight = null;
    let hemiLight = null;
    const torchLights = [];
    const torchFlames = [];

    const tileGroups = [];
    const tileMeshes = [];
    const tileOverlays = [];
    const tileEdgeMeshes = [];
    let fieldCircle = null;
    let backdropMesh = null;
    const ambientMotes = [];

    // Animated unit records: uid -> { root, standeeGroup, spriteMesh, mat, shadow, ring, shieldMesh, ... }
    const unitViews = new Map();
    const hudDomMap = new Map();
    const vfxObjects = [];
    const clickTargets = [];

    let shakeMag = 0;
    let hoverTileKey = null;
    let cursorRing = null;
    let onTileClickCb = null;
    let latestState = null;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const camBasePos = new THREE.Vector3(0, 6.9, 6.4);
    const camLookTarget = new THREE.Vector3(0, 0.25, 0.15);

    const tileGeo = new THREE.BoxGeometry(TILE_SIZE, TILE_H, TILE_SIZE);
    const overlayGeo = new THREE.PlaneGeometry(TILE_SIZE * 0.94, TILE_SIZE * 0.94);
    const edgeNSGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 0.04, 0.08);
    const edgeWEGeo = new THREE.BoxGeometry(0.08, 0.04, TILE_SIZE * 0.96);

    function init(mount, overlay, onTileClick) {
      mountEl = mount;
      overlayEl = overlay;
      onTileClickCb = onTileClick;
      if (initialized) return ready;
      initialized = true;

      if (typeof THREE === 'undefined' || !mountEl || !overlayEl) return false;

      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      } catch {
        return false;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputEncoding = THREE.sRGBEncoding;

      mountEl.innerHTML = '';
      mountEl.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b0d14);
      scene.fog = new THREE.FogExp2(0x0d0f18, 0.045);

      const w = mountEl.clientWidth || 440;
      const h = mountEl.clientHeight || 440;
      camera = new THREE.PerspectiveCamera(39, w / h, 0.1, 60);
      camera.position.copy(camBasePos);
      camera.lookAt(camLookTarget);
      renderer.setSize(w, h, false);

      hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e1b2e, 0.85);
      scene.add(hemiLight);

      keyLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
      keyLight.position.set(4.5, 9.5, 5.2);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 24;
      keyLight.shadow.camera.left = -5.5;
      keyLight.shadow.camera.right = 5.5;
      keyLight.shadow.camera.top = 5.5;
      keyLight.shadow.camera.bottom = -5.5;
      keyLight.shadow.bias = -0.0012;
      scene.add(keyLight);

      buildArenaGeometry();
      bindEvents();
      handleResize();

      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(handleResize);
        resizeObs.observe(mountEl);
      } else {
        window.addEventListener('resize', handleResize);
      }

      ready = true;
      return true;
    }

    function buildArenaGeometry() {
      // 2.5D Painted Scenic Backdrop & Floating Ambient Particles
      backdropMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(17.5, 8.8),
        new THREE.MeshBasicMaterial({ map: createBackdropTexture('burning_citadel'), depthWrite: false })
      );
      backdropMesh.position.set(0, 2.75, -6.2);
      backdropMesh.rotation.x = -0.22;
      scene.add(backdropMesh);

      const moteGeo = new THREE.SphereGeometry(0.036, 5, 5);
      for (let i = 0; i < 24; i++) {
        const mMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.6 });
        const m = new THREE.Mesh(moteGeo, mMat);
        m.position.set((Math.random() - 0.5) * 8.5, 0.2 + Math.random() * 3.4, (Math.random() - 0.5) * 9.0);
        scene.add(m);
        ambientMotes.push({
          mesh: m,
          vx: (Math.random() - 0.5) * 0.35,
          vy: 0.25 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
        });
      }

      // Sunken stone base platform & perimeter walls
      const baseTex = createTileTexture('#141824', '#10131e');
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(W * STEP + 1.4, 0.45, H * STEP + 1.4),
        new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.85, metalness: 0.1 })
      );
      plinth.position.set(0, -0.35, 0);
      plinth.receiveShadow = true;
      scene.add(plinth);

      // Decorative courtyard stone border pillars & 4 glowing braziers
      const corners = [
        [-W * STEP * 0.5 - 0.35, -H * STEP * 0.5 - 0.35],
        [W * STEP * 0.5 + 0.35, -H * STEP * 0.5 - 0.35],
        [-W * STEP * 0.5 - 0.35, H * STEP * 0.5 + 0.35],
        [W * STEP * 0.5 + 0.35, H * STEP * 0.5 + 0.35],
      ];
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x262b3b, roughness: 0.8, metalness: 0.15 });
      const flameGeo = new THREE.OctahedronGeometry(0.14, 1);

      corners.forEach(([cx, cz]) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.42), pillarMat);
        pillar.position.set(cx, 0.24, cz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        scene.add(pillar);

        const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2b });
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(cx, 0.72, cz);
        scene.add(flame);
        torchFlames.push(flame);

        const pLight = new THREE.PointLight(0xff8a2b, 0.9, 5.5);
        pLight.position.set(cx, 1.0, cz);
        scene.add(pLight);
        torchLights.push(pLight);
      });

      // Center field magic ring under board surface
      fieldCircle = new THREE.Mesh(
        new THREE.RingGeometry(2.15, 2.55, 48),
        new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0 })
      );
      fieldCircle.rotation.x = -Math.PI / 2;
      fieldCircle.position.set(0, 0.015, 0);
      scene.add(fieldCircle);

      // 30 interactive 3D cobblestone tiles
      const texEven = createTileTexture('#282e42', '#222738');
      const texOdd = createTileTexture('#202536', '#1b1f2e');

      for (let gy = 0; gy < H; gy++) {
        for (let gx = 0; gx < W; gx++) {
          const tg = new THREE.Group();
          const wx = boardX(gx);
          const wz = boardZ(gy);
          const elev = (gx + gy) % 2 === 0 ? 0.01 : -0.005;
          tg.position.set(wx, elev, wz);

          const mat = new THREE.MeshStandardMaterial({
            map: (gx + gy) % 2 === 0 ? texEven : texOdd,
            roughness: 0.72,
            metalness: 0.12,
          });
          const slab = new THREE.Mesh(tileGeo, mat);
          slab.position.y = -TILE_H / 2;
          slab.receiveShadow = true;
          slab.castShadow = false;
          slab.userData = { tileX: gx, tileY: gy, isSlab: true };
          tg.add(slab);
          clickTargets.push(slab);

          // Translucent top state highlight plate
          const ovMat = new THREE.MeshBasicMaterial({
            color: 0x3b82f6,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          const ov = new THREE.Mesh(overlayGeo, ovMat);
          ov.rotation.x = -Math.PI / 2;
          ov.position.y = 0.012;
          tg.add(ov);

          // 4 Golden perimeter edge strips for SRPG reachable boundary
          const edges = {};
          const eMatN = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0 });
          const eMatS = eMatN.clone();
          const eMatW = eMatN.clone();
          const eMatE = eMatN.clone();

          const mN = new THREE.Mesh(edgeNSGeo, eMatN);
          mN.position.set(0, 0.02, -TILE_SIZE * 0.46);
          const mS = new THREE.Mesh(edgeNSGeo, eMatS);
          mS.position.set(0, 0.02, TILE_SIZE * 0.46);
          const mW = new THREE.Mesh(edgeWEGeo, eMatW);
          mW.position.set(-TILE_SIZE * 0.46, 0.02, 0);
          const mE = new THREE.Mesh(edgeWEGeo, eMatE);
          mE.position.set(TILE_SIZE * 0.46, 0.02, 0);
          tg.add(mN, mS, mW, mE);
          edges.n = mN;
          edges.s = mS;
          edges.w = mW;
          edges.e = mE;

          scene.add(tg);
          tileGroups.push(tg);
          tileMeshes.push(slab);
          tileOverlays.push(ov);
          tileEdgeMeshes.push(edges);
        }
      }

      // Midline glow divider between row 2 & 3
      const midLine = new THREE.Mesh(
        new THREE.BoxGeometry(W * STEP - 0.15, 0.018, 0.045),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.25 })
      );
      midLine.position.set(0, 0.015, 0);
      scene.add(midLine);

      // Cursor hover ring
      cursorRing = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.49, 24),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0 })
      );
      cursorRing.rotation.x = -Math.PI / 2;
      cursorRing.position.y = 0.03;
      scene.add(cursorRing);
    }

    function applyTheme(themeId) {
      if (!scene) return;
      currentTheme = themeId || 'burning_citadel';
      const pal = THEME_PALETTES[currentTheme] || THEME_PALETTES.burning_citadel;
      scene.background.setHex(pal.bg);
      scene.fog.color.setHex(pal.fog);
      hemiLight.color.setHex(pal.ambient);
      torchLights.forEach((l) => l.color.setHex(pal.torch));
      torchFlames.forEach((f) => f.material.color.setHex(pal.torch));

      const texA = createTileTexture(pal.stoneA, pal.stoneB);
      const texB = createTileTexture(pal.stoneB, pal.stoneA);
      for (let i = 0; i < tileMeshes.length; i++) {
        const gx = i % W;
        const gy = Math.floor(i / W);
        tileMeshes[i].material.map = (gx + gy) % 2 === 0 ? texA : texB;
        tileMeshes[i].material.needsUpdate = true;
      }

      if (backdropMesh) {
        backdropMesh.material.map = createBackdropTexture(currentTheme);
        backdropMesh.material.needsUpdate = true;
      }
      ambientMotes.forEach((m) => m.mesh.material.color.setHex(pal.torch));

      if (currentTheme.startsWith('field_')) {
        fieldCircle.material.color.setHex(pal.torch);
        fieldCircle.material.opacity = 0.36;
      } else {
        fieldCircle.material.opacity = 0;
      }
    }

    function createUnitView(unit) {
      const spec = resolveUnitSpec(unit);
      const scale = spec.scale || 1.0;
      const rootGroup = new THREE.Group();
      rootGroup.position.set(boardX(unit.x), 0, boardZ(unit.y));

      // Ground team ring
      const ringColor = unit.side === 'player' ? 0x3b82f6 : 0xef4444;
      const ringMat = new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.32 * scale, 0.43 * scale, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.022;
      rootGroup.add(ring);

      // Rotating 3D target reticle when enemy can be attacked / targeted
      const reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.45 * scale, 0.56 * scale, 6),
        new THREE.MeshBasicMaterial({
          color: 0xf87171,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
        })
      );
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.y = 0.032;
      rootGroup.add(reticle);

      // Soft contact shadow disc
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.35 * scale, 20),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.018;
      rootGroup.add(shadow);

      // Upright 2.5D illustrated standee mesh
      const standeeGroup = new THREE.Group();
      const standeeH = 1.28 * scale;
      const standeeW = 1.28 * scale;
      const tex = createStandeeTexture(unit);

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.22,
        side: THREE.DoubleSide,
        roughness: 0.65,
        metalness: 0.05,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      });

      const spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(standeeW, standeeH), mat);
      spriteMesh.position.y = standeeH * 0.48;
      spriteMesh.rotation.x = -0.26; // Tilted softly toward 2.5D quarter-view camera!
      spriteMesh.castShadow = true;
      spriteMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: tex,
        alphaTest: 0.22,
      });
      spriteMesh.userData = { tileX: unit.x, tileY: unit.y, uid: unit.uid };
      standeeGroup.add(spriteMesh);

      // Translucent 3D shield dome
      const shieldDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.56 * scale, 18, 12),
        new THREE.MeshBasicMaterial({
          color: 0x60a5fa,
          transparent: true,
          opacity: 0.22,
          wireframe: true,
        })
      );
      shieldDome.position.y = standeeH * 0.42;
      shieldDome.visible = unit.shield > 0;
      standeeGroup.add(shieldDome);

      // Invisible clickable hit cylinder around standing character
      const hitMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, standeeH, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = standeeH * 0.5;
      hitMesh.userData = { tileX: unit.x, tileY: unit.y, isUnitHit: true, side: unit.side, uid: unit.uid };
      standeeGroup.add(hitMesh);
      clickTargets.push(hitMesh);

      rootGroup.add(standeeGroup);
      scene.add(rootGroup);

      return {
        uid: unit.uid,
        side: unit.side,
        unit,
        spec,
        scale,
        standeeH,
        root: rootGroup,
        standeeGroup,
        spriteMesh,
        hitMesh,
        mat,
        ring,
        ringMat,
        reticle,
        shieldDome,
        gx: unit.x,
        gy: unit.y,
        vx: boardX(unit.x),
        vz: boardZ(unit.y),
        facingDir: unit.side === 'player' ? 1 : -1,
        walkQueue: [],
        walkPhase: Math.random() * Math.PI * 2,
        flashT: 0,
        lunge: null, // { tx, tz, t, dur }
        recoil: null, // { dx, dz, t, dur }
        dodge: null, // { dx, dz, t, dur }
        castPopT: 0,
        koT: -1,
      };
    }

    function queueWalkPath(uv, fromGx, fromGy, toGx, toGy) {
      if (fromGx === toGx && fromGy === toGy) return;
      const pts = [];
      let cx = fromGx;
      let cy = fromGy;
      while (cx !== toGx || cy !== toGy) {
        if (Math.abs(toGx - cx) >= Math.abs(toGy - cy)) {
          cx += toGx > cx ? 1 : -1;
        } else {
          cy += toGy > cy ? 1 : -1;
        }
        pts.push({ x: boardX(cx), z: boardZ(cy) });
      }
      uv.walkQueue = pts;
      uv.gx = toGx;
      uv.gy = toGy;
    }

    function sync(battle, uiState) {
      if (!ready || !battle) return;
      latestState = { battle, uiState };
      const {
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
        actionMode,
      } = uiState;

      applyTheme(battle.field ? battle.field.fieldId : battle.mapId);

      // Update 30 tiles highlight overlays & perimeters
      for (let gy = 0; gy < H; gy++) {
        for (let gx = 0; gx < W; gx++) {
          const idx = gy * W + gx;
          const key = `${gx},${gy}`;
          const ov = tileOverlays[idx];
          const edges = tileEdgeMeshes[idx];

          const isReach = reachableSet.has(key);
          const isTarget = actionMode === 'attack' && attackTargetMap.has(key);
          const isMoveTarget = actionMode === 'attack' && moveAttackMap && moveAttackMap.has(key);
          const isSkillTarget = (actionMode === 'skill' || actionMode === 'extra_skill') && skillTargetMap.has(key);
          const isMoveSkillTarget =
            (actionMode === 'skill' || actionMode === 'extra_skill') && moveSkillMap && moveSkillMap.has(key);
          const isSkillArea = skillAreaSet.has(key);
          const isThreat = enemyThreatSet && enemyThreatSet.has(key);
          const isSelected = !!(pos && pos.x === gx && pos.y === gy);
          const isOrigin = !!(movedInPreview && selectedUnit && selectedUnit.x === gx && selectedUnit.y === gy);

          if (isTarget) {
            ov.material.color.setHex(0xef4444);
            ov.material.opacity = 0.62;
          } else if (isMoveTarget) {
            ov.material.color.setHex(0xf97316);
            ov.material.opacity = 0.5;
          } else if (isSkillTarget) {
            ov.material.color.setHex(0xc084fc);
            ov.material.opacity = 0.64;
          } else if (isMoveSkillTarget) {
            ov.material.color.setHex(0xa855f7);
            ov.material.opacity = 0.46;
          } else if (isSkillArea) {
            ov.material.color.setHex(0x9333ea);
            ov.material.opacity = 0.34;
          } else if (isReach) {
            ov.material.color.setHex(0x2563eb);
            ov.material.opacity = 0.42;
          } else if (isThreat) {
            ov.material.color.setHex(0xdc2626);
            ov.material.opacity = 0.2;
          } else if (isOrigin) {
            ov.material.color.setHex(0xfacc15);
            ov.material.opacity = 0.2;
          } else {
            ov.material.opacity = 0;
          }

          const edgeColor = isThreat && !isReach ? 0xf87171 : 0xfde68a;
          edges.n.material.color.setHex(edgeColor);
          edges.s.material.color.setHex(edgeColor);
          edges.w.material.color.setHex(edgeColor);
          edges.e.material.color.setHex(edgeColor);

          edges.n.material.opacity = isReach && !reachableSet.has(`${gx},${gy - 1}`) ? 0.95 : isSelected ? 0.9 : isThreat && !enemyThreatSet.has(`${gx},${gy - 1}`) ? 0.55 : 0;
          edges.s.material.opacity = isReach && !reachableSet.has(`${gx},${gy + 1}`) ? 0.95 : isSelected ? 0.9 : isThreat && !enemyThreatSet.has(`${gx},${gy + 1}`) ? 0.55 : 0;
          edges.w.material.opacity = isReach && !reachableSet.has(`${gx - 1},${gy}`) ? 0.95 : isSelected ? 0.9 : isThreat && !enemyThreatSet.has(`${gx - 1},${gy}`) ? 0.55 : 0;
          edges.e.material.opacity = isReach && !reachableSet.has(`${gx + 1},${gy}`) ? 0.95 : isSelected ? 0.9 : isThreat && !enemyThreatSet.has(`${gx + 1},${gy}`) ? 0.55 : 0;
        }
      }

      // Sync standing units
      const activeUids = new Set();
      for (const u of [...battle.enemy, ...battle.player]) {
        const alive = u.hp > 0;
        if (!alive) {
          const existing = unitViews.get(u.uid);
          if (existing && existing.koT < 0) {
            existing.koT = 0;
            spawnBurst(existing.vx, 0.55, existing.vz, 0xf87171, 16);
          }
          continue;
        }
        activeUids.add(u.uid);
        const visualTile =
          selectedUnit && u.uid === selectedUnit.uid && pos ? { x: pos.x, y: pos.y } : { x: u.x, y: u.y };

        let uv = unitViews.get(u.uid);
        if (!uv) {
          uv = createUnitView({ ...u, x: visualTile.x, y: visualTile.y });
          unitViews.set(u.uid, uv);
        }
        uv.unit = u;
        uv.hitMesh.userData.tileX = visualTile.x;
        uv.hitMesh.userData.tileY = visualTile.y;
        uv.spriteMesh.userData.tileX = visualTile.x;
        uv.spriteMesh.userData.tileY = visualTile.y;

        if (uv.gx !== visualTile.x || uv.gy !== visualTile.y) {
          queueWalkPath(uv, uv.gx, uv.gy, visualTile.x, visualTile.y);
        }

        const isSel = !!(selectedUnit && selectedUnit.uid === u.uid);
        const uKey = `${visualTile.x},${visualTile.y}`;
        let targetKind = null;
        if (u.side === 'enemy') {
          if (actionMode === 'attack') {
            if (attackTargetMap.has(uKey)) targetKind = 'attack';
            else if (moveAttackMap && moveAttackMap.has(uKey)) targetKind = 'move_attack';
          } else if (actionMode === 'skill' || actionMode === 'extra_skill') {
            if (skillTargetMap.has(uKey)) targetKind = 'skill';
            else if (moveSkillMap && moveSkillMap.has(uKey)) targetKind = 'move_skill';
          }
        }
        uv.ringMat.color.setHex(isSel ? 0xfacc15 : u.side === 'player' ? 0x3b82f6 : 0xef4444);
        uv.ringMat.opacity = isSel ? 0.98 : 0.8;
        if (uv.reticle) {
          uv.reticle.material.opacity = targetKind ? 0.95 : 0;
          uv.reticle.material.color.setHex(
            targetKind === 'attack'
              ? 0xef4444
              : targetKind === 'move_attack'
                ? 0xf97316
                : 0xc084fc
          );
        }
        uv.shieldDome.visible = u.shield > 0;
        uv.mat.opacity = u.acted ? 0.68 : 1.0;

        ensureHudDom(uv, isSel, targetKind);
      }

      // Clean dead HUD cards immediately if unit marked KO
      for (const [uid, dom] of hudDomMap.entries()) {
        if (!activeUids.has(uid)) {
          dom.remove();
          hudDomMap.delete(uid);
        }
      }

      // Remove views belonging to a prior match completely
      for (const [uid, uv] of unitViews.entries()) {
        const inBattle = battle.player.some((x) => x.uid === uid) || battle.enemy.some((x) => x.uid === uid);
        if (!inBattle) {
          disposeUnitView(uid, uv);
        }
      }
    }

    function disposeUnitView(uid, uv) {
      scene.remove(uv.root);
      const idx = clickTargets.indexOf(uv.hitMesh);
      if (idx !== -1) clickTargets.splice(idx, 1);
      unitViews.delete(uid);
      const dom = hudDomMap.get(uid);
      if (dom) {
        dom.remove();
        hudDomMap.delete(uid);
      }
    }

    function ensureHudDom(uv, isSel, targetKind) {
      let el = hudDomMap.get(uv.uid);
      if (!el) {
        el = document.createElement('div');
        el.className = `hud3d-unit ${uv.side === 'player' ? 'ally' : 'enemy'}`;
        el.innerHTML = `
          <div class="hud3d-target-pill"></div>
          <div class="hud3d-badges"></div>
          <div class="hud3d-name"></div>
          <div class="hud3d-bar-wrap"><div class="hud3d-bar-fill"></div></div>
        `;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          if (onTileClickCb) onTileClickCb(uv.gx, uv.gy);
        });
        overlayEl.appendChild(el);
        hudDomMap.set(uv.uid, el);
      }
      el.classList.toggle('selected', isSel);
      el.classList.toggle('acted', !!uv.unit.acted);
      el.classList.toggle('targetable-hud', !!targetKind);
      const pill = el.querySelector('.hud3d-target-pill');
      if (targetKind === 'attack') {
        pill.textContent = '⚔️ 공격';
        pill.className = 'hud3d-target-pill atk';
      } else if (targetKind === 'move_attack') {
        pill.textContent = '⚔️ 이동공격';
        pill.className = 'hud3d-target-pill move-atk';
      } else if (targetKind === 'skill') {
        pill.textContent = '✨ 스킬';
        pill.className = 'hud3d-target-pill skill';
      } else if (targetKind === 'move_skill') {
        pill.textContent = '✨ 이동스킬';
        pill.className = 'hud3d-target-pill move-skill';
      } else {
        pill.textContent = '';
        pill.className = 'hud3d-target-pill hidden';
      }
      el.querySelector('.hud3d-name').textContent = uv.unit.name;
      const pct = Math.max(0, Math.min(100, Math.round((uv.unit.hp / uv.unit.maxHp) * 100)));
      el.querySelector('.hud3d-bar-fill').style.width = `${pct}%`;

      const badgeBox = el.querySelector('.hud3d-badges');
      let bHtml = '';
      if (uv.unit.shield > 0) bHtml += `<span class="hud3d-badge shield">🛡️${uv.unit.shield}</span>`;
      if (uv.unit.stunned > 0) bHtml += `<span class="hud3d-badge stun">💫기절</span>`;
      if (uv.unit.evasion >= 0.5) bHtml += `<span class="hud3d-badge eva">회피${Math.round(uv.unit.evasion * 100)}%</span>`;
      badgeBox.innerHTML = bHtml;
    }

    function spawnFloatText(worldX, worldY, worldZ, text, kind) {
      if (!overlayEl || !camera) return;
      const p = new THREE.Vector3(worldX, worldY, worldZ).project(camera);
      const cw = overlayEl.clientWidth || 440;
      const ch = overlayEl.clientHeight || 440;
      const sx = (p.x * 0.5 + 0.5) * cw;
      const sy = (-p.y * 0.5 + 0.5) * ch;
      const el = document.createElement('div');
      el.className = `hud3d-float-pop ${kind}`;
      el.textContent = text;
      el.style.left = `${sx}px`;
      el.style.top = `${sy}px`;
      overlayEl.appendChild(el);
      setTimeout(() => el.remove(), 950);
    }

    function spawnBurst(x, y, z, colorHex, count = 14) {
      const geo = new THREE.SphereGeometry(0.055, 6, 6);
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 2.4;
        scene.add(m);
        vfxObjects.push({
          kind: 'particle',
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 1.5 + Math.random() * 2.4,
          vz: Math.sin(ang) * spd,
          t: 0,
          dur: 0.45 + Math.random() * 0.25,
        });
      }
    }

    function spawnProjectile(x1, z1, x2, z2, colorHex, hit) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), mat);
      orb.position.set(x1, 0.72, z1);
      scene.add(orb);
      vfxObjects.push({
        kind: 'projectile',
        mesh: orb,
        x1,
        z1,
        x2,
        z2,
        colorHex,
        hit,
        t: 0,
        dur: 0.23,
      });
    }

    function spawnSlashArc(x, z, ang, colorHex) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.78, 18, 1, -0.9, 1.8), mat);
      mesh.position.set(x, 0.68, z);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = ang;
      scene.add(mesh);
      vfxObjects.push({ kind: 'slash', mesh, t: 0, dur: 0.26 });
    }

    function spawnShockwave(x, z, colorHex, maxR = 2.6) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.32, 32), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.08, z);
      scene.add(ring);
      vfxObjects.push({ kind: 'shockwave', mesh: ring, maxR, t: 0, dur: 0.5 });
    }

    function spawnBeam(coord, axis, colorHex) {
      const isRow = axis === 'row';
      const len = isRow ? W * STEP : H * STEP;
      const geo = new THREE.BoxGeometry(isRow ? len : 0.42, 0.34, isRow ? 0.42 : len);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(isRow ? 0 : boardX(coord), 0.32, isRow ? boardZ(coord) : 0);
      scene.add(mesh);
      vfxObjects.push({ kind: 'beam', mesh, t: 0, dur: 0.42 });
      shakeMag = Math.max(shakeMag, 0.14);
    }

    function triggerEvents(events = [], battle) {
      if (!ready || !battle) return;
      const moveEv = events.find((e) => e.type === 'move');
      const walkDelayMs = moveEv
        ? Math.min(340, (Math.abs(moveEv.to.x - moveEv.from.x) + Math.abs(moveEv.to.y - moveEv.from.y)) * 120)
        : 0;

      const runCombatFx = () => {
        if (!ready) return;
        for (const ev of events) {
          if (ev.type === 'attack' && ev.sourceUid && ev.targetUid) {
            const srcView = unitViews.get(ev.sourceUid);
            const dstView = unitViews.get(ev.targetUid);
            const srcUnit =
              battle.player.find((u) => u.uid === ev.sourceUid) ||
              battle.enemy.find((u) => u.uid === ev.sourceUid);
            if (srcView && dstView) {
              const dx = dstView.vx - srcView.vx;
              const dz = dstView.vz - srcView.vz;
              if (Math.abs(dx) > 0.05) srcView.facingDir = dx > 0 ? 1 : -1;
              const isMelee = srcUnit && srcUnit.range === 1;
              const col = ev.skill ? 0xc084fc : srcView.side === 'player' ? 0xfef08a : 0xf87171;
              if (isMelee) {
                srcView.lunge = { tx: dstView.vx, tz: dstView.vz, t: 0, dur: 0.3 };
                const ang = Math.atan2(dz, dx);
                setTimeout(() => {
                  if (ready) spawnSlashArc(dstView.vx, dstView.vz, -ang, col);
                }, 90);
              } else {
                srcView.castPopT = 0.24;
                spawnProjectile(srcView.vx, srcView.vz, dstView.vx, dstView.vz, col, ev.hit !== false);
              }
            }
          }

          if (ev.type === 'row_beam') spawnBeam(ev.y, 'row', 0xfb923c);
          if (ev.type === 'col_beam') spawnBeam(ev.x, 'col', 0x60a5fa);

          if (ev.type === 'aoe' || ev.type === 'field') {
            const wx = boardX(ev.x ?? 2);
            const wz = boardZ(ev.y ?? 2);
            const col = ev.fieldId === 'field_ares' ? 0xef4444 : ev.fieldId === 'field_selene' ? 0xa78bfa : 0xf43f5e;
            spawnShockwave(wx, wz, col, ev.type === 'field' ? 3.5 : 2.5);
            spawnBurst(wx, 0.5, wz, col, 24);
            shakeMag = Math.max(shakeMag, ev.type === 'field' ? 0.22 : 0.14);
          }

          if (ev.type === 'heal_wave') {
            const wx = boardX(ev.x ?? 2);
            const wz = boardZ(ev.y ?? 2);
            spawnShockwave(wx, wz, 0x4ade80, 2.2);
            spawnBurst(wx, 0.4, wz, 0x86efac, 16);
          }

          if (ev.targetUid) {
            const tv = unitViews.get(ev.targetUid);
            if (tv) {
              if (ev.type === 'damage') {
                tv.flashT = 0.16;
                tv.recoil = { dx: 0, dz: tv.side === 'enemy' ? -0.22 : 0.22, t: 0, dur: 0.22 };
                spawnBurst(tv.vx, 0.65, tv.vz, 0xfca5a5, 10);
                spawnFloatText(tv.vx, tv.standeeH + 0.15, tv.vz, `-${ev.amount}`, 'dmg');
                shakeMag = Math.max(shakeMag, ev.amount >= 50 ? 0.16 : 0.08);
              } else if (ev.type === 'miss') {
                tv.dodge = { dx: tv.side === 'enemy' ? 0.34 : -0.34, dz: 0, t: 0, dur: 0.28 };
                spawnFloatText(tv.vx, tv.standeeH + 0.15, tv.vz, 'MISS!', 'miss');
              } else if (ev.type === 'heal') {
                spawnBurst(tv.vx, 0.5, tv.vz, 0x4ade80, 10);
                spawnFloatText(tv.vx, tv.standeeH + 0.15, tv.vz, `+${ev.amount}`, 'heal');
              } else if (ev.type === 'shield') {
                spawnBurst(tv.vx, 0.6, tv.vz, 0x60a5fa, 10);
                spawnFloatText(tv.vx, tv.standeeH + 0.15, tv.vz, `🛡️+${ev.amount}`, 'shield');
              }
            }
          }
        }
      };

      if (walkDelayMs > 0) {
        setTimeout(runCombatFx, walkDelayMs);
      } else {
        runCombatFx();
      }
    }

    function bindEvents() {
      const dom = renderer.domElement;
      const pickTile = (clientX, clientY) => {
        const rect = dom.getBoundingClientRect();
        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickTargets, false);
        const ui = latestState?.uiState;
        const isEnemyTargetTile = (tx, ty) => {
          if (!ui) return false;
          const k = `${tx},${ty}`;
          if (ui.actionMode === 'attack') {
            return ui.attackTargetMap?.has(k) || ui.moveAttackMap?.has(k);
          }
          return ui.skillTargetMap?.has(k) || ui.moveSkillMap?.has(k);
        };

        // 1) Targetable enemy hitbox always wins over friendly units blocking camera ray
        for (const h of hits) {
          const ud = h.object.userData;
          if (ud && typeof ud.tileX === 'number' && isEnemyTargetTile(ud.tileX, ud.tileY)) {
            return { x: ud.tileX, y: ud.tileY };
          }
        }
        // 2) Walkable / ground floor tile slab beats front tall friendly hitboxes blocking behind tiles
        for (const h of hits) {
          const ud = h.object.userData;
          if (ud && ud.isSlab && typeof ud.tileX === 'number') {
            return { x: ud.tileX, y: ud.tileY };
          }
        }
        // 3) Fallback to unit body hitbox
        for (const h of hits) {
          const ud = h.object.userData;
          if (ud && typeof ud.tileX === 'number') {
            return { x: ud.tileX, y: ud.tileY };
          }
        }
        return null;
      };

      dom.addEventListener('pointermove', (e) => {
        const t = pickTile(e.clientX, e.clientY);
        if (t) {
          hoverTileKey = `${t.x},${t.y}`;
          cursorRing.position.set(boardX(t.x), 0.032, boardZ(t.y));
          cursorRing.material.opacity = 0.72;
        } else {
          hoverTileKey = null;
          cursorRing.material.opacity = 0;
        }
      });

      dom.addEventListener('pointerleave', () => {
        hoverTileKey = null;
        cursorRing.material.opacity = 0;
      });

      dom.addEventListener('click', (e) => {
        const t = pickTile(e.clientX, e.clientY);
        if (t && onTileClickCb) onTileClickCb(t.x, t.y);
      });
    }

    function handleResize() {
      if (!renderer || !camera || !mountEl) return;
      const w = mountEl.clientWidth || 440;
      const h = mountEl.clientHeight || 440;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function startLoop() {
      if (!ready || rafId) return;
      lastTs = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        updateFrame(now * 0.001, dt);
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function updateFrame(timeSec, dt) {
      // Flicker corner torches & rotate magic ring
      torchFlames.forEach((f, idx) => {
        const p = 0.85 + Math.sin(timeSec * 6.5 + idx * 1.7) * 0.18;
        f.scale.set(p, p * 1.25, p);
        f.rotation.y += dt * 1.5;
      });
      torchLights.forEach((l, idx) => {
        l.intensity = 0.85 + Math.sin(timeSec * 7.1 + idx * 2.1) * 0.16;
      });
      if (fieldCircle && fieldCircle.material.opacity > 0) {
        fieldCircle.rotation.z += dt * 0.45;
      }

      ambientMotes.forEach((m, idx) => {
        m.mesh.position.y += m.vy * dt;
        m.mesh.position.x += Math.sin(timeSec * 1.4 + m.phase + idx) * 0.16 * dt;
        if (m.mesh.position.y > 3.8) {
          m.mesh.position.y = 0.18;
          m.mesh.position.x = (Math.random() - 0.5) * 8.5;
        }
      });

      // Camera shake decay
      if (shakeMag > 0.002) {
        camera.position.set(
          camBasePos.x + (Math.random() - 0.5) * shakeMag,
          camBasePos.y + (Math.random() - 0.5) * shakeMag * 0.6,
          camBasePos.z + (Math.random() - 0.5) * shakeMag
        );
        shakeMag *= Math.pow(0.04, dt);
      } else {
        shakeMag = 0;
        camera.position.copy(camBasePos);
      }
      camera.lookAt(camLookTarget);

      // Update standing unit walks, idles, lunges, knockbacks & projected HUD
      const cw = overlayEl ? overlayEl.clientWidth || 440 : 440;
      const ch = overlayEl ? overlayEl.clientHeight || 440 : 440;

      for (const [uid, uv] of [...unitViews.entries()]) {
        // KO fade-out animation
        if (uv.koT >= 0) {
          uv.koT += dt;
          const p = Math.min(1, uv.koT / 0.45);
          uv.standeeGroup.scale.setScalar(Math.max(0.01, 1 - p));
          uv.standeeGroup.rotation.z = (uv.side === 'player' ? -1 : 1) * p * 0.8;
          uv.mat.opacity = 1 - p;
          if (p >= 1) disposeUnitView(uid, uv);
          continue;
        }

        let hopY = 0;
        let tiltZ = 0;
        let breath = 1;

        // Smooth multi-step tile walk
        if (uv.walkQueue.length > 0) {
          const wp = uv.walkQueue[0];
          const dx = wp.x - uv.vx;
          const dz = wp.z - uv.vz;
          const dist = Math.hypot(dx, dz);
          const spd = 6.2;
          if (Math.abs(dx) > 0.02) uv.facingDir = dx > 0 ? 1 : -1;

          if (dist <= spd * dt) {
            uv.vx = wp.x;
            uv.vz = wp.z;
            uv.walkQueue.shift();
          } else {
            uv.vx += (dx / dist) * spd * dt;
            uv.vz += (dz / dist) * spd * dt;
          }
          uv.walkPhase += dt * 16;
          hopY = Math.abs(Math.sin(uv.walkPhase)) * 0.17;
          tiltZ = Math.sin(uv.walkPhase) * 0.08;
        } else {
          // Gentle alive idle breathing / hover
          const bob = Math.sin(timeSec * 2.8 + uv.walkPhase) * 0.032;
          hopY = uv.spec.ghost ? 0.12 + bob * 1.8 : 0;
          breath = 1 + Math.sin(timeSec * 3.1 + uv.walkPhase) * 0.025;
        }
        uv.spriteMesh.scale.set(uv.facingDir * (2 - breath), breath, 1);

        let offX = 0;
        let offZ = 0;

        // Melee Lunge
        if (uv.lunge) {
          uv.lunge.t += dt;
          const p = Math.min(1, uv.lunge.t / uv.lunge.dur);
          const s = Math.sin(p * Math.PI);
          offX += (uv.lunge.tx - uv.vx) * 0.56 * s;
          offZ += (uv.lunge.tz - uv.vz) * 0.56 * s;
          hopY += s * 0.22;
          tiltZ += uv.facingDir * -0.18 * s;
          if (p >= 1) uv.lunge = null;
        }

        // Recoil knockback
        if (uv.recoil) {
          uv.recoil.t += dt;
          const p = Math.min(1, uv.recoil.t / uv.recoil.dur);
          const s = Math.sin(p * Math.PI);
          offX += uv.recoil.dx * s;
          offZ += uv.recoil.dz * s;
          tiltZ += (uv.side === 'enemy' ? -1 : 1) * 0.22 * s;
          if (p >= 1) uv.recoil = null;
        }

        // Evasion sidestep on MISS
        if (uv.dodge) {
          uv.dodge.t += dt;
          const p = Math.min(1, uv.dodge.t / uv.dodge.dur);
          const s = Math.sin(p * Math.PI);
          offX += uv.dodge.dx * s;
          hopY += s * 0.14;
          if (p >= 1) uv.dodge = null;
        }

        // Cast / ranged pop
        if (uv.castPopT > 0) {
          uv.castPopT = Math.max(0, uv.castPopT - dt);
          hopY += Math.sin((uv.castPopT / 0.24) * Math.PI) * 0.16;
        }

        // White hit flash decay
        if (uv.flashT > 0) {
          uv.flashT = Math.max(0, uv.flashT - dt);
          uv.mat.emissive.setHex(0xffffff);
          uv.mat.emissiveIntensity = (uv.flashT / 0.16) * 0.85;
        } else {
          uv.mat.emissiveIntensity = 0;
        }

        uv.root.position.set(uv.vx + offX, 0, uv.vz + offZ);
        uv.standeeGroup.position.y = hopY;
        uv.standeeGroup.rotation.z = tiltZ;
        if (uv.reticle && uv.reticle.material.opacity > 0) {
          uv.reticle.rotation.z += dt * 2.4;
          const rp = 1 + Math.sin(timeSec * 6) * 0.08;
          uv.reticle.scale.set(rp, rp, 1);
        }

        // Project 3D head position to HUD overlay
        const hudEl = hudDomMap.get(uid);
        if (hudEl) {
          const headWorld = new THREE.Vector3(uv.vx + offX, uv.standeeH + hopY + 0.08, uv.vz + offZ);
          headWorld.project(camera);
          hudEl.style.left = `${(headWorld.x * 0.5 + 0.5) * cw}px`;
          hudEl.style.top = `${(-headWorld.y * 0.5 + 0.5) * ch}px`;
        }
      }

      // Update 3D projectiles, slashes, beams, shockwaves & particles
      for (let i = vfxObjects.length - 1; i >= 0; i--) {
        const fx = vfxObjects[i];
        fx.t += dt;
        const p = Math.min(1, fx.t / fx.dur);

        if (fx.kind === 'particle') {
          fx.mesh.position.x += fx.vx * dt;
          fx.mesh.position.y += fx.vy * dt;
          fx.mesh.position.z += fx.vz * dt;
          fx.vy -= 6.5 * dt;
          fx.mesh.material.opacity = 1 - p;
          fx.mesh.scale.setScalar(1 - p * 0.6);
        } else if (fx.kind === 'projectile') {
          fx.mesh.position.x = fx.x1 + (fx.x2 - fx.x1) * p;
          fx.mesh.position.z = fx.z1 + (fx.z2 - fx.z1) * p;
          fx.mesh.position.y = 0.72 + Math.sin(p * Math.PI) * 0.42;
          if (p >= 1) {
            spawnBurst(fx.x2, 0.65, fx.z2, fx.hit ? fx.colorHex : 0x94a3b8, fx.hit ? 14 : 5);
          }
        } else if (fx.kind === 'slash') {
          fx.mesh.scale.setScalar(0.85 + p * 0.55);
          fx.mesh.material.opacity = 1 - p;
        } else if (fx.kind === 'shockwave') {
          const s = 1 + p * (fx.maxR / 0.25);
          fx.mesh.scale.set(s, s, 1);
          fx.mesh.material.opacity = (1 - p) * 0.8;
        } else if (fx.kind === 'beam') {
          fx.mesh.material.opacity = (1 - p) * 0.9;
          fx.mesh.scale.y = 1 + Math.sin(p * Math.PI) * 0.8;
        }

        if (p >= 1) {
          scene.remove(fx.mesh);
          if (fx.mesh.material) fx.mesh.material.dispose();
          vfxObjects.splice(i, 1);
        }
      }
    }

    function clearUnits() {
      for (const [uid, uv] of [...unitViews.entries()]) {
        disposeUnitView(uid, uv);
      }
      if (overlayEl) overlayEl.innerHTML = '';
    }

    return {
      init,
      isReady: () => ready,
      sync,
      triggerEvents,
      startLoop,
      stopLoop,
      clearUnits,
      handleResize,
    };
  })();

  root.TurnRpgArena3D = TurnRpgArena3D;
})(typeof window !== 'undefined' ? window : this);
