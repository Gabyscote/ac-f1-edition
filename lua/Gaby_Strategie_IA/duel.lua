-- Directeur des combats : des IA qui se battent vraiment, sans s'accrocher a chaque virage.
-- L'IA d'Assetto Corsa reste aux commandes (volant, freins, trajectoire) ; ce module lui donne des consignes en course,
-- avec les reglages que CSP expose :
--  1) Attaque : une IA dans les roues d'une autre (< 0,8 s) qui va plus vite se decale franchement sur le cote libre
--     pour se mettre en position de doubler, au lieu de rester derriere ou de pousser.
--  2) Defense : l'IA attaquee couvre une fois le cote de l'attaquant (petit decalage), puis laisse faire si elle est
--     debordee : des duels propres, pas de zigzag.
--  3) Roue contre roue : quand deux voitures sont cote a cote, chacune s'ecarte un peu et garde ses distances
--     (« caution ») pour eviter les contacts.
--  4) Freinages : derriere une voiture qui freine fort, l'IA garde plus de marge (moins de tamponnages).
--  5) Retardataires : une IA sur le point d'etre prise d'un tour s'ecarte de la trajectoire.
--  6) Erreurs rares : blocage de roues ou glisse a la reaccel, surtout sous pression, jamais avec une voiture
--     juste derriere, jamais au premier tour : quelques fautes, pas de carambolage.
--  7) Depart : un peu plus de marge pendant les 40 premieres secondes.
-- Ne touche ni au niveau, ni a l'agressivite, ni a l'adherence (le module de stabilite garde la main dessus).
-- Gabriel Roger & Claude, 2026
local D = {}

D.config = {
  enabled = true,
  attackGap = 0.8,      -- s : distance d'attaque
  attackOffset = 0.55,  -- decalage lateral pour attaquer (-1..1 de la largeur de piste)
  defendOffset = 0.22,  -- decalage pour couvrir
  sideOffset = 0.18,    -- ecart roue contre roue
  blueOffset = 0.5,     -- retardataire qui s'ecarte
  mistakeEvery = 22,    -- tours en moyenne entre deux fautes d'une IA (sous pression : 3x plus souvent)
}

D.stats = { attacks = 0, defends = 0, sideBySide = 0, blue = 0, mistakes = 0 }

local st = {}          -- etat par voiture
local raceT = 0
local tick = 0
local logT = 0
local hasOffset = physics and physics.setAISplineOffset ~= nil
local hasCaution = physics and physics.setAICaution ~= nil

local function S(i)
  local s = st[i]
  if not s then s = { off = 0, want = 0, caution = 1, mode = 'idle', modeT = 0, target = -1, defended = {}, pressure = 0, mistakeCd = 30 }; st[i] = s end
  return s
end

local function setCaution(i, s, v)
  v = math.floor(v * 10 + 0.5) / 10
  if s.caution ~= v and hasCaution then pcall(physics.setAICaution, i, v); s.caution = v end
end

local function applyOffset(i, s, dt)
  -- glisse progressive vers le decalage voulu (pas de coup de volant)
  local d = s.want - s.off
  local stepMax = 0.6 * dt
  if math.abs(d) > stepMax then d = d > 0 and stepMax or -stepMax end
  if math.abs(d) > 0.001 or (s.want == 0 and s.off ~= 0 and math.abs(s.off) < 0.002) then
    s.off = s.off + d
    if math.abs(s.off) < 0.002 and s.want == 0 then s.off = 0 end
    if hasOffset then pcall(physics.setAISplineOffset, i, s.off, false) end
  end
end

function D.reset()
  for i, s in pairs(st) do
    if hasOffset and s.off ~= 0 then pcall(physics.setAISplineOffset, i, 0, false) end
    if hasCaution and s.caution ~= 1 then pcall(physics.setAICaution, i, 1) end
  end
  st = {}
  raceT = 0
  D.stats = { attacks = 0, defends = 0, sideBySide = 0, blue = 0, mistakes = 0 }
end

-- dt : pas de temps ; scActive : safety car en piste ; isRace : seance de course
function D.update(dt, sim, scActive, isRace)
  if not D.config.enabled or not isRace or not sim.isSessionStarted or sim.isPaused or sim.isReplayActive then return end
  raceT = raceT + dt
  local L = sim.trackLengthM or 4000
  local cars = {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.isConnected ~= false and not c.isInPitlane and not c.isInPit and not c.isRetired then
      cars[#cars + 1] = { i = i, c = c, d = (c.lapCount + c.splinePosition) * L, v = math.max(c.speedKmh / 3.6, 1) }
    end
  end

  -- sous safety car / VSC : tout le monde en file, decalages remis a zero
  if scActive then
    for _, a in ipairs(cars) do
      if a.c.isAIControlled then local s = S(a.i); s.want = 0; s.mode = 'idle'; setCaution(a.i, s, 1.5); applyOffset(a.i, s, dt) end
    end
    return
  end

  for _, a in ipairs(cars) do
    if a.c.isAIControlled then
      local s = S(a.i)
      local c = a.c
      s.modeT = s.modeT + dt
      s.mistakeCd = s.mistakeCd - dt
      -- voisins : devant le plus proche, derriere le plus proche, a cote
      local ahead, behind, side, aheadD, behindD = nil, nil, nil, 1e9, 1e9
      for _, b in ipairs(cars) do
        if b.i ~= a.i then
          local dd = (b.c.splinePosition - c.splinePosition) * L
          if dd > L / 2 then dd = dd - L elseif dd < -L / 2 then dd = dd + L end
          local lat = (b.c.position - c.position):dot(c.side)
          if math.abs(dd) < 5.5 and math.abs(lat) < 3.4 then side = { b = b, lat = lat } end
          if dd > 0 and dd < aheadD then aheadD, ahead = dd, { b = b, lat = lat, dd = dd } end
          if dd < 0 and -dd < behindD then behindD, behind = -dd, { b = b, lat = lat, dd = -dd } end
        end
      end
      local caution = raceT < 40 and 1.4 or 1
      local want = 0
      local gapAhead = ahead and ahead.dd / a.v or 99
      local gapBehind = behind and behind.dd / math.max(behind.b.v, 1) or 99
      local beingLapped = behind and (behind.b.d - a.d) > L * 0.5 and gapBehind < 1.2

      if side then
        -- roue contre roue : on s'ecarte un peu, on garde ses distances
        want = side.lat > 0 and -D.config.sideOffset or D.config.sideOffset
        caution = math.max(caution, 2)
        if s.mode ~= 'side' then s.mode = 'side'; s.modeT = 0; D.stats.sideBySide = D.stats.sideBySide + 1 end
      elseif beingLapped then
        -- retardataire : on laisse la trajectoire au plus rapide
        want = behind.lat > 0 and -D.config.blueOffset or D.config.blueOffset
        if s.mode ~= 'blue' then s.mode = 'blue'; s.modeT = 0; D.stats.blue = D.stats.blue + 1 end
      elseif ahead and gapAhead < D.config.attackGap and (ahead.b.d - a.d) < L * 0.5 and a.v > ahead.b.v - 1.5 then
        -- attaque : on choisit le cote libre (oppose a la position de la voiture devant) et on s'y installe
        if s.mode ~= 'attack' or s.target ~= ahead.b.i then
          s.mode = 'attack'; s.modeT = 0; s.target = ahead.b.i
          s.side = ahead.lat > 0.3 and -1 or ahead.lat < -0.3 and 1 or (s.off >= 0 and 1 or -1)
          D.stats.attacks = D.stats.attacks + 1
        end
        if s.modeT < 7 then want = s.side * D.config.attackOffset end
        -- derriere une voiture qui freine fort : plus de marge
        if ahead.b.c.brake > 0.4 and ahead.dd < 25 then caution = math.max(caution, 1.8) end
      elseif behind and gapBehind < 0.6 and behind.b.c.isAIControlled ~= nil and not beingLapped then
        -- defense : on couvre une fois le cote de l'attaquant, puis on laisse le duel se faire
        local key = behind.b.i
        if not s.defended[key] then s.defended[key] = raceT; D.stats.defends = D.stats.defends + 1 end
        if raceT - s.defended[key] < 3 then want = behind.lat > 0 and D.config.defendOffset or -D.config.defendOffset end
        if s.mode ~= 'defend' then s.mode = 'defend'; s.modeT = 0 end
      else
        if s.mode ~= 'idle' then s.mode = 'idle'; s.modeT = 0 end
        -- l'attaquant parti, on peut redefendre contre lui plus tard
        for k, t in pairs(s.defended) do if raceT - t > 20 then s.defended[k] = nil end end
      end
      if ahead and ahead.b.c.brake > 0.5 and ahead.dd < 30 then caution = math.max(caution, 1.6) end
      s.want = want
      setCaution(a.i, s, caution)
      applyOffset(a.i, s, dt)

      -- pression : temps passe avec quelqu'un dans les roues
      if gapBehind < 0.5 then s.pressure = math.min(1, s.pressure + dt / 20) else s.pressure = math.max(0, s.pressure - dt / 30) end
      -- faute rare : jamais au premier tour, jamais roue contre roue, jamais avec une voiture a moins de 25 m derriere ou 30 m devant
      if raceT > 90 and s.mistakeCd <= 0 and not side and behindD > 25 and aheadD > 30 and c.speedKmh > 90 then
        local lapS = (c.estimatedLapTimeMs and c.estimatedLapTimeMs > 0) and c.estimatedLapTimeMs / 1000 or 90
        local rate = 1 / (D.config.mistakeEvery * lapS) * (1 + 2 * s.pressure) * (1.3 - math.min(1, math.max(0.5, c.aiLevel or 0.95)))
        if math.random() < rate * dt then
          if c.brake > 0.6 and c.speedKmh > 140 and physics.setAIBrakeMistake then
            pcall(physics.setAIBrakeMistake, a.i, 0.25 + math.random() * 0.3)
            D.stats.mistakes = D.stats.mistakes + 1; s.mistakeCd = 60
          elseif c.gas > 0.8 and c.speedKmh < 170 and physics.setAITractionMistake then
            pcall(physics.setAITractionMistake, a.i, 0.3 + math.random() * 0.3, 1.25)
            D.stats.mistakes = D.stats.mistakes + 1; s.mistakeCd = 60
          end
        end
      end
    end
  end

  logT = logT + dt
  if logT > 60 then
    logT = 0
    local t = D.stats
    ac.log(string.format('[F1E duel] attaques=%d defenses=%d roue-contre-roue=%d retardataires=%d fautes=%d', t.attacks, t.defends, t.sideBySide, t.blue, t.mistakes))
  end
end

return D
