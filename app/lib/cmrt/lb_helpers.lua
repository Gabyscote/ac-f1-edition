-- F1E_CMRT_V8 : classement facon F1 TV (AC F1 Edition) : pneus + arrets, couleur d'ecurie, coequipier surligne, tag de penalite
F1E_TYRES = false -- pneus d'origine du CMRT (C5, C6, SS…)
local F1E = { grid = {}, myTeam = nil, gridT = -100, stops = {}, inPit = {}, sess = -1 }
local function f1eHex(c)
    c = (c or ''):gsub('#', '')
    if #c < 6 then return nil end
    return rgbm(tonumber(c:sub(1, 2), 16) / 255, tonumber(c:sub(3, 4), 16) / 255, tonumber(c:sub(5, 6), 16) / 255, 1)
end
local function f1eLoadGrid()
    F1E.grid, F1E.myTeam = {}, nil
    F1E.tc = {}
    local ok, txt = pcall(io.load, ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/f1e_grid.ini', '')
    if not ok or type(txt) ~= 'string' then return end
    for line in txt:gmatch('[^\r\n]+') do
        local i, c, abbr, team, tid, pl = line:match('^C(%d+)=([^|]*)|([^|]*)|([^|]*)|([^|]*)|(%d)')
        local y = line:match('^YEAR=(%d+)')
        if y then F1E.year = tonumber(y) end
        if i then
            F1E.grid[tonumber(i)] = { color = f1eHex(c), teamId = tid, player = pl == '1' }
            if pl == '1' then F1E.myTeam = tid end
        end
    end
end
local function f1eUpdate(sim)
    if Time - F1E.gridT > 5 then F1E.gridT = Time; f1eLoadGrid() end
    if sim.currentSessionIndex ~= F1E.sess or not sim.isSessionStarted then F1E.sess = sim.currentSessionIndex; F1E.stops = {}; F1E.inPit = {} end
    for i = 0, sim.carsCount - 1 do
        local c = ac.getCar(i)
        if c then
            local p = c.isInPitlane
            if p and not F1E.inPit[i] and c.lapCount > 0 then F1E.stops[i] = (F1E.stops[i] or 0) + 1 end
            F1E.inPit[i] = p
        end
    end
end
-- Pneus : sigle et couleur de l'epoque (Pirelli 2011-2018 : HS/US/SS/S/M/H/SH ; 2019+ : S rouge, M jaune, H blanc ; C1-C6)
local function C(r, g, b) return rgbm(r, g, b, 1) end
local F1E_PAL_2019 = { S = C(0.95, 0.15, 0.15), M = C(1, 0.82, 0.1), H = C(0.95, 0.95, 0.95) }
local F1E_PAL_OLD = { HS = C(1, 0.45, 0.75), US = C(0.62, 0.32, 0.95), SS = C(0.95, 0.15, 0.15), S = C(1, 0.82, 0.1), M = C(0.95, 0.95, 0.95), H = C(1, 0.55, 0.1), SH = C(1, 0.55, 0.1) }
local F1E_WET = { I = C(0.2, 0.8, 0.3), W = C(0.15, 0.5, 1) }
local function f1eTyreCode(i, idx)
    local ok, n = pcall(ac.getTyresLongName, i, idx)
    local ok2, sh = pcall(ac.getTyresName, i, idx)
    local long = string.lower((ok and type(n) == 'string') and n or '')
    local short = string.lower((ok2 and type(sh) == 'string') and sh or '')
    local l = long:gsub('[%s%-_]', '')
    local s = short:gsub('[%s%-_%(%)]', '')
    local all = l .. ' ' .. s
    if all:find('inter') or s == 'i' or s == 'in' then return 'I' end
    if all:find('wet') or all:find('pluie') or all:find('rain') or s == 'w' then return 'W' end
    if all:find('hyper') or s == 'hs' then return 'HS' end
    if all:find('ultra') or s == 'us' then return 'US' end
    if all:find('supersoft') or s == 'ss' then return 'SS' end
    if all:find('superhard') or s == 'sh' then return 'SH' end
    if all:find('soft') or all:find('tendre') or s == 's' then return 'S' end
    if all:find('medium') or all:find('med') or s == 'm' then return 'M' end
    if all:find('hard') or all:find('dur') or s == 'h' then return 'H' end
    local c = s:match('^c(%d)$') or l:match('%(c(%d)%)') or l:match('^c(%d)')
    if c then return 'C' .. c end
    local raw = (sh ~= nil and tostring(sh) or '?'):upper():gsub('[^%w]', '')
    return raw:sub(1, 2)
end
local function f1eTyre(i)
    local car = ac.getCar(i)
    local idx = car and car.compoundIndex or 0
    local key = i .. ':' .. idx
    F1E.tc = F1E.tc or {}
    local t = F1E.tc[key]
    if t then return t[1], t[2] end
    local code = f1eTyreCode(i, idx)
    -- on affiche la gomme telle que la voiture la nomme (le mod peut proposer US/HS meme avant 2016)
    local col = F1E_WET[code]
    if not col then
        local cn = tonumber(code:match('^C(%d)$') or '')
        if cn then col = cn >= 4 and F1E_PAL_2019.S or cn == 3 and F1E_PAL_2019.M or F1E_PAL_2019.H
        elseif (F1E.year or 0) >= 2019 or ((F1E.year or 0) == 0 and (code == 'S' or code == 'M' or code == 'H')) then col = F1E_PAL_2019[code] or F1E_PAL_OLD[code]
        else
            col = F1E_PAL_OLD[code]
            if code == 'H' and (F1E.year or 0) >= 2017 then col = C(0.45, 0.8, 1) end -- dur bleu glace en 2017-2018
        end
    end
    col = col or colors.WHITE
    F1E.tc[key] = { code, col }
    return code, col
end
local function f1eIsMate(i)
    local g = F1E.grid[i]
    return g ~= nil and F1E.myTeam ~= nil and F1E.myTeam ~= '' and g.teamId == F1E.myTeam and not g.player
end
-- « DT » : drive-through a faire (gabyStrat.dt), sinon des secondes
local function f1ePenTexte(v) return type(v) == 'string' and v or '+' .. v .. 's' end
-- penalites de toutes les voitures (secondes) : toi (gabyStrat.pen) et les IA (gabyStrat.penAll, « voiture:secondes;... »)
-- F1E.penW : largeur de la colonne des penalites, 0 tant que personne n'en a ; la meme pour toutes les lignes
local function f1ePenalites(size)
    local me, all = ac.load('gabyStrat.pen'), ac.load('gabyStrat.penAll')
    me, all = type(me) == 'string' and me or '', type(all) == 'string' and all or ''
    local dt = (ac.load('gabyStrat.dt') or '') ~= ''
    if me ~= F1E.penMe or all ~= F1E.penAll or dt ~= F1E.penDt then
        F1E.penMe, F1E.penAll, F1E.penDt, F1E.pens = me, all, dt, {}
        for i, sec in all:gmatch('(%d+):(%d+)') do if tonumber(sec) > 0 then F1E.pens[tonumber(i)] = tonumber(sec) end end
        local sec = tonumber(me:match('^%d+|(%d+)') or 0)
        F1E.pens[0] = dt and 'DT' or sec > 0 and sec or nil
    end
    F1E.penW = 0
    for _, sec in pairs(F1E.pens) do F1E.penW = math.max(F1E.penW, ui.measureDWriteText(f1ePenTexte(sec), size * 0.85).x + 14 * LeaderboardScale) end
end
