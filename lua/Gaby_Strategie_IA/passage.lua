-- Drive-through (demande de gaby) : depart anticipe = passer par la voie des stands sans s'arreter, dans les trois tours.
-- Comme en vrai : on peut passer la ligne deux fois en piste avant de rentrer, un arret au stand ne compte pas, et si la course finit avant,
-- la penalite devient 20 s a l'arrivee. Les IA ne volent jamais le depart (formation.lua les tient jusqu'au vert).
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT). gabyStrat.dt : texte affiche par le HUD CMRT, '' = rien a faire.
local M = {}
local C = { laps = 3, late = 30, finish = 20 }   -- late : s ajoutees s'il n'est pas fait a temps (choix de Claude ; en vrai : exclusion)
M.config = C
local st   -- { from = tour ou elle est tombee, pit, still }

local function show(n)
  pcall(ac.store, 'gabyStrat.dt', not st and '' or st.pit and (st.still and 'ARRÊT : DRIVE-THROUGH À REFAIRE' or 'DRIVE-THROUGH EN COURS')
    or n <= 1 and 'DRIVE-THROUGH · CE TOUR-CI' or ('DRIVE-THROUGH · ENCORE ' .. n .. ' TOURS'))
end

-- from = nil : plus rien a faire (nouvelle course) ; sinon la penalite tombe, ou reprend (retour en arriere, appli rechargee)
function M.set(from) st = from and { from = from } or nil; show(C.laps) end
function M.owed() return st and st.from end

-- opts : { done = arrivee, late = function(s, fini), served = function(), stopped = function() }
function M.update(c, laps, opts)
  if not st then return end
  local n = C.laps - (laps - st.from)
  if opts.done then
    M.set(nil); opts.late(C.finish, true)
    return
  end
  if c.isInPitlane or c.isInPit then
    if not st.pit then st.pit, st.still = true, false end
    if c.speedKmh < 3 and not st.still then st.still = true; opts.stopped() end
  elseif st.pit then
    local ok = not st.still
    st.pit, st.still = nil, nil
    if ok then M.set(nil); opts.served(); return end
  elseif n <= 0 then
    M.set(nil); opts.late(C.late, false)
    return
  end
  show(n)
end

return M
