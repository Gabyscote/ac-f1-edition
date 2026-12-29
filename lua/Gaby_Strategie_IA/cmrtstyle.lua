-- Style commun des fenetres de l'app : meme look que les apps CMRT (Pit Strategy) :
-- panneau noir arrondi, barre d'accent a gauche, police Archivo, libelles gris et valeurs blanches.
-- Si la police n'est pas dans le dossier fonts de l'app, la police par defaut de CSP est utilisee.
-- Gabriel Roger & Claude, 2026
local S = {}
S.C = {
  BG = rgbm(0, 0, 0, 0.65), DARK = rgbm(0, 0, 0, 0.78), WHITE = rgbm(1, 1, 1, 1), GRAY = rgbm(209 / 255, 209 / 255, 209 / 255, 1),
  LIGHT = rgbm(1, 1, 1, 0.4), YELLOW = rgbm(1, 228 / 255, 0, 1), GREEN = rgbm(9 / 255, 207 / 255, 46 / 255, 1),
  RED = rgbm(1, 31 / 255, 31 / 255, 1), CYAN = rgbm(0, 225 / 255, 1, 1),
}
-- habillage tele (arrivee, cooldown, classement final) : memes couleurs que la presentation d'avant-course du launcher
S.TV = { CARD = rgbm(0.04, 0.055, 0.115, 0.88), NIGHT = rgbm(0.024, 0.04, 0.095, 1), RED = rgbm(0.88, 0.02, 0.02, 1), ME = rgbm(0.95, 0.95, 0.97, 0.95), INK = rgbm(0.05, 0.05, 0.07, 1), DIM = rgbm(0.72, 0.72, 0.76, 1) }
function S.fade(c, k) return rgbm(c.r, c.g, c.b, c.mult * k) end
-- ecart affiche : temps du premier, puis ecarts, tours de retard, abandon (r : une ligne de Bilan.ranking)
function S.chrono(ms) ms = math.floor(ms + 0.5); return string.format('%d:%02d.%03d', math.floor(ms / 60000), math.floor(ms / 1000) % 60, ms % 1000) end
function S.gap(r)
  if not r.fin then return r.out and 'ABANDON' or 'EN PISTE' end
  if r.n == 1 then local s = r.t; return s >= 3600 and string.format('%d:%02d:%06.3f', math.floor(s / 3600), math.floor(s / 60) % 60, s % 60) or S.chrono(s * 1000) end
  if r.gap then return r.gap >= 60 and '+' .. S.chrono(r.gap * 1000) or string.format('+%.3f', r.gap) end
  return (r.down or 0) > 0 and '+' .. r.down .. (r.down > 1 and ' tours' or ' tour') or ''
end

local okF, F = pcall(function() return {
  bold = ui.DWriteFont('Archivo SemiExpanded:/fonts;Weight=Bold'),
  med = ui.DWriteFont('Archivo SemiExpanded:/fonts;Weight=Medium'),
} end)
S.fonts = okF and F or nil

function S.push(kind) if S.fonts then pcall(ui.pushDWriteFont, S.fonts[kind or 'med']) end end
function S.pop() if S.fonts then pcall(ui.popDWriteFont) end end
function S.measure(text, size, kind) S.push(kind); local ok, v = pcall(ui.measureDWriteText, text, size); S.pop(); return ok and v.x or (#text * size * 0.55) end
function S.text(text, size, pos, col, kind) S.push(kind); ui.dwriteDrawText(text, size, pos, col or S.C.WHITE); S.pop() end

-- nom trop long pour la place : prenom reduit a son initiale, puis fin coupee
function S.fit(name, size, w, kind)
  if S.measure(name, size, kind or 'med') <= w then return name end
  local first, rest = name:match('^(%S+)%s+(.+)$')
  if first then name = (first:match('^[%z\1-\127\194-\244][\128-\191]*') or '') .. '. ' .. rest end
  while S.measure(name, size, kind or 'med') > w and #name > 3 do name = name:gsub('[%z\1-\127\194-\244][\128-\191]*$', '') end
  return name
end

-- panneau : fond arrondi + barre d'accent a gauche
function S.panel(x, y, w, h, accent)
  ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), S.C.BG, 5)
  ui.drawRectFilled(vec2(x, y), vec2(x + 4, y + h), accent or S.C.CYAN, 5, ui.CornerFlags.Left)
end

-- pastille d'etat : done/ok (vert plein) ko/warn (jaune plein) cur (blanc, anneau epais) todo/info (anneau gris)
function S.mark(cx, cy, state)
  local C = S.C
  if state == 'done' or state == 'ok' then ui.drawCircleFilled(vec2(cx, cy), 4.5, C.GREEN, 16)
  elseif state == 'ko' or state == 'warn' then ui.drawCircleFilled(vec2(cx, cy), 4.5, C.YELLOW, 16)
  elseif state == 'cur' then ui.drawCircle(vec2(cx, cy), 4.5, C.WHITE, 16, 2)
  else ui.drawCircle(vec2(cx, cy), 4.5, rgbm(1, 1, 1, 0.35), 16, 1.5) end
end
return S
