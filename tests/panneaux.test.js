'use strict';
// Panneaux en jeu : a deplacer et a verrouiller ; HUD CMRT corrige : penalites lisibles, classement avec une case pour le nom et une colonne de penalites
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const Apps = require('../app/lib/apps');
const P = require('../app/lib/partage');
const PY = ['python3', 'python'].find(p => cp.spawnSync(p, ['-c', 'import lupa.luajit21']).status === 0);
const lancer = args => { const r = cp.spawnSync(PY, args, { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) }); assert.strictEqual(r.status, 0, r.stdout + r.stderr); return r.stdout; };

const PENALTY = ['local mod = {}', "local settings = require('common.settings')", 'function mod.main()', '    local app_size = vec2(1, 1)', '    local penalty_time = RareData.timePenalty[my_car.index] or 0', '    -- Assuming APPNAMES is in settings', 'end', 'return mod', ''];
// memes lignes que le classement du HUD, reduit a ce que les corrections touchent
const LB = `local module = {}
local function lignes() end
function module.main()
    local lap_text = "Lap:"
    local race_lap_string = string.format("%d / %d", 1, 12)
    ENTETE = lap_text .. ' ' .. race_lap_string
    local longest_playername_width = 0
    for i = 1, #leaderboard do
        local playername = ac.getDriverName(leaderboard[i].car.index)
        playername = ac.getDriverName(leaderboard[i].car.index)
        if Leaderboard_ScrollLongNames == false then longest_playername_width = math.max(longest_playername_width, ui.measureDWriteText(playername, normal_fontsize).x) end
    end
    local textsize_L = ui.measureDWriteText('L', normal_fontsize)
    ui.popDWriteFont()
    local border_pad = 12
    local max_space_for_drivernames = longest_playername_width
    if Leaderboard_ScrollLongNames then
        max_space_for_drivernames = 150 * LeaderboardScale
    end
    local max_leftside_width = rect_size.x + quad_padding * 2 + text_pad.x * 2 + max_space_for_drivernames + longest_number_width + textsize_L.x + border_pad
    
    if Leaderboard_ShowTyres then
        max_leftside_width = max_leftside_width + longest_compound_shortname + text_pad.x * 6
    end
    local board_width = max_leftside_width
    if flag_text == '' then
        show_banner = false
    end
        for i = 1, #leaderboard do
            local data_to_draw = { car_index = leaderboard[i].car.index }
            local line_text = ''
            local line_tl = vec2(0, i * line_height)
            local mouse_in_line = settings.is_inside()
            if true then
                local name_text_pos = line_tl + vec2(quad_padding * 2 + rect_size.x, 0) + text_pad
                line_text = ac.getDriverName(data_to_draw.car_index)
                local driver_name_size = ui.measureDWriteText(line_text, normal_fontsize)
                local space_for_text = max_space_for_drivernames
                local scroll_timer = driver_name_size.x > space_for_text and 1 or nil
                if scroll_timer == nil or Leaderboard_ScrollLongNames == false then
                    ui.dwriteDrawText(line_text, normal_fontsize, name_text_pos, 1)
                else
                    GLISSE[#GLISSE + 1] = line_text
                    ui.endGradientShade(name_text_pos)
                end
            end
            ui.popDWriteFont()
            local line_tr = line_tl + vec2(board_width, 0)
            local lap_text_tl = line_tr + vec2(-text_pad.x - border_pad - longest_number_width, text_pad.y)
            if Leaderboard_ShowTyres then
                local tire_shortname = nil
                PNEUS[#PNEUS + 1] = lap_text_tl.x - text_pad.x * 3 - longest_compound_shortname
            end
        end
end
return module
`;
const WIN = n => '[WINDOW_...]\r\nNAME = CMRT ' + n + '\r\nFUNCTION_MAIN = ' + (n === 'Penalty' ? 'penalty' : 'x') + 'Main\r\nSIZE = 10, 10\r\n';
function hud() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-pan-')), base = path.join(root, 'apps/lua/CMRT-Complete-HUD');
  const f = n => path.join(base, n), put = (n, t) => { fs.mkdirSync(path.dirname(f(n)), { recursive: true }); fs.writeFileSync(f(n), t); };
  put('penalty/first.lua', PENALTY.join('\r\n')); put('leaderboard/first.lua', LB.replace(/\n/g, '\r\n'));
  put('settings/first.lua', 'local mod = {}\r\nfunction mod.main()\r\nend\r\nreturn mod\r\n');
  put('manifest.ini', '[ABOUT]\r\nNAME = CMRT\r\n\r\n' + ['Drs', 'Dragy', 'Pit Strategy', 'Penalty'].map(WIN).join('\r\n'));
  const r = Apps.patchCmrt(root);
  const corrige = n => { const o = path.join(root, n.replace('/', '_')); fs.writeFileSync(o, P.parts(fs.readFileSync(f(n), 'utf8')).corrige); return o; };
  return { root, r, f, corrige };
}

test('numeros de fenetres : Dragy en dernier, les autres ne bougent plus entre une partie et Content Manager', () => {
  const h = hud(), noms = () => [...fs.readFileSync(h.f('manifest.ini'), 'utf8').matchAll(/^NAME = CMRT (.+?)\r?$/gm)].map(m => m[1]);
  const L = ['Drs', 'Pit Strategy', 'Penalty', 'Menu F1'];
  assert.deepStrictEqual(noms(), L.concat('Dragy'));
  const avant = fs.readFileSync(h.f('manifest.ini'), 'utf8');
  assert.strictEqual(Apps.patchCmrt(h.root).penalty, 'ok'); assert.strictEqual(fs.readFileSync(h.f('manifest.ini'), 'utf8'), avant, 'une seule fois');
});

test('CMRT Settings ouvert : le signal de placement part vers nos panneaux', () => {
  assert.match(fs.readFileSync(hud().corrige('settings/first.lua'), 'utf8'), /ac\.store\('gabyStrat\.placement', Time\)/);
});

test('place_test.py : deplacer, verrouiller, garder ; texte de penalite reduit puis glissant', { skip: !PY && 'lupa absent' }, () => {
  const h = hud(); assert.strictEqual(h.r.penalty, 'modifié');
  lancer([path.join(__dirname, 'lua', 'place_test.py'), h.corrige('penalty/first.lua')]);
});

test('classement : penalites les unes sous les autres, jamais sur le pneu ; un nom trop long glisse', { skip: !PY && 'lupa absent' }, () => {
  const h = hud(); assert.strictEqual(h.r.leaderboard, 'modifié'); assert.strictEqual(h.r.noms.classement, 'modifié');
  const code = `
import sys, json, lupa.luajit21 as l
L = l.LuaRuntime(unpack_returned_tuples=True)
L.execute('''
V = {} V.__index = V
function vec2(x, y) return setmetatable({ x = x, y = y }, V) end
V.__add = function(a, b) return vec2(a.x + b.x, a.y + b.y) end V.__sub = function(a, b) return vec2(a.x - b.x, a.y - b.y) end
function rgbm(...) return { ... } end
STORE, NOMS = {}, { [0] = 'Gaby Test', 'Romain Grosjean', 'Jean-Baptiste Simmenauer', 'Jo Bonnier, Un Autre' }
io.load = function() return '' end
SIM = { carsCount = 4, currentSessionIndex = 0, isSessionStarted = true, raceSessionType = 3 }
sim_info = SIM
ac = { FolderID = {}, getFolder = function() return '' end, SessionType = { Race = 3 }, FlagType = {}, load = function(k) return STORE[k] end, store = function() end, getSim = function() return SIM end,
  getCar = function(i) return { index = i, lapCount = 1, splinePosition = 0, speedKmh = 0 } end, getDriverName = function(i) return NOMS[i] end }
ui = { Alignment = {}, measureDWriteText = function(t, s) return vec2(#t * s * 0.5, s) end, popDWriteFont = function() end, dwriteDrawText = function() end, endGradientShade = function() end, windowPos = function() return vec2(0, 0) end,
  drawRectFilled = function(a, b) RECTS[#RECTS + 1] = { a, b } end, dwriteDrawTextClipped = function(t, s, a, b) TAGS[#TAGS + 1] = { t = t, x1 = a.x, x2 = b.x, w = #t * s * 0.5 } end }
colors, settings, Time, LeaderboardScale = {}, { is_inside = function() end }, 1, 1
normal_fontsize, quad_padding, line_height, longest_number_width, longest_compound_shortname, flag_text = 13.33, 2, 30, 20, 15, ''
rect_size, text_pad, leaderboard, Leaderboard_ShowTyres, Leaderboard_ScrollLongNames = vec2(26, 26), vec2(7, 7), {}, true, false
for i = 0, 3 do leaderboard[i + 1] = { car = { index = i } } end
''')
L.globals().mod = L.execute(open(sys.argv[1], encoding='utf8').read())
def image(pen, tous):
    L.execute("STORE['gabyStrat.pen'], STORE['gabyStrat.penAll'] = %s, %s TAGS, RECTS, GLISSE, PNEUS = {}, {}, {}, {} mod.main()" % (json.dumps(pen), json.dumps(tous)))
    return dict(tags=[dict(t) for t in L.eval('TAGS').values()], glisse=list(L.eval('GLISSE').values()), pneus=list(L.eval('PNEUS').values()))
print(json.dumps([image('0|0', ''), image('4|10', '1:5;2:15'), image('0|0', '1:5'), L.execute('Leaderboard_ScrollLongNames = true') or image('0|0', ''), L.execute("STORE['gabyStrat.dt'] = 'DRIVE-THROUGH'") or image('4|10', '1:5'), L.eval('ENTETE'), L.execute("STORE['gabyStrat.formation'] = 1 mod.main()") or L.eval('ENTETE')]))
`;
  const [sans, avec, un, option, drive, tour, formation] = JSON.parse(lancer(['-c', code, h.corrige('leaderboard/first.lua')]));
  assert.strictEqual(sans.tags.length, 0);
  assert.deepStrictEqual(sans.glisse, ['Jean-Baptiste Simmenauer'], 'seul le nom plus long que la case ; un equipage donne son premier pilote');
  assert.deepStrictEqual(avec.tags.map(t => t.t), ['+10s', '+5s', '+15s']);
  assert.deepStrictEqual([tour, formation], ['Lap: 1 / 12', 'Tour de formation ']);
  assert.deepStrictEqual(drive.tags.map(t => t.t), ['DT', '+5s'], 'drive-through a faire');
  for (const d of [avec, un]) for (const t of d.tags) {
    assert.strictEqual(t.x1, d.tags[0].x1); assert.strictEqual(t.x2, d.tags[0].x2);
    assert.ok(t.x2 - t.x1 >= t.w, 'le texte tient dans sa case');
    assert.ok(d.pneus.every(x => x >= t.x2 + 6), 'jamais sur le pneu : ' + JSON.stringify(d));
  }
  assert.deepStrictEqual(option.glisse, sans.glisse, 'option « Make Long Names Scroll » cochee : meme case, jamais vide');
  assert.strictEqual(un.tags.length, 1); assert.ok(avec.pneus[0] > sans.pneus[0]);
});
