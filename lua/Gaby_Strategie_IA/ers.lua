-- Gestion de l'ERS des IA (remplace celle de Nuzzis AI Battery Control App, qui laissait les IA a 1-10 % de batterie :
-- elles passaient en « charge » en ligne droite puis repartaient aussitot en deploiement, sans jamais recharger,
-- et ne touchaient jamais a la recuperation).
-- Principe : chaque IA vise une reserve de batterie ; sous la reserve elle recharge franchement jusqu'a un seuil haut
-- (hysteresis : pas de va-et-vient), au-dessus elle deploie davantage ; en bagarre ou dans les derniers tours elle attaque.
-- Gabriel Roger & Claude, 2026

local E = { cars = {}, timer = 0, sess = -1 }

-- personnalite par pilote (fixe pour la course) : certains attaquent tot, d'autres gardent de la reserve
local function persona(i)
  local r = (i * 7919) % 100 / 100
  return { reserve = 0.30 + r * 0.15, attack = 0.62 + r * 0.12, battleMin = 0.22 + r * 0.1 }
end

local function close(i, car, ahead)
  local sim = ac.getSim()
  for k = 0, sim.carsCount - 1 do
    if k ~= i then
      local o = ac.getCar(k)
      if o and not o.isInPitlane and math.abs(o.racePosition - car.racePosition) == 1 then
        if (ahead and o.racePosition < car.racePosition) or (not ahead and o.racePosition > car.racePosition) then
          local d = (o.position - car.position):length()
          if d < 45 then return true end
        end
      end
    end
  end
  return false
end

local function set(i, st, deliv, recov)
  local car = ac.getCar(i)
  -- deux voies : physics.* (direct) et ac.setTargetCar + ac.set* (celle qu'utilisait Nuzzi, qui marche a coup sur)
  if car.mgukDelivery ~= deliv then
    pcall(physics.setMGUKDelivery, i, deliv)
    if ac.setTargetCar and ac.setMGUKDelivery then pcall(ac.setTargetCar, i); pcall(ac.setMGUKDelivery, deliv) end
  end
  if car.mgukRecovery ~= recov then
    pcall(physics.setMGUKRecovery, i, recov)
    if ac.setTargetCar and ac.setMGUKRecovery then pcall(ac.setTargetCar, i); pcall(ac.setMGUKRecovery, recov) end
  end
  st.d, st.r = deliv, recov
end

-- appele a chaque image pendant la course
function E.update(dt, sim, ctx)
  if E.sess ~= sim.currentSessionIndex then E.cars = {}; E.sess = sim.currentSessionIndex end
  E.timer = E.timer + dt
  if E.timer < 1 then return end
  local step = E.timer
  E.timer = 0
  if not physics.allowed() then return end
  local laps = ctx.laps or 0
  for i = 1, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car and car.isAIControlled and car.hasCockpitERSDelivery and (car.mgukDeliveryCount or 0) >= 2 and i ~= ctx.sc then
      local st = E.cars[i]
      if not st then st = { mode = 'normal', hold = 0, p = persona(i) }; E.cars[i] = st end
      st.hold = math.max(0, st.hold - step)
      local n = car.mgukDeliveryCount
      local top = n - 1
      -- VRC Formula Alpha : le dernier mode est « Wet »
      local okN, nm = pcall(ac.getMGUKDeliveryName, i, n - 1)
      if okN and nm == 'Wet' then top = n - 2 end
      local mid = math.max(1, math.floor(top / 2 + 0.5))
      local b = car.kersCharge or 0.5
      local allowance = (car.kersMaxKJ or 0) > 0 and (1 - (car.kersCurrentKJ or 0) / car.kersMaxKJ) or 1
      local lapsLeft = laps > 0 and (laps - car.lapCount) or 99
      local P = st.p

      if ctx.caution or car.isInPitlane or car.isRaceFinished or not sim.isSessionStarted or car.speedKmh < 20 then
        set(i, st, 0, 10); st.mode = 'charge'
      else
        -- changement d'etat (avec hysteresis et duree minimale)
        local want = st.mode
        if st.mode == 'charge' then
          if b >= P.reserve + 0.12 then want = 'normal' end
        elseif b < P.reserve - 0.12 then
          want = 'charge'
        elseif lapsLeft <= 2 and b > 0.08 then
          want = 'attack'
        elseif b >= P.attack then
          want = 'attack'
        elseif st.mode == 'attack' and b < P.attack - 0.15 then
          want = 'normal'
        end
        local battle = b > P.battleMin and allowance > 0.15 and (close(i, car, true) or close(i, car, false))
        if want ~= st.mode and (st.hold <= 0 or want == 'charge') then st.mode = want; st.hold = 8 end

        if allowance < 0.05 then
          set(i, st, 0, 10)                                   -- quota du tour epuise : on recharge
        elseif battle and st.mode ~= 'charge' then
          set(i, st, top, 7)                                  -- attaque / defense
        elseif st.mode == 'charge' then
          set(i, st, b < 0.1 and 0 or 1, 10)                  -- recharge franche
        elseif st.mode == 'attack' then
          set(i, st, top, lapsLeft <= 2 and 3 or 5)
        else
          -- regime de croisiere : la recuperation s'ajuste au niveau de batterie
          local r = b < P.reserve + 0.1 and 8 or (b > P.attack - 0.05 and 5 or 7)
          set(i, st, mid, r)
        end
      end
    end
  end
end

function E.reset() E.cars = {}; E.timer = 0 end

return E
