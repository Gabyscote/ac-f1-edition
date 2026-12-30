-- Bilan de la course, tenu pendant qu'elle se court : tours, vitesse de pointe, arrets, place de depart, puis l'ordre d'arrivee penalites
-- comprises. Lu par le panneau du tour de cooldown (tableau.lua) et le classement final (pages.lua). La course d'une voiture s'arrete a la ligne.
-- Gabyscote & Claude, 2026
local Fin = require('fin')
local okH, Hud = pcall(require, 'hud')
local M = {}
local cfg, S = nil, nil

local function cls(i) local s = tostring(cfg.CLS or ''); return s:sub(i + 1, i + 1) end
function M.configure(c) cfg, S = c, nil end
-- { clock, cars = { [voiture] = { start, laps, best, bestLap, vmax, stops, pit, fin = { laps, t },
--   pos = { [tour] = place }, ins = { [tour] = true } tour fini par un arret, tyres = { { at = tours faits, n = 'S' } } } } } ; nil hors course
function M.data() return S end

local function km(c) local ok, v = pcall(function() return c.wheels[0].tyreVirtualKM end) return ok and tonumber(v) or nil end
-- un relais commence : au depart, ou en sortant des stands avec d'autres pneus
local function stint(d, c, i)
  local last, k = d.tyres[#d.tyres], km(c)
  if last and last.c == c.compoundIndex and k and d.km and k >= d.km then return end
  local n = okH and Hud and Hud.tyreOf and Hud.tyreOf(i, c) or '?'
  if n == 'C' and Gommes then n = Gommes.official(ac.getTyresName(i, c.compoundIndex), ac.getTyresLongName(i, c.compoundIndex)) or n end -- C4 : ni dur ni tendre sans la selection du Grand Prix
  if last and last.at == #d.laps then d.tyres[#d.tyres] = nil end
  d.tyres[#d.tyres + 1] = { at = #d.laps, n = n, c = c.compoundIndex }
end
local function lap(d, c, i)
  local t = Retour and Retour.lapTime(i, c) or c.previousLapTimeMs
  if not t or t <= 0 then return end
  d.laps[#d.laps + 1] = t
  local n = #d.laps
  local key = cls(i) .. n
  S.cross[key] = (S.cross[key] or 0) + 1
  d.pos[n] = S.cross[key]
  if not d.any or t < d.any then d.any = t end -- tours annules compris
  if c.isLastLapValid ~= false and (not d.best or t < d.best) then d.best, d.bestLap = t, c.lapCount end
end
function M.update(dt, sim, sc)
  local ses = ac.getSession(sim.currentSessionIndex)
  if not cfg or not ses or ses.type ~= ac.SessionType.Race then S = nil return end
  if sim.isPaused then return end
  if Fin.own and S and not sim.isSessionStarted then return end -- resultats du jeu ouverts : la course reste en memoire
  if not S or S.ses ~= sim.currentSessionIndex or not sim.isSessionStarted and S.clock > 0 then S = { clock = 0, cars = {}, cross = {}, ses = sim.currentSessionIndex } end
  if not sim.isSessionStarted or Formation and Formation.pending() then return end
  S.clock = S.clock + dt
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= sc then
      local d = S.cars[i]
      if not d then d = { laps = {}, pos = {}, ins = {}, tyres = {}, vmax = 0, stops = 0, pit = 0, count = c.lapCount or 0 }; S.cars[i] = d end
      if not d.start and S.clock > 0.5 and S.clock < 5 and (c.racePosition or 0) > 0 then d.start = c.racePosition end
      local n = c.lapCount or 0
      if n > d.count then
        -- l'arrivee peut etre signalee juste avant le compteur de tours
        if not d.fin or S.clock - d.fin.t < 2 and n == d.fin.laps + 1 and #d.laps < n and not d.fin.lap then
          lap(d, c, i)
          if d.fin then d.fin.laps, d.fin.lap = n, true end
        end
        d.count = n
        if c.isRaceFinished and not d.fin then d.fin = { laps = n, t = S.clock, lap = true } end
      end
      if not d.fin then
        if c.isRaceFinished then d.fin = { laps = n, t = S.clock }
        else
          if (c.speedKmh or 0) < 450 then d.vmax = math.max(d.vmax, c.speedKmh or 0) end
          local pit = c.isInPitlane == true
          if pit then
            if d.inPit == false and n > 0 then d.counted, d.stop = true, 0; d.ins[#d.laps + 1] = true; d.km = km(c) end
            if d.counted then d.stop = d.stop + dt end
          else
            if d.counted then d.stops, d.pit = d.stops + 1, d.pit + d.stop end -- compte en ressortant : rentrer abandonner n'est pas un arret
            if d.counted or #d.tyres == 0 and S.clock > 1 then stint(d, c, i) end
            d.counted = false
          end
          d.inPit = pit
        end
      end
      -- arretee pour de bon avant l'arrivee
      d.still = not d.fin and (c.speedKmh or 0) < 2 and (d.still or 0) + dt or 0
    end
  end
end

-- penalites en attente, en secondes : celles que l'appli publie (toi : « sorties|s », IA : « voiture:s;... »)
local function penalties()
  local r = { [0] = tonumber(tostring(ac.load('gabyStrat.pen') or ''):match('|(%d+)')) or 0 }
  for i, s in tostring(ac.load('gabyStrat.penAll') or ''):gmatch('(%d+):(%d+)') do r[tonumber(i)] = tonumber(s) end
  return r
end
local function sum(l) local t = 0; for _, x in ipairs(l) do t = t + x end return t / 1000 end
-- voitures de ta categorie, dans l'ordre, celles qui roulent encore et les abandons compris, penalites comprises : { i, n, name, d, laps, t (s), pen, fin, out, gap, down (tours de retard), start }
function M.ranking()
  if not S then return {} end
  local pen, list, shift = penalties(), {}, nil
  local function exact(d) return #d.laps == d.fin.laps and #d.laps > 0 and sum(d.laps) end
  for _, d in pairs(S.cars) do -- ecart entre notre chrono et les temps au tour du jeu
    local t = d.fin and exact(d)
    if t and (not shift or d.fin.t < shift.at) then shift = { at = d.fin.t, by = d.fin.t - t } end
  end
  for i, d in pairs(S.cars) do
    if cls(i) == cls(0) then
      local c = ac.getCar(i)
      local r = { i = i, d = d, fin = d.fin ~= nil, pen = pen[i] or 0, pos = c.racePosition or 999, name = tostring(ac.getDriverName(i) or '') }
      if d.fin then r.laps, r.t = d.fin.laps, (exact(d) or d.fin.t - (shift and shift.by or 0)) + r.pen
      else r.laps, r.out = c.lapCount or 0, c.isRetired == true or d.still > 25 end
      r.far = d.fin and r.laps or r.laps + (c.splinePosition or 0)
      r.out = r.out == true
      list[#list + 1] = r
    end
  end
  table.sort(list, function(a, b)
    if a.out ~= b.out then return b.out end
    if a.far ~= b.far then return a.far > b.far end -- a tours egaux, celle qui roule encore a un tour de plus a finir
    if a.fin ~= b.fin then return b.fin end
    if a.fin and a.t ~= b.t then return a.t < b.t end
    if a.pos ~= b.pos then return a.pos < b.pos end
    return a.i < b.i
  end)
  local w = list[1]
  for n, r in ipairs(list) do
    r.n = n
    if r.fin and w.fin and n > 1 then r.gap = r.laps == w.laps and r.t - w.t or nil; r.down = w.laps - r.laps end
  end
  -- place de depart dans la categorie
  local s = {}
  for _, r in ipairs(list) do if r.d.start then s[#s + 1] = r end end
  table.sort(s, function(a, b) if a.d.start ~= b.d.start then return a.d.start < b.d.start end return a.i < b.i end)
  for k, r in ipairs(s) do r.start = k end
  return list
end
return M
