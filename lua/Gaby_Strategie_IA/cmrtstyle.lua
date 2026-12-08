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
local okF, F = pcall(function() return {
  bold = ui.DWriteFont('Archivo SemiExpanded:/fonts;Weight=Bold'),
  med = ui.DWriteFont('Archivo SemiExpanded:/fonts;Weight=Medium'),
} end)
S.fonts = okF and F or nil

function S.push(kind) if S.fonts then pcall(ui.pushDWriteFont, S.fonts[kind or 'med']) end end
function S.pop() if S.fonts then pcall(ui.popDWriteFont) end end
function S.measure(text, size, kind) S.push(kind); local ok, v = pcall(ui.measureDWriteText, text, size); S.pop(); return ok and v.x or (#text * size * 0.55) end
function S.text(text, size, pos, col, kind) S.push(kind); ui.dwriteDrawText(text, size, pos, col or S.C.WHITE); S.pop() end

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
