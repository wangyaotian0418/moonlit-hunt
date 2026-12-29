// 《月夜猎魔》首领预警与核心流程回归测试
// 运行：node --test tests/boss-warning.test.mjs
// 默认读取同级目录上一层的 game.js；也可用 GAME_JS=/path/to/game.js 指定。
// 方法：用 DOM/Canvas 桩在 vm 中加载真实 game.js，并在同一作用域追加只读探针
// 暴露内部状态（不修改游戏源码），以固定步长驱动 update/draw 做确定性断言。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const gamePath = process.env.GAME_JS || path.join(here, '..', 'game.js')
const source = fs.readFileSync(gamePath, 'utf8')

const PROBE = `
;globalThis.__game = {
  get state(){return state}, get time(){return time}, set time(v){time=v},
  get p(){return p}, get enemies(){return enemies}, set enemies(v){enemies=v},
  get shots(){return shots}, set shots(v){shots=v},
  get boss(){return boss}, get nextVolley(){return nextVolley}, set nextVolley(v){nextVolley=v},
  get warning(){return warning}, get kills(){return kills},
  get W(){return W}, get H(){return H}, get stick(){return stick},
  set spawn(v){spawn=v},
  start, update, draw, pause, play, home, hurt, frame, clock,
}`

function loadGame(viewport = { width: 1280, height: 720 }) {
  const calls = []
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k]
      return (...args) => { calls.push([k, ...args]) }
    },
    set(t, k, v) { t[k] = v; return true },
  })
  class El {
    constructor(id) {
      this.id = id; this.tagName = 'DIV'; this.hidden = false
      this.children = []; this.textContent = ''; this.className = ''
      this.onclick = null; this.onpointerdown = null; this._innerHTML = ''
    }
    set innerHTML(v) { this._innerHTML = v; if (v === '') this.children = [] }
    get innerHTML() { return this._innerHTML }
    append(...els) { this.children.push(...els) }
    querySelector() { return this.children.find(e => e.tagName === 'BUTTON') || null }
    setAttribute(k, v) { this[k] = v }
    setPointerCapture() {}
    click() { this.onclick?.() }
    getContext() { return ctx }
  }
  const elements = new Map()
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new El(id))
      return elements.get(id)
    },
    createElement(tag) { const e = new El(''); e.tagName = tag.toUpperCase(); return e },
    fullscreenElement: null,
    documentElement: { requestFullscreen() {} },
  }
  let seed = 123456789
  const seededMath = Object.create(Math)
  seededMath.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const sandbox = {
    document, window: {}, innerWidth: viewport.width, innerHeight: viewport.height,
    localStorage: {}, performance: { now: () => 0 },
    requestAnimationFrame: () => {}, console, Math: seededMath,
    onkeydown: null, onkeyup: null, onblur: null,
  }
  vm.createContext(sandbox)
  vm.runInContext(source + PROBE, sandbox, { filename: 'game.js' })
  return { g: sandbox.__game, sandbox, elements, calls }
}

// 以固定步长推进游戏时间（默认 240Hz，保证 0.7s 预警窗口被精确采样）
function advance(g, seconds, dt = 1 / 240) {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps && g.state === 'play'; i++) g.update(dt)
}
function quiet(g) { // 清场并停刷怪、保命，隔离被测逻辑
  g.enemies = g.boss ? [g.boss] : []
  g.spawn = 9999
  g.p.hp = g.p.max = 100000
  g.p.shield = 9999
}
// 开局并推进到魔王已刷出（02:30）、首轮齐射前
function bossScene(viewport) {
  const env = loadGame(viewport); const { g } = env
  g.start(); quiet(g); g.time = 149.9
  advance(g, 0.2) // -> 150.1，魔王刷出，nextVolley=152
  quiet(g)
  assert.ok(g.boss, 'boss should exist')
  return env
}
const evilShots = g => g.shots.filter(s => s.evil)
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps

test('键盘移动、冲刺与 Esc 暂停/继续', () => {
  const { g, sandbox } = loadGame()
  g.start(); quiet(g)
  sandbox.onkeydown({ code: 'KeyD', repeat: false, preventDefault() {} })
  advance(g, 0.5, 1 / 60)
  assert.ok(g.p.x > 80, `D 应向右移动，x=${g.p.x}`)
  assert.ok(near(g.p.angle, 0))
  sandbox.onkeyup({ code: 'KeyD' })
  const x0 = g.p.x, y0 = g.p.y
  sandbox.onkeydown({ code: 'KeyW', repeat: false, preventDefault() {} })
  advance(g, 0.5, 1 / 60)
  assert.ok(g.p.y < y0 - 80 && near(g.p.x, x0, 1e-6), 'W 应向上移动')
  sandbox.onkeyup({ code: 'KeyW' })
  sandbox.onkeydown({ code: 'Space', repeat: false, preventDefault() {} })
  assert.ok(g.p.dash > 0 && g.p.cd > 2.9, '空格应触发冲刺并进入 3s 冷却')
  sandbox.onkeydown({ code: 'Escape', repeat: false, preventDefault() {} })
  assert.equal(g.state, 'pause')
  const t = g.time
  g.frame(100000) // 暂停时帧回调不得推进时间
  assert.equal(g.time, t)
  sandbox.onkeydown({ code: 'Escape', repeat: false, preventDefault() {} })
  assert.equal(g.state, 'play')
})

test('触屏摇杆移动与冲刺按钮', () => {
  const { g, elements } = loadGame()
  g.start(); quiet(g)
  const canvas = elements.get('arena')
  canvas.onpointerdown({ pointerId: 1, clientX: 640, clientY: 360 })
  assert.ok(g.stick, '按下应建立摇杆')
  assert.equal(elements.get('dash').hidden, false, '触屏后冲刺按钮应显示')
  canvas.onpointermove({ pointerId: 1, clientX: 760, clientY: 360 })
  advance(g, 0.5, 1 / 60)
  assert.ok(g.p.x > 80, `拖动向右应移动，x=${g.p.x}`)
  elements.get('dash').onpointerdown()
  assert.ok(g.p.dash > 0, '点冲刺按钮应冲刺')
  canvas.onlostpointercapture({ pointerId: 1 })
  assert.equal(g.stick, null)
})

test('升级暂停：弹出三选一、时间冻结、数字键选择后继续', () => {
  const { g, sandbox, elements } = loadGame()
  g.start(); quiet(g)
  g.p.xp = g.p.need
  advance(g, 0.05, 1 / 60)
  assert.equal(g.state, 'level')
  assert.equal(elements.get('choices').children.length, 3)
  const t = g.time
  g.frame(100000)
  assert.equal(g.time, t, '升级暂停期间时间应冻结')
  sandbox.onkeydown({ code: 'Digit1', key: '1', repeat: false, preventDefault() {} })
  assert.equal(g.state, 'play')
  assert.equal(g.p.level, 2)
})

test('02:30 刷王：此前无王，刷出属性与首轮齐射时刻不变', () => {
  const { g } = loadGame()
  g.start(); quiet(g); g.time = 149.9
  advance(g, 0.09) // 149.99
  assert.equal(g.boss, null)
  advance(g, 0.02) // 越过 150
  assert.ok(g.boss)
  assert.equal(g.boss.type, 3)
  assert.equal(g.boss.hp, 1650)
  assert.equal(g.boss.r, 44)
  assert.equal(g.nextVolley, 152)
  assert.equal(g.clock(150), '02:30')
})

test('预警：发射前 0.7s 锁定 16 条方向线，角度与实际弹道一致且不随玩家移动改变', () => {
  const { g, calls } = bossScene()
  advance(g, 1.19) // 151.29：距齐射 0.71s
  assert.equal(g.warning, null, '0.7s 之前不应出现预警')
  advance(g, 0.02) // 151.31：进入预警窗口
  assert.ok(g.warning, '发射前 0.7s 应出现预警')
  assert.equal(g.warning.angles.length, 16)
  const locked = [...g.warning.angles]
  const baseAtLock = Math.atan2(g.p.y - g.boss.y, g.p.x - g.boss.x)
  assert.ok(near(Math.cos(locked[0]), Math.cos(baseAtLock), 0.02) && near(Math.sin(locked[0]), Math.sin(baseAtLock), 0.02), '首线应指向锁定瞬间玩家方向')
  for (let j = 1; j < 16; j++)
    assert.ok(near(locked[j] - locked[0], j * Math.PI * 2 / 16, 1e-9), '16 线应均分 360°')

  // 绘制核对：16 条 moveTo->lineTo，起点为魔王，方向=锁定角，长度=弹速*寿命=775
  calls.length = 0
  g.draw()
  const moves = calls.filter(c => c[0] === 'moveTo')
  const lines = calls.filter(c => c[0] === 'lineTo')
  assert.equal(moves.length, 16)
  assert.equal(lines.length, 16)
  for (let j = 0; j < 16; j++) {
    assert.ok(near(moves[j][1], g.boss.x, 1e-6) && near(moves[j][2], g.boss.y, 1e-6))
    const dx = lines[j][1] - moves[j][1], dy = lines[j][2] - moves[j][2]
    assert.ok(near(Math.hypot(dx, dy), 775, 1e-6), '预警线长度应等于弹道射程 775')
    assert.ok(near(Math.atan2(dy, dx), Math.atan2(Math.sin(locked[j]), Math.cos(locked[j])), 1e-9))
  }

  // 锁定后玩家瞬移，齐射角度仍为锁定角
  g.p.x += 0; g.p.y -= 600
  g.shots = []
  advance(g, 0.75) // 越过 152 齐射
  const shots = evilShots(g)
  assert.equal(shots.length, 16)
  assert.equal(g.warning, null, '齐射后预警应清除')
  for (let j = 0; j < 16; j++)
    assert.ok(near(shots[j].a, locked[j], 1e-12), `第 ${j} 发角度应与预警线一致`)
  assert.ok(near(g.nextVolley, 152 + 2.6, 0.01), `间隔应保持 2.6s，nextVolley=${g.nextVolley}`)
})

test('预警：第二轮重新锁定（间隔 2.6s、预警提前 0.7s）', () => {
  const { g } = bossScene()
  advance(g, 1.95) // 越过首轮 152
  assert.equal(evilShots(g).length, 16)
  g.shots = []; quiet(g)
  advance(g, 1.9) // 约 153.95，进入第二轮预警（约154.6-0.7=153.9）且未齐射
  assert.ok(g.warning, '第二轮发射前 0.7s 应再次预警')
  assert.equal(g.warning.angles.length, 16)
})

test('暂停冻结预警：暂停期间不推进，恢复后按剩余时间齐射', () => {
  const { g } = bossScene()
  advance(g, 1.3) // 151.4，预警中
  assert.ok(g.warning)
  const locked = [...g.warning.angles]
  g.pause()
  assert.equal(g.state, 'pause')
  const t = g.time
  g.frame(100000); g.frame(200000)
  assert.equal(g.time, t, '暂停应冻结时间')
  assert.deepEqual([...g.warning.angles], locked, '暂停应保留锁定角度')
  assert.equal(evilShots(g).length, 0)
  g.play()
  g.shots = []
  advance(g, 0.65) // 剩余约 0.6s，越过齐射
  assert.equal(evilShots(g).length, 16)
  for (let j = 0; j < 16; j++) assert.ok(near(evilShots(g)[j].a, locked[j], 1e-12))
})

test('击杀清除预警：预警中击杀魔王不再齐射', () => {
  const { g } = bossScene()
  advance(g, 1.3)
  assert.ok(g.warning)
  g.hurt(g.boss, 99999)
  assert.equal(g.boss, null)
  assert.equal(g.warning, null, '击杀后预警应清除')
  g.shots = []
  advance(g, 3)
  assert.equal(evilShots(g).length, 0, '魔王死后不应再齐射')
})

test('重开清除预警：预警中重开状态全重置', () => {
  const { g } = bossScene()
  advance(g, 1.3)
  assert.ok(g.warning)
  g.start()
  assert.equal(g.warning, null)
  assert.equal(g.boss, null)
  assert.equal(g.time, 0)
  assert.equal(g.shots.length, 0)
  assert.equal(g.state, 'play')
})

// 从绘制调用中提取边缘箭头：以箭头尖端 moveTo(20,0) 为标志，
// 其前最近的 translate/rotate 即箭头位置与角度；同时收集全部 fillText。
function edgeArrow(calls) {
  const i = calls.findIndex(c => c[0] === 'moveTo' && c[1] === 20 && c[2] === 0)
  if (i < 0) return null
  let pos = null, angle = null
  for (let j = i - 1; j >= 0 && (!pos || angle === null); j--) {
    if (!pos && calls[j][0] === 'translate') pos = { x: calls[j][1], y: calls[j][2] }
    if (angle === null && calls[j][0] === 'rotate') angle = calls[j][1]
  }
  return { ...pos, angle }
}
// 与 style.css / HUD 布局对应的禁区（游戏坐标），箭头圆盘半径 24 不得侵入
function hudZones(g, vw, vh) {
  const scale = Math.min(vw, vh) / 660
  return {
    状态框: [13, 19, 181, 85],
    魔王血条: [g.W / 2 - 150, 80, g.W / 2 + 150, 109],
    右上按钮: [g.W - (.024 * g.W + 160 / scale), .035 * g.H, g.W, .035 * g.H + 44 / scale],
    冲刺键: [g.W - (.05 * g.W + 76 / scale), g.H - (.06 * g.H + 76 / scale), g.W - .05 * g.W, g.H - .06 * g.H],
  }
}
function assertArrowClear(g, vw, vh, arrow, label) {
  assert.ok(arrow, `${label}：应显示边缘箭头`)
  assert.ok(arrow.x >= 24 && arrow.x <= g.W - 24 && arrow.y >= 24 && arrow.y <= g.H - 24,
    `${label}：箭头应在屏幕内，(${arrow.x},${arrow.y})`)
  for (const [name, [x1, y1, x2, y2]] of Object.entries(hudZones(g, vw, vh))) {
    const cx = Math.max(x1, Math.min(x2, arrow.x)), cy = Math.max(y1, Math.min(y2, arrow.y))
    assert.ok(Math.hypot(arrow.x - cx, arrow.y - cy) >= 24,
      `${label}：箭头不得侵入${name}，箭头(${arrow.x.toFixed(1)},${arrow.y.toFixed(1)})`)
  }
}

test('边缘指向 960×600：上下左右与四角，射线交安全矩形、无文字、不撞 HUD/冲刺键', () => {
  const vw = 960, vh = 600
  const { g, calls } = bossScene({ width: vw, height: vh })
  // 960×600: scale=600/660, W=1056, H=660；安全矩形 left=34 right=1022 top=140 bottom≈508.8
  assert.ok(near(g.W, 1056, 1e-6) && near(g.H, 660, 1e-6))
  const bottom = .94 * 660 - 76 / (600 / 660) - 28
  const cases = [
    // [名称, 魔王偏移, 期望箭头位置, 期望角度]
    ['右', [5000, 0], [1022, 330], 0],
    ['左', [-5000, 0], [34, 330], Math.PI],
    ['上', [0, -5000], [528, 140], -Math.PI / 2],
    ['下', [0, 5000], [528, bottom], Math.PI / 2],
    ['右下角', [5000, 5000], [528 + (bottom - 330), bottom], Math.PI / 4],
    ['右上角', [5000, -5000], [528 + 190, 140], -Math.PI / 4],
    ['左下角', [-5000, 5000], [528 - (bottom - 330), bottom], Math.PI * 3 / 4],
    ['左上角', [-5000, -5000], [528 - 190, 140], -Math.PI * 3 / 4],
    // 浅角度右下：箭头落在底边冲刺键正上方，最易挤压的方向
    ['右下浅角', [5000, 2160], [528 + (bottom - 330) * 5000 / 2160, bottom], Math.atan2(2160, 5000)],
  ]
  for (const [name, [dx, dy], [ex, ey], ea] of cases) {
    g.boss.x = g.p.x + dx; g.boss.y = g.p.y + dy
    calls.length = 0; g.draw()
    const arrow = edgeArrow(calls)
    assertArrowClear(g, vw, vh, arrow, name)
    assert.ok(near(arrow.x, ex, 1e-6) && near(arrow.y, ey, 1e-6),
      `${name}：箭头应位于射线与安全矩形交点 (${ex},${ey})，实际 (${arrow.x},${arrow.y})`)
    assert.ok(near(Math.cos(arrow.angle), Math.cos(ea), 1e-9) && near(Math.sin(arrow.angle), Math.sin(ea), 1e-9),
      `${name}：箭头角度应指向魔王`)
    // 无边缘文字：'暗月魔王' 只剩血条上方一处 HUD 标签
    const labels = calls.filter(c => c[0] === 'fillText' && c[1] === '暗月魔王')
    assert.equal(labels.length, 1, `${name}：不应有边缘文字`)
    assert.ok(near(labels[0][2], g.W / 2, 1e-6) && near(labels[0][3], 91, 1e-6))
  }
  // 魔王在屏内不显示箭头
  g.boss.x = g.p.x + 200; g.boss.y = g.p.y
  calls.length = 0; g.draw()
  assert.equal(edgeArrow(calls), null, '魔王在屏内不应显示边缘箭头')
})

test('边缘指向小屏：竖屏 375×667 与横屏 667×375 不撞 HUD/冲刺键', () => {
  for (const [vw, vh] of [[375, 667], [667, 375], [320, 480]]) {
    const { g, calls } = bossScene({ width: vw, height: vh })
    for (const [name, dx, dy] of [['右下', 5000, 5000], ['右上', 5000, -5000], ['上', 0, -5000], ['下', 0, 5000], ['左', -5000, 0]]) {
      g.boss.x = g.p.x + dx; g.boss.y = g.p.y + dy
      calls.length = 0; g.draw()
      const arrow = edgeArrow(calls)
      assertArrowClear(g, vw, vh, arrow, `${vw}×${vh} ${name}`)
      const ea = Math.atan2(dy, dx)
      assert.ok(near(Math.cos(arrow.angle), Math.cos(ea), 1e-9) && near(Math.sin(arrow.angle), Math.sin(ea), 1e-9),
        `${vw}×${vh} ${name}：箭头角度应指向魔王`)
      // 箭头应落在玩家->魔王射线上（与方向向量共线且同向）
      const ax = arrow.x - g.W / 2, ay = arrow.y - g.H / 2
      assert.ok(near(ax * dy - ay * dx, 0, 1e-6) && ax * dx + ay * dy > 0,
        `${vw}×${vh} ${name}：箭头应在玩家到魔王射线上`)
    }
  }
})
test('原始伤害与弹速不变：命中扣 16、弹速 155', () => {
  const { g } = bossScene()
  g.shots = [{ x: g.p.x + 300, y: g.p.y, a: 0, life: 5, evil: true }]
  const x0 = g.shots[0].x
  advance(g, 0.1, 1 / 60)
  assert.ok(near(g.shots[0].x - x0, 15.5, 0.6), `弹速应为 155，位移=${g.shots[0].x - x0}`)
  g.p.hp = 100; g.p.max = 100; g.p.shield = 0
  g.shots = [{ x: g.p.x, y: g.p.y, a: 0, life: 5, evil: true }]
  advance(g, 0.02, 1 / 60)
  assert.equal(g.p.hp, 84, '魔王弹命中应扣 16')
})

test('击杀魔王后存活到 03:00 胜利', () => {
  const { g, elements } = bossScene()
  g.hurt(g.boss, 99999)
  quiet(g); g.shots = []; g.time = 179.9
  advance(g, 0.2, 1 / 60)
  assert.equal(g.state, 'end')
  assert.match(elements.get('panel').innerHTML, /黎明降临/)
})

test('超时未击杀魔王失败', () => {
  const { g, elements } = bossScene()
  g.boss.x = g.p.x + 3000; g.nextVolley = 9999; quiet(g)
  g.time = 179.9
  advance(g, 0.2, 1 / 60)
  assert.equal(g.state, 'end')
  assert.match(elements.get('panel').innerHTML, /魔王仍在/)
})

test('连续重开两次：每局状态完整重置且可继续游玩', () => {
  const { g, sandbox } = loadGame()
  for (let round = 0; round < 2; round++) {
    g.start()
    assert.equal(g.state, 'play')
    assert.equal(g.time, 0)
    assert.equal(g.kills, 0)
    assert.equal(g.p.hp, 100)
    assert.equal(g.boss, null)
    assert.equal(g.warning, null)
    assert.equal(g.enemies.length, 12)
    quiet(g)
    sandbox.onkeydown({ code: 'KeyD', repeat: false, preventDefault() {} })
    advance(g, 0.3, 1 / 60)
    sandbox.onkeyup({ code: 'KeyD' })
    assert.ok(g.p.x > 40, `第 ${round + 1} 局应可移动`)
    g.p.hp = 37 // 弄脏状态，验证下一局重置
  }
  g.start()
  assert.equal(g.p.hp, 100)
  assert.equal(g.time, 0)
})
